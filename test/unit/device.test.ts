import { beforeEach, describe, expect, test } from "bun:test";
import { Starlight, type MidiMessage } from "../../src/device.ts";
import {
  BUTTONS, CENTER, IDENTITY_REPLY, KNOBS, MAX_VALUE, PAD_MODES, decodeBaseColor,
  type ButtonId, type Deck,
} from "../../src/protocol.ts";

let sent: MidiMessage[];
let device: Starlight;
/** Returns what was sent since the last call, as hex. */
const out = () => sent.splice(0).map((m) => m.map((b) => b.toString(16).padStart(2, "0")).join(" "));
const tap = (id: ButtonId) => {
  device.press(id);
  device.release(id);
};
const leds = () => device.snapshot().leds;

beforeEach(() => {
  sent = [];
  device = new Starlight((message) => sent.push(message));
});

describe("buttons", () => {
  const plain: [ButtonId, string[]][] = [
    ["shift", ["90 03"]],
    ["bassFilter", ["90 01"]],
    ["vinyl", ["91 03", "92 03"]],
    ["sync1", ["91 05"]], ["cue1", ["91 06"]], ["play1", ["91 07"]], ["phones1", ["91 0c"]],
    ["sync2", ["92 05"]], ["cue2", ["92 06"]], ["play2", ["92 07"]], ["phones2", ["92 0c"]],
    ["modeHotcue1", ["91 0f"]], ["modeLoop1", ["91 10"]],
    ["modeHotcue2", ["92 0f"]], ["modeLoop2", ["92 10"]],
    ["pad1.1", ["96 00"]], ["pad1.2", ["96 01"]], ["pad1.3", ["96 02"]], ["pad1.4", ["96 03"]],
    ["pad2.1", ["97 00"]], ["pad2.2", ["97 01"]], ["pad2.3", ["97 02"]], ["pad2.4", ["97 03"]],
  ];
  test("the table covers every button", () => {
    expect(plain.map(([id]) => id).sort()).toEqual([...BUTTONS].sort());
  });
  test.each(plain)("%s", (id, notes) => {
    tap(id);
    expect(out()).toEqual([...notes.map((n) => `${n} 7f`), ...notes.map((n) => `${n} 00`)]);
  });

  test.each([
    ["sync1", "94 05"], ["cue1", "94 06"], ["play1", "94 07"], ["phones1", "94 0c"],
    ["sync2", "95 05"], ["cue2", "95 06"], ["play2", "95 07"], ["phones2", "95 0c"],
    ["modeHotcue1", "91 11"], ["modeLoop1", "91 12"],
    ["modeHotcue2", "92 11"], ["modeLoop2", "92 12"],
    ["pad1.1", "96 08"], ["pad2.4", "97 0b"],
  ] as [ButtonId, string][])("SHIFT + %s", (id, note) => {
    device.press("shift");
    out();
    tap(id);
    expect(out()).toEqual([`${note} 7f`, `${note} 00`]);
  });

  test("a release repeats what was pressed, even if SHIFT went up first", () => {
    device.press("shift");
    device.press("play1");
    device.release("shift");
    out();
    device.release("play1");
    expect(out()).toEqual(["94 07 00"]);
  });

  test("pressing twice sends once, releasing an idle button nothing", () => {
    device.press("cue1");
    device.press("cue1");
    device.release("cue2");
    expect(out()).toEqual(["91 06 7f"]);
  });

  test("an unknown button is refused", () => {
    expect(() => device.press("nope" as ButtonId)).toThrow(RangeError);
  });
});

describe("pad modes", () => {
  const select: [ButtonId, boolean][] = [
    ["modeHotcue1", false], ["modeLoop1", false], ["modeHotcue1", true], ["modeLoop1", true],
  ];
  test.each(PAD_MODES.map((mode, i) => [mode, i] as const))("%s bank", (mode, i) => {
    const [button, shift] = select[i]!;
    if (shift) device.press("shift");
    tap(button);
    device.release("shift");
    expect(device.snapshot().padMode).toEqual({ 1: mode, 2: "hotcue" });
    out();
    device.press("pad1.3");
    expect(out()).toEqual([`96 ${(i * 16 + 2).toString(16).padStart(2, "0")} 7f`]);
  });

  test("shifted modes blink the button they share, the others are steady", () => {
    expect(leds().modeHotcue1).toEqual({ on: true, blink: false });
    device.press("shift");
    tap("modeLoop1");
    expect(leds().modeHotcue1.on).toBe(false);
    expect(leds().modeLoop1).toEqual({ on: true, blink: true });
  });

  test("the host can switch the bank", () => {
    device.receive([0x92, 0x11, 0x7f]);
    expect(device.snapshot().padMode).toEqual({ 1: "hotcue", 2: "fx" });
    expect(out()).toEqual([]);
  });
});

describe("knobs and faders", () => {
  test("send 14 bits, coarse then fine", () => {
    device.setKnob("crossfader", 0x1fff);
    device.setKnob("master", MAX_VALUE);
    device.setKnob("headphones", 0);
    device.setKnob("volume1", 0);
    device.setKnob("tempo2", 0x2001);
    expect(out()).toEqual([
      "b0 00 3f", "b0 20 7f", "b0 03 7f", "b0 23 7f", "b0 04 00", "b0 24 00",
      "b1 00 00", "b1 20 00", "b2 08 40", "b2 28 01",
    ]);
  });

  test("BASS/FILTER switches what the lower knobs send, and lights up for filter", () => {
    device.setKnob("bassFilter1", 0);
    tap("bassFilter");
    expect(leds().bassFilter.on).toBe(true);
    device.setKnob("bassFilter1", MAX_VALUE);
    expect(out().filter((m) => m.startsWith("b"))).toEqual(["b1 02 00", "b1 22 00", "b1 01 7f", "b1 21 7f"]);
  });

  test("SHIFT moves a deck's knobs to its shift channel", () => {
    device.press("shift");
    out();
    device.setKnob("bassFilter2", 0);
    expect(out()).toEqual(["b5 02 00", "b5 22 00"]);
  });

  test("clamp, ignore no-ops, refuse nonsense", () => {
    device.setKnob("tempo1", 99999);
    expect(device.snapshot().knobs.tempo1).toBe(MAX_VALUE);
    out();
    device.setKnob("tempo1", MAX_VALUE);
    expect(out()).toEqual([]);
    expect(() => device.setKnob("tempo1", Number.NaN)).toThrow(RangeError);
  });

  test("the host can ask for all positions", () => {
    device.receive([0xb0, 0x7f, 0x7f]);
    const messages = out();
    expect(messages).toHaveLength(KNOBS.length * 2);
    expect(messages).toContain(`b1 08 ${(CENTER >> 7).toString(16)}`);
    expect(messages).toContain("b2 00 7f");
  });
});

describe("jog wheels", () => {
  test.each([[1, "1"], [2, "2"]] as [Deck, string][])("deck %i", (deck, ch) => {
    device.turn(deck, 2);
    device.turn(deck, -1);
    device.touch(deck, true);
    device.turn(deck, -1);
    device.touch(deck, false);
    expect(out()).toEqual([
      `b${ch} 09 01`, `b${ch} 09 01`, `b${ch} 09 7f`,
      `9${ch} 08 7f`, `b${ch} 0a 7f`, `9${ch} 08 00`,
    ]);
    expect(device.snapshot().jog[deck]).toBe(0);
  });

  test("SHIFT + touch, let go after SHIFT", () => {
    device.press("shift");
    out();
    device.touch(2, true);
    device.turn(2, 1);
    device.release("shift");
    device.touch(2, false);
    expect(out()).toEqual(["95 08 7f", "b5 0a 01", "90 03 00", "95 08 00"]);
  });
});

describe("lights", () => {
  test("note on lights, velocity 0 and note off darken", () => {
    device.receive([0x91, 0x07, 0x7f]);
    expect(leds().play1.on).toBe(true);
    expect(leds().play2.on).toBe(false);
    device.receive([0x91, 0x07, 0x00]);
    expect(leds().play1.on).toBe(false);
    device.receive([0x92, 0x06, 0x7f]);
    device.receive([0x82, 0x06, 0x40]);
    expect(leds().cue2.on).toBe(false);
  });

  test("pressing a button does not light it, that is the host's call", () => {
    device.press("play1");
    expect(leds().play1.on).toBe(false);
  });

  test("pads remember each bank's lights", () => {
    device.receive([0x96, 0x00, 0x7e]);
    device.receive([0x96, 0x11, 0x7f]);
    expect([leds()["pad1.1"].on, leds()["pad1.2"].on]).toEqual([true, false]);
    tap("modeLoop1");
    expect([leds()["pad1.1"].on, leds()["pad1.2"].on]).toEqual([false, true]);
  });

  test("SHIFT shows the shifted light if the host has set it", () => {
    device.receive([0x91, 0x05, 0x7f]);
    device.receive([0x92, 0x05, 0x7f]);
    device.receive([0x94, 0x05, 0x00]);
    device.press("shift");
    expect(leds().sync1.on).toBe(false);
    expect(leds().sync2.on).toBe(true);
    device.release("shift");
    expect(leds().sync1.on).toBe(true);
  });

  test("headphone lights follow the host while SHIFT is held", () => {
    device.press("shift");
    device.receive([0x91, 0x0c, 0x7f]);
    expect(leds().phones1.on).toBe(true);
  });

  test("base lights fade on their own until the host takes over", () => {
    expect(leds().base1.auto).toBe(true);
    device.receive([0x90, 0x24, 0x00]);
    expect(leds().base1.on).toBe(false);
    device.receive([0x91, 0x23, 0b1100000]);
    expect(leds().base1).toEqual({ on: true, rgb: [255, 0, 0] });
    expect(leds().base2.on).toBe(false);
  });

  test("base colour is rrgggbb", () => {
    expect(decodeBaseColor(0b0011100)).toEqual([0, 255, 0]);
    expect(decodeBaseColor(0b0000011)).toEqual([0, 0, 255]);
    expect(decodeBaseColor(0x7f)).toEqual([255, 255, 255]);
  });
});

test("answers the identity request, whatever device ID it names", () => {
  device.receive([0xf0, 0x7e, 0x00, 0x06, 0x01, 0xf7]);
  expect(sent).toEqual([IDENTITY_REPLY]);
});

test("ignores unrelated messages", () => {
  for (const message of [[0xf8], [0xe1, 0, 0], [0xf0, 1, 0xf7], [0xb1, 0x7f, 0x7f], []]) device.receive(message);
  expect(sent).toEqual([]);
});

