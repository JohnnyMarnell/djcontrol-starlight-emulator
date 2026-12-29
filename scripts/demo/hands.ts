/** A real X11 pointer and keyboard, so that a screen recording shows what the hands do. */
import type { Page } from "@playwright/test";
import { MAX_VALUE, type ButtonId, type Deck, type KnobId } from "../../src/protocol.ts";
import { JOG, KNOB_SPECS } from "../../web/layout.ts";
import { SPLIT } from "./rig.ts";

type Point = { x: number; y: number };
const STEP = 1 / 60;

export class Hands {
  private at: Point = { x: 960, y: 900 };

  constructor(private readonly page: Page, private readonly run: (command: string[]) => Promise<string>) {}

  /** Lays the page out for recording: panel left, captions and the MIDI monitor right. */
  async dressPage(): Promise<void> {
    await this.page.addStyleTag({ content: `
      main { flex-direction: row !important; max-width: none !important; }
      #panel { width: 1290px !important; flex: none !important; }
      #bar { display: none !important; }
      #lower { flex: 1 !important; flex-direction: column !important; gap: 10px !important; padding: 16px 16px 16px 0 !important; min-width: 0; }
      #log { flex: 1 !important; overflow: hidden !important; font-size: 13px !important; }
      #caption { font: 700 25px/1.25 Arial, sans-serif; color: #fff; min-height: 96px; }
      .tap { position: fixed; width: 54px; height: 54px; margin: -27px; border-radius: 50%; pointer-events: none;
             border: 5px solid #ffd54a; background: #ffd54a55; z-index: 9; }
      .tap.up { transition: transform .35s, opacity .35s; transform: scale(1.7); opacity: 0; }` });
    await this.page.evaluate(() => {
      const caption = document.createElement("div");
      caption.id = "caption";
      document.querySelector("#lower")!.prepend(caption);
      let ring: HTMLElement | null = null;
      const place = (event: PointerEvent) => {
        if (ring) Object.assign(ring.style, { left: `${event.clientX}px`, top: `${event.clientY}px` });
      };
      window.addEventListener("pointerdown", (event) => {
        ring = document.createElement("div");
        ring.className = "tap";
        document.body.append(ring);
        place(event);
      }, true);
      window.addEventListener("pointermove", place, true);
      window.addEventListener("pointerup", () => {
        const old = ring;
        ring = null;
        old?.classList.add("up");
        setTimeout(() => old?.remove(), 400);
      }, true);
    });
  }

  caption(text: string): Promise<void> {
    console.log(`  ${text}`);
    return this.page.evaluate((t) => { document.querySelector("#caption")!.textContent = t; }, text);
  }

  async moveTo(to: Point, seconds = 0.5): Promise<void> {
    await this.glide((t) => {
      const eased = t * t * (3 - 2 * t);
      return { x: this.at.x + (to.x - this.at.x) * eased, y: this.at.y + (to.y - this.at.y) * eased };
    }, seconds);
  }

  async hover(id: ButtonId, seconds?: number): Promise<void> {
    const box = (await this.page.locator(`[data-id="${id}"] .face`).boundingBox())!;
    await this.moveTo({ x: box.x + box.width / 2, y: SPLIT + box.y + box.height / 2 }, seconds);
  }

  /** Presses whatever is under the pointer. */
  async tap(holdMs = 120): Promise<void> {
    await this.run(["xdotool", "mousedown", "1", "sleep", String(holdMs / 1000), "mouseup", "1"]);
  }

  async click(id: ButtonId): Promise<void> {
    await this.hover(id);
    await this.tap();
  }

  async drag(id: KnobId, position: number, seconds: number): Promise<void> {
    const spec = KNOB_SPECS.find((s) => s.id === id)!;
    const now = await this.page.locator(`[data-id="${id}"]`).getAttribute("aria-valuenow");
    const value = Number(now) / MAX_VALUE;
    const travel = spec.kind === "knob" ? -220 : spec.kind === "vertical" ? -2 * spec.r : 2 * spec.r;
    const offset = spec.kind === "knob" ? 0 : (value - 0.5) * travel;
    const horizontal = spec.kind === "horizontal";
    const from = horizontal ? [spec.x + offset, spec.y] : [spec.x, spec.y + offset];
    const length = (position - value) * travel;
    const to = horizontal ? [from[0]! + length, from[1]!] : [from[0]!, from[1]! + length];
    await this.moveTo(await this.panel(from[0]!, from[1]!));
    await this.run(["xdotool", "mousedown", "1"]);
    await this.moveTo(await this.panel(to[0]!, to[1]!), seconds);
    await this.run(["xdotool", "mouseup", "1"]);
  }

  /** Scratches: a touch on the wheel's top, turned by each of `turns` in degrees. */
  async scratch(deck: Deck, turns: number[], secondsEach: number): Promise<void> {
    const { x, y } = JOG[deck];
    const center = await this.panel(x, y);
    const edge = await this.panel(x, y - 85);
    const radius = center.y - edge.y;
    await this.moveTo(edge);
    await this.run(["xdotool", "mousedown", "1"]);
    let angle = 0;
    for (const turn of turns) {
      const start = angle;
      await this.glide((t) => {
        const a = ((start + turn * t) * Math.PI) / 180;
        return { x: center.x + radius * Math.sin(a), y: center.y - radius * Math.cos(a) };
      }, secondsEach);
      angle += turn;
    }
    await this.run(["xdotool", "mouseup", "1"]);
  }

  async holdKey(key: string, seconds: number): Promise<void> {
    await this.run(["xdotool", "keydown", key, "sleep", String(seconds), "keyup", key]);
  }

  /** Panel units to screen pixels. */
  private async panel(x: number, y: number): Promise<Point> {
    return this.page.locator("#panel").evaluate((svg: SVGSVGElement, [px, py, top]) => {
      const p = new DOMPoint(px, py).matrixTransform(svg.getScreenCTM()!);
      return { x: p.x, y: p.y + top! };
    }, [x, y, SPLIT] as const);
  }

  private async glide(path: (t: number) => Point, seconds: number): Promise<void> {
    const steps = Math.max(1, Math.round(seconds / STEP));
    const command = ["xdotool"];
    let last = this.at;
    for (let i = 1; i <= steps; i++) {
      last = path(i / steps);
      command.push("mousemove", last.x.toFixed(0), last.y.toFixed(0), "sleep", STEP.toFixed(4));
    }
    await this.run(command);
    this.at = last;
  }
}
