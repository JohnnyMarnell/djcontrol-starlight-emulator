import type { Snapshot } from "./device.ts";
import type { ButtonId, Deck, KnobId } from "./protocol.ts";

/** Browser -> server: what the hands do. */
export type Gesture =
  | { type: "press" | "release"; id: ButtonId }
  | { type: "knob"; id: KnobId; value: number }
  | { type: "touch"; deck: Deck; on: boolean }
  | { type: "turn"; deck: Deck; ticks: number };

export interface LogEntry {
  /** out: controller to host, in: host to controller */
  dir: "out" | "in";
  bytes: number[];
  name: string;
}

/** Server -> browser. */
export type Update =
  | { type: "hello"; midi: string | null; state: Snapshot }
  | { type: "state"; state: Snapshot }
  | { type: "midi"; entries: LogEntry[] };
