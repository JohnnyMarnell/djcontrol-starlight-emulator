import type { ButtonId, Deck, KnobId } from "../src/protocol.ts";

/**
 * Where everything is, in the pixels of docs/reference/starlight-top-view.jpg.
 * The panel's viewBox uses the same units, so the two can be laid over each other.
 */

export interface ButtonSpec {
  id: ButtonId;
  x: number;
  y: number;
  w: number;
  h: number;
  look: "orange" | "green" | "blue" | "white" | "pad" | "shift" | "dot";
  label: string;
  /** Printed under the button: what SHIFT makes of it. */
  sub?: string;
  /** Which end is rounded. */
  round?: "left" | "right";
}

export interface KnobSpec {
  id: KnobId;
  kind: "knob" | "vertical" | "horizontal";
  x: number;
  y: number;
  /** Knob radius, or half the fader's travel. The top of a vertical fader is its maximum. */
  r: number;
  label: string;
}

export const PHONES_ICON = "\u{1F3A7}︎";
export const PLAY_ICON = "▶/❚❚";

/** Deck 2's block of buttons, relative to deck 1's. */
const SHIFTED = { transport: 1208, pads: 542, phones: 648 };

function deckButtons(deck: Deck): ButtonSpec[] {
  const on = (offset: number) => (deck === 1 ? 0 : offset);
  const t = on(SHIFTED.transport);
  const p = on(SHIFTED.pads);
  const pad = (n: 1 | 2 | 3 | 4): ButtonSpec => ({
    id: `pad${deck}.${n}`,
    x: 526 + p + ((n - 1) % 2) * 116,
    y: n < 3 ? 428 : 543,
    w: 96,
    h: 96,
    look: "pad",
    label: String(n),
  });
  return [
    { id: `sync${deck}`, x: 133 + t, y: 599, w: 98, h: 52, look: "orange", label: "SYNC", sub: "OFF", round: "left" },
    { id: `cue${deck}`, x: 249 + t, y: 599, w: 98, h: 52, look: "orange", label: "CUE", sub: "I◀" },
    { id: `play${deck}`, x: 366 + t, y: 599, w: 98, h: 52, look: "green", label: PLAY_ICON, sub: "STUTTER", round: "right" },
    { id: `phones${deck}`, x: 536 + on(SHIFTED.phones), y: 231, w: 86, h: 40, look: "blue", label: PHONES_ICON,
      sub: deck === 1 ? "CUE MASTER" : "CUE + MIX", round: deck === 1 ? "left" : "right" },
    { id: `modeHotcue${deck}`, x: 526 + p, y: 374, w: 96, h: 33, look: "white", label: "HOT CUE" },
    { id: `modeLoop${deck}`, x: 642 + p, y: 374, w: 96, h: 33, look: "white", label: "LOOP" },
    pad(1), pad(2), pad(3), pad(4),
  ];
}

export const BUTTON_SPECS: ButtonSpec[] = [
  { id: "shift", x: 536, y: 297, w: 86, h: 40, look: "shift", label: "SHIFT", round: "left" },
  { id: "vinyl", x: 1184, y: 298, w: 86, h: 40, look: "blue", label: "VINYL", round: "right" },
  { id: "bassFilter", x: 884, y: 230, w: 38, h: 38, look: "dot", label: "BASS / FILTER" },
  ...deckButtons(1),
  ...deckButtons(2),
];

export const KNOB_SPECS: KnobSpec[] = [
  { id: "master", kind: "knob", x: 690, y: 284, r: 40, label: "MASTER" },
  { id: "headphones", kind: "knob", x: 1117, y: 284, r: 40, label: "HEADPHONES" },
  { id: "volume1", kind: "knob", x: 832, y: 332, r: 40, label: "VOLUME" },
  { id: "volume2", kind: "knob", x: 975, y: 332, r: 40, label: "VOLUME" },
  { id: "bassFilter1", kind: "knob", x: 832, y: 453, r: 40, label: "BASS / FILTER" },
  { id: "bassFilter2", kind: "knob", x: 975, y: 453, r: 40, label: "BASS / FILTER" },
  { id: "tempo1", kind: "vertical", x: 151, y: 372, r: 70, label: "TEMPO" },
  { id: "tempo2", kind: "vertical", x: 1651, y: 372, r: 70, label: "TEMPO" },
  { id: "crossfader", kind: "horizontal", x: 902, y: 585, r: 80, label: "CROSSFADER" },
];

/** Radii of the wheel's touch-sensitive top, and of the ring around it. */
export const JOG = { 1: { x: 340, y: 389 }, 2: { x: 1465, y: 391 }, top: 118, rim: 141 } as const;

export type KeyAction =
  | { button: ButtonId }
  | { knob: KnobId; step: 1 | -1 }
  | { jog: Deck; dir: 1 | -1; touch: boolean };

/** By KeyboardEvent.code, so that holding SHIFT or another layout changes nothing. */
export const KEYS: Record<string, KeyAction> = {
  ShiftLeft: { button: "shift" }, ShiftRight: { button: "shift" },
  KeyV: { button: "vinyl" }, KeyB: { button: "bassFilter" },

  KeyZ: { button: "sync1" }, KeyX: { button: "cue1" }, KeyC: { button: "play1" },
  KeyA: { button: "phones1" },
  Digit3: { button: "modeHotcue1" }, Digit4: { button: "modeLoop1" },
  Digit1: { button: "pad1.1" }, Digit2: { button: "pad1.2" },
  KeyQ: { button: "pad1.3" }, KeyW: { button: "pad1.4" },
  KeyS: { jog: 1, dir: -1, touch: false }, KeyD: { jog: 1, dir: 1, touch: false },
  KeyE: { jog: 1, dir: -1, touch: true }, KeyR: { jog: 1, dir: 1, touch: true },
  KeyT: { knob: "volume1", step: 1 }, KeyG: { knob: "volume1", step: -1 },
  Digit6: { knob: "bassFilter1", step: 1 }, Digit5: { knob: "bassFilter1", step: -1 },
  KeyF: { knob: "tempo1", step: 1 }, KeyN: { knob: "tempo1", step: -1 },

  Comma: { button: "sync2" }, Period: { button: "cue2" }, Slash: { button: "play2" },
  Quote: { button: "phones2" },
  Digit9: { button: "modeHotcue2" }, Digit0: { button: "modeLoop2" },
  Digit7: { button: "pad2.1" }, Digit8: { button: "pad2.2" },
  KeyU: { button: "pad2.3" }, KeyI: { button: "pad2.4" },
  KeyK: { jog: 2, dir: -1, touch: false }, KeyL: { jog: 2, dir: 1, touch: false },
  KeyO: { jog: 2, dir: -1, touch: true }, KeyP: { jog: 2, dir: 1, touch: true },
  KeyY: { knob: "volume2", step: 1 }, KeyH: { knob: "volume2", step: -1 },
  Equal: { knob: "bassFilter2", step: 1 }, Minus: { knob: "bassFilter2", step: -1 },
  KeyJ: { knob: "tempo2", step: 1 }, KeyM: { knob: "tempo2", step: -1 },

  ArrowLeft: { knob: "crossfader", step: -1 }, ArrowRight: { knob: "crossfader", step: 1 },
  BracketRight: { knob: "master", step: 1 }, BracketLeft: { knob: "master", step: -1 },
  Backslash: { knob: "headphones", step: 1 }, Semicolon: { knob: "headphones", step: -1 },
};

const KEY_NAMES: Record<string, string> = {
  ShiftLeft: "Shift", ShiftRight: "Shift", Comma: ",", Period: ".", Slash: "/", Quote: "'",
  Equal: "=", Minus: "-", BracketLeft: "[", BracketRight: "]", Backslash: "\\", Semicolon: ";",
  ArrowLeft: "←", ArrowRight: "→",
};

export function keyName(code: string): string {
  return KEY_NAMES[code] ?? code.replace(/^(Key|Digit)/, "");
}
