import { expect, test } from "bun:test";
import mapping from "../fixtures/mixxx-mapping.json";
import { Starlight } from "../../src/device.ts";
import { BUTTONS, DECKS, KNOBS, type ButtonId } from "../../src/protocol.ts";

const key = (status: number, data1: number) => `${status.toString(16)} ${data1.toString(16).padStart(2, "0")}`;

/** Does everything a pair of hands can do, in every pad mode, with and without SHIFT. */
function everythingItCanSend(): Set<string> {
  const seen = new Set<string>();
  const device = new Starlight(([status, data1]) => seen.add(key(status!, data1!)));
  const tap = (id: ButtonId) => {
    device.press(id);
    device.release(id);
  };
  let position = 0;
  for (const bankShift of [false, true]) {
    for (const bank of ["modeHotcue", "modeLoop"] as const) {
      if (bankShift) device.press("shift");
      for (const deck of DECKS) tap(`${bank}${deck}`);
      device.release("shift");
      for (const shift of [false, true]) {
        if (shift) device.press("shift");
        for (const id of BUTTONS) if (id !== "shift" && !id.startsWith("mode")) tap(id);
        // The lower knobs have two jobs, BASS/FILTER switches between them
        for (const id of KNOBS) device.setKnob(id, ++position);
        tap("bassFilter");
        for (const id of KNOBS) device.setKnob(id, ++position);
        for (const deck of DECKS) {
          device.turn(deck, 1);
          device.touch(deck, true);
          device.turn(deck, 1);
          device.touch(deck, false);
        }
        device.release("shift");
      }
    }
  }
  return seen;
}

test("every input Mixxx maps can be played", () => {
  const possible = everythingItCanSend();
  expect(mapping.inputs.length).toBeGreaterThan(80);
  expect(mapping.inputs.filter((i) => !possible.has(key(i.status, i.midino)))).toEqual([]);
});

test("every light Mixxx sets shows up", () => {
  const dark: string[] = [];
  for (const { status, midino, target } of mapping.outputs) {
    const channel = status & 0x0f;
    const device = new Starlight(() => {});
    const isPad = channel >= 6;
    if (isPad) device.receive([0x90 | (channel - 5), 0x0f + (midino >> 4), 0x7f]);
    if (channel === 3 || channel === 4 || (isPad && midino & 8)) device.press("shift");
    const count = () => Object.values(device.snapshot().leds).filter((led) => led.on).length;
    const before = count();
    device.receive([status, midino, 0x7f]);
    if (count() !== before + 1) dark.push(`${key(status, midino)} ${target}`);
  }
  // Mixxx sends sync_leader to channels 3 and 4, but the unit's SHIFT layer is
  // on 4 and 5. See "Things that look wrong upstream" in docs/midi.md.
  expect(dark).toEqual(["93 05 [Channel1],sync_leader"]);
});
