import { expect, test, type Page } from "@playwright/test";
import type { Snapshot } from "../../src/device.ts";
import { BUTTONS, CENTER, DECKS, KNOBS, MAX_VALUE } from "../../src/protocol.ts";
import { JOG, KEYS, KNOB_SPECS } from "../../web/layout.ts";

const URL = "http://127.0.0.1:7349";
const state = async (page: Page): Promise<Snapshot> => (await page.request.get(`${URL}/state`)).json();
const control = (page: Page, id: string) => page.locator(`[data-id="${id}"]`);

/** Panel units to page pixels. */
async function at(page: Page, x: number, y: number): Promise<[number, number]> {
  return page.locator("#panel").evaluate((svg: SVGSVGElement, [px, py]) => {
    const p = new DOMPoint(px, py).matrixTransform(svg.getScreenCTM()!);
    return [p.x, p.y] as [number, number];
  }, [x, y] as const);
}
async function drag(page: Page, from: [number, number], to: [number, number]) {
  await page.mouse.move(...(await at(page, ...from)));
  await page.mouse.down();
  await page.mouse.move(...(await at(page, ...to)), { steps: 12 });
  await page.mouse.up();
}

test.beforeEach(async ({ page }) => {
  page.on("pageerror", (error) => { throw error; });
  await page.goto(URL);
  await expect(page.locator("body")).toHaveAttribute("data-connected", "true");
});

test("every button works with the mouse", async ({ page }) => {
  for (const id of BUTTONS) {
    await control(page, id).hover();
    await page.mouse.down();
    await expect.poll(async () => (await state(page)).pressed, id).toEqual([id]);
    await expect(control(page, id)).toHaveClass(/pressed/);
    await page.mouse.up();
    await expect.poll(async () => (await state(page)).pressed, id).toEqual([]);
  }
});

test("every knob and fader follows a drag, and centres on double-click", async ({ page }) => {
  for (const { id, kind, x, y } of KNOB_SPECS) {
    await control(page, id).dblclick();
    await expect.poll(async () => (await state(page)).knobs[id], id).toBe(CENTER);
    // Towards the maximum: faders right and down, knobs up
    const to: [number, number] = kind === "horizontal" ? [x + 60, y] : [x, y + (kind === "vertical" ? 60 : -60)];
    await drag(page, [x, y], to);
    await expect.poll(async () => (await state(page)).knobs[id], id).toBeGreaterThan(CENTER + 1000);
    await control(page, id).dblclick();
  }
});

test("jog wheels: the top is touched, the ring is not", async ({ page }) => {
  for (const deck of DECKS) {
    const { x, y } = JOG[deck];
    for (const [radius, touched] of [[80, true], [130, false]] as const) {
      const before = (await state(page)).jog[deck];
      await page.mouse.move(...(await at(page, x, y - radius)));
      await page.mouse.down();
      await expect.poll(async () => (await state(page)).touched[deck]).toBe(touched);
      await page.mouse.move(...(await at(page, x + radius, y)), { steps: 12 }); // a quarter turn clockwise
      await expect.poll(async () => (await state(page)).jog[deck] - before).toBeGreaterThanOrEqual(60);
      expect((await state(page)).jog[deck] - before).toBeLessThanOrEqual(63);
      await page.mouse.up();
      await expect.poll(async () => (await state(page)).touched[deck]).toBe(false);
    }
  }
});

test("every key works", async ({ page }) => {
  for (const id of KNOBS) await control(page, id).dblclick();
  await page.locator("#status").click();
  for (const [code, action] of Object.entries(KEYS)) {
    const before = await state(page);
    await page.keyboard.down(code);
    if ("button" in action) {
      await expect.poll(async () => (await state(page)).pressed, code).toEqual([action.button]);
    } else if ("knob" in action) {
      await expect.poll(async () => Math.sign((await state(page)).knobs[action.knob] - before.knobs[action.knob]), code)
        .toBe(action.step);
    } else {
      await expect.poll(async () => Math.sign((await state(page)).jog[action.jog] - before.jog[action.jog]), code)
        .toBe(action.dir);
      expect((await state(page)).touched[action.jog]).toBe(action.touch);
    }
    await page.keyboard.up(code);
    await expect.poll(async () => { const s = await state(page); return [s.pressed, s.touched]; })
      .toEqual([[], { 1: false, 2: false }]);
  }
});

test("a focused knob takes the arrow keys for itself", async ({ page }) => {
  await control(page, "master").focus();
  await page.keyboard.press("End");
  await expect.poll(async () => (await state(page)).knobs.master).toBe(MAX_VALUE);
  const { crossfader } = (await state(page)).knobs;
  await page.keyboard.press("ArrowLeft");
  await expect.poll(async () => (await state(page)).knobs.master).toBeLessThan(MAX_VALUE);
  expect((await state(page)).knobs.crossfader).toBe(crossfader);
});

test("dragging a knob leaves the arrow keys to the crossfader", async ({ page }) => {
  await control(page, "crossfader").dblclick();
  const { x, y } = KNOB_SPECS.find((spec) => spec.id === "volume1")!;
  await drag(page, [x, y], [x, y + 20]);
  const { volume1 } = (await state(page)).knobs;
  await page.keyboard.press("ArrowRight");
  await expect.poll(async () => (await state(page)).knobs.crossfader).toBeGreaterThan(CENTER);
  expect((await state(page)).knobs.volume1).toBe(volume1);
});

test("right-click latches SHIFT, and the shifted bank blinks", async ({ page }) => {
  await control(page, "shift").click({ button: "right" });
  await expect.poll(async () => (await state(page)).pressed).toEqual(["shift"]);
  await control(page, "modeLoop1").click();
  await expect(control(page, "modeLoop1")).toHaveClass(/blink/);
  await control(page, "shift").click({ button: "right" });
  await expect.poll(async () => (await state(page)).pressed).toEqual([]);
  await control(page, "modeHotcue1").click();
  await expect(control(page, "modeHotcue1")).toHaveClass(/lit/);
  await expect(control(page, "modeLoop1")).not.toHaveClass(/lit|blink/);
});

test("a closed tab, or one that loses focus, lets go", async ({ page, context }) => {
  await page.keyboard.down("KeyC");
  await expect.poll(async () => (await state(page)).pressed).toEqual(["play1"]);
  await page.evaluate(() => window.dispatchEvent(new Event("blur")));
  await expect.poll(async () => (await state(page)).pressed).toEqual([]);

  const other = await context.newPage();
  await other.goto(URL);
  await expect(other.locator("body")).toHaveAttribute("data-connected", "true");
  await other.keyboard.down("KeyC");
  await expect.poll(async () => (await state(page)).pressed).toEqual(["play1"]);
  await other.close();
  await expect.poll(async () => (await state(page)).pressed).toEqual([]);
});

test("the MIDI monitor names what was sent", async ({ page }) => {
  await control(page, "play2").click();
  await expect(page.locator("#log li.out").last()).toContainText("92 07 00");
  await expect(page.locator("#log li.out").last()).toContainText("deck 2 PLAY");
});

test("other websites cannot connect", async ({ page }) => {
  const response = await page.request.get(`${URL}/ws`, { headers: { origin: "https://evil.example" } });
  expect(response.status()).toBe(403);
});
