import { expect, test } from "bun:test";
import { BUTTONS, DECKS, KNOBS } from "../../src/protocol.ts";
import { BUTTON_SPECS, KEYS, KNOB_SPECS } from "../../web/layout.ts";

const actions = Object.values(KEYS);

test("every control is on the panel, once", () => {
  expect(BUTTON_SPECS.map((s) => s.id).sort()).toEqual([...BUTTONS].sort());
  expect(KNOB_SPECS.map((s) => s.id).sort()).toEqual([...KNOBS].sort());
});

test("every control can be played from the keyboard", () => {
  for (const id of BUTTONS) expect(actions).toContainEqual({ button: id });
  for (const step of [1, -1] as const) {
    for (const id of KNOBS) expect(actions).toContainEqual({ knob: id, step });
    for (const deck of DECKS) {
      for (const touch of [true, false]) expect(actions).toContainEqual({ jog: deck, dir: step, touch });
    }
  }
});

test("no two buttons overlap", () => {
  for (const a of BUTTON_SPECS) {
    for (const b of BUTTON_SPECS) {
      if (a === b) continue;
      const apart = a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y;
      expect(apart, `${a.id} and ${b.id}`).toBe(true);
    }
  }
});
