import { CC, LSB_OFFSET, NOTE, PAD_MODES } from "./protocol.ts";

const DECK_NOTES: Record<number, string> = {
  [NOTE.vinyl]: "VINYL", [NOTE.sync]: "SYNC", [NOTE.cue]: "CUE", [NOTE.play]: "PLAY",
  [NOTE.jogTouch]: "jog touch", [NOTE.phones]: "headphones", [NOTE.base]: "base light",
};
const DECK_CCS: Record<number, string> = {
  [CC.volume]: "volume", [CC.filter]: "filter", [CC.bass]: "bass", [CC.tempo]: "tempo",
  [CC.jogRim]: "jog rim", [CC.jogTouched]: "jog touched",
};
const GLOBAL_CCS: Record<number, string> = {
  [CC.crossfader]: "crossfader", [CC.master]: "master", [CC.headphones]: "headphones level",
  [CC.dumpRequest]: "send all positions",
};

/** Names a message for the monitor, in either direction. */
export function describe(message: readonly number[]): string {
  const [status = 0, data1 = 0] = message;
  if (status === 0xf0) return "identity";
  const channel = status & 0x0f;
  const isCc = (status & 0xf0) === 0xb0;
  if (channel === 0) {
    if (isCc) return named(GLOBAL_CCS, data1);
    return { [NOTE.bassFilter]: "BASS/FILTER", [NOTE.shift]: "SHIFT", [NOTE.baseAuto]: "base auto fade" }[data1] ?? "?";
  }
  if (channel === 6 || channel === 7) {
    const shift = data1 & 0x08 ? "SHIFT + " : "";
    return `deck ${channel - 5} ${shift}${PAD_MODES[data1 >> 4] ?? "?"} pad ${(data1 & 7) + 1}`;
  }
  const deck = channel > 3 ? channel - 3 : channel;
  const shift = channel > 3 ? "SHIFT + " : "";
  const mode = PAD_MODES[data1 - NOTE.mode];
  const name = isCc ? named(DECK_CCS, data1) : (DECK_NOTES[data1] ?? (mode ? `${mode} mode` : "?"));
  return `deck ${deck} ${shift}${name}`;
}

function named(names: Record<number, string>, cc: number): string {
  return names[cc] ?? (names[cc - LSB_OFFSET] ? `${names[cc - LSB_OFFSET]} (fine)` : "?");
}
