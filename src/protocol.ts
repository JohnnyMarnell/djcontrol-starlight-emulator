/**
 * The MIDI language of the Hercules DJControl Starlight.
 *
 * Where each byte comes from, and which ones are inferred, is in docs/midi.md.
 * Channels here are zero-based: channel 1 is status 0x91 / 0xB1.
 */

export type Deck = 1 | 2;
export const DECKS: readonly Deck[] = [1, 2];

export type PadMode = "hotcue" | "loop" | "fx" | "sampler";
/** Pad notes are `mode * 0x10 + pad`, plus 8 while SHIFT is held. */
export const PAD_MODES: readonly PadMode[] = ["hotcue", "loop", "fx", "sampler"];

export type ButtonId =
  | "shift"
  | "vinyl"
  | "bassFilter"
  | `${"sync" | "cue" | "play" | "phones" | "modeHotcue" | "modeLoop"}${Deck}`
  | `pad${Deck}.${1 | 2 | 3 | 4}`;

export type KnobId =
  | "crossfader"
  | "master"
  | "headphones"
  | `${"volume" | "bassFilter" | "tempo"}${Deck}`;

export type LedId = Exclude<ButtonId, "shift"> | `base${Deck}`;

export const NOTE = {
  bassFilter: 0x01,
  shift: 0x03, // channel 0
  vinyl: 0x03, // channels 1 and 2
  sync: 0x05,
  cue: 0x06,
  play: 0x07,
  jogTouch: 0x08,
  phones: 0x0c,
  mode: 0x0f, // + index into PAD_MODES
  base: 0x23, // host -> device only
  baseAuto: 0x24, // host -> device only, channel 0
} as const;

export const CC = {
  crossfader: 0x00, // channel 0
  master: 0x03, // channel 0
  headphones: 0x04, // channel 0
  volume: 0x00,
  filter: 0x01,
  bass: 0x02,
  tempo: 0x08,
  jogRim: 0x09,
  jogTouched: 0x0a,
  dumpRequest: 0x7f, // host -> device only, channel 0
} as const;

/** A controller's fine 7 bits are sent on its number + 0x20. */
export const LSB_OFFSET = 0x20;
export const MAX_VALUE = 0x3fff;
export const CENTER = 0x2000;

/** SHIFT moves a deck's messages from channel 1/2 to 4/5. */
export const SHIFT_CHANNEL_OFFSET = 3;
/** Pads stay on their own channel, 6/7, and add 8 to the note instead. */
export const PAD_CHANNEL_OFFSET = 5;
export const PAD_SHIFT_OFFSET = 0x08;

/** Detents the jog wheel reports per revolution, as Mixxx's mapping assumes. */
export const JOG_TICKS_PER_TURN = 248;

/** Measured from docs/video-text.md: 205 blinks averaged 1.02 s, half on. */
export const BLINK_PERIOD_MS = 1020;

export const PORT_NAME = "DJControl Starlight";

export const IDENTITY_REQUEST = [0xf0, 0x7e, 0x7f, 0x06, 0x01, 0xf7] as const;
export const IDENTITY_REPLY = [
  0xf0, 0x7e, 0x7f, 0x06, 0x02, 0x00, 0x01, 0x4e, 0x02, 0x00, 0x1b, 0x00, 0x01, 0x00, 0x00, 0x00,
  0xf7,
] as const;

export const BUTTONS: readonly ButtonId[] = [
  "shift",
  "vinyl",
  "bassFilter",
  ...DECKS.flatMap((d): ButtonId[] => [
    `sync${d}`, `cue${d}`, `play${d}`, `phones${d}`, `modeHotcue${d}`, `modeLoop${d}`,
    `pad${d}.1`, `pad${d}.2`, `pad${d}.3`, `pad${d}.4`,
  ]),
];

export const KNOBS: readonly KnobId[] = [
  "crossfader",
  "master",
  "headphones",
  ...DECKS.flatMap((d): KnobId[] => [`volume${d}`, `bassFilter${d}`, `tempo${d}`]),
];

export type Rgb = readonly [number, number, number];

/** The base lights take 7 bits of colour in one velocity: rr ggg bb. */
export function decodeBaseColor(value: number): Rgb {
  return [
    Math.round((((value >> 5) & 3) * 255) / 3),
    Math.round((((value >> 2) & 7) * 255) / 7),
    Math.round(((value & 3) * 255) / 3),
  ];
}
