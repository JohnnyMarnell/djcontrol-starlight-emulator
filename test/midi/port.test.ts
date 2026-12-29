/**
 * Talks to the emulator through the operating system's MIDI, as Mixxx does.
 * Needs a MIDI system, and fails without one: on Linux that is /dev/snd/seq.
 */
import { afterAll, beforeAll, expect, test } from "bun:test";
import { Input, Output } from "@julusian/midi";
import { openVirtualPort } from "../../src/midi.ts";
import { startServer } from "../../src/server.ts";

const NAME = `Starlight test ${process.pid}`;
const received: number[][] = [];
let server: ReturnType<typeof startServer>;
let input: Input;
let output: Output;

function find(port: Input | Output): number {
  for (let i = 0; i < port.getPortCount(); i++) if (port.getPortName(i).includes(NAME)) return i;
  throw new Error(`port "${NAME}" is not visible to other programs`);
}
async function until(check: () => boolean) {
  const end = Date.now() + 2000;
  while (!check()) {
    if (Date.now() > end) throw new Error(`timed out, received ${JSON.stringify(received)}`);
    await Bun.sleep(5);
  }
}

beforeAll(() => {
  server = startServer({ host: "127.0.0.1", port: 0, midi: openVirtualPort(NAME) });
  input = new Input();
  output = new Output();
  input.ignoreTypes(false, true, true);
  input.on("message", (_delta, message) => received.push(message));
  input.openPort(find(input));
  output.openPort(find(output));
});
afterAll(async () => {
  input?.destroy();
  output?.destroy();
  await server?.stop();
});

test("the host hears the controller", async () => {
  server.device.press("play1");
  await until(() => received.length > 0);
  expect(received).toEqual([[0x91, 0x07, 0x7f]]);
});

test("the controller hears the host", async () => {
  output.sendMessage([0x91, 0x07, 0x7f]);
  await until(() => server.device.snapshot().leds.play1.on);
});

test("SysEx gets through both ways", async () => {
  received.length = 0;
  output.sendMessage([0xf0, 0x7e, 0x7f, 0x06, 0x01, 0xf7]);
  await until(() => received.length > 0);
  expect(received[0]!.slice(5, 11)).toEqual([0x00, 0x01, 0x4e, 0x02, 0x00, 0x1b]);
});
