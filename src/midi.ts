import { Input, Output } from "@julusian/midi";
import type { MidiPort } from "./server.ts";

/**
 * Publishes a virtual MIDI device: ALSA sequencer ports on Linux, CoreMIDI
 * endpoints on macOS. Windows has no virtual ports.
 */
export function openVirtualPort(name: string): MidiPort {
  if (process.platform === "win32") {
    throw new Error("Windows cannot create virtual MIDI ports. Use loopMIDI, or --no-midi.");
  }
  let input: Input | undefined;
  let output: Output | undefined;
  try {
    input = new Input();
    output = new Output();
    input.ignoreTypes(false, true, true); // identity requests are SysEx
    output.openVirtualPort(name);
    input.openVirtualPort(name);
  } catch (error) {
    input?.destroy();
    output?.destroy();
    const hint =
      process.platform === "linux"
        ? "\nIs /dev/snd/seq there and readable? `sudo modprobe snd-seq`, and add yourself to the audio group."
        : "";
    throw new Error(`Cannot create the MIDI port "${name}": ${error}${hint}`);
  }
  const [from, to] = [input, output];
  return {
    name,
    send: (message) => to.sendMessage([...message]),
    onMessage: (handler) => from.on("message", (_delta, message) => handler(message)),
    close() {
      from.destroy();
      to.destroy();
    },
  };
}
