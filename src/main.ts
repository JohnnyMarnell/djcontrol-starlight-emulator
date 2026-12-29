#!/usr/bin/env bun
import { parseArgs } from "node:util";
import { PORT_NAME } from "./protocol.ts";

const HELP = `Emulates a Hercules DJControl Starlight: a virtual MIDI device with a browser GUI.

Usage: bun start [options]

  --port <n>      HTTP port of the GUI (default 7340)
  --host <addr>   Address to listen on (default 127.0.0.1; 0.0.0.0 lets phones on your LAN play)
  --name <name>   MIDI port name (default "${PORT_NAME}", which is how DJ software recognises it)
  --no-midi       GUI only, without a MIDI port
  --help          This text

Start it before Mixxx, which looks for controllers when it launches.`;

const { values } = parseArgs({
  allowNegative: true,
  options: {
    port: { type: "string", default: "7340" },
    host: { type: "string", default: "127.0.0.1" },
    name: { type: "string", default: PORT_NAME },
    midi: { type: "boolean", default: true },
    help: { type: "boolean", default: false },
  },
});
if (values.help) {
  console.log(HELP);
  process.exit(0);
}

try {
  const port = Number(values.port);
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error(`bad port ${values.port}`);
  const { startServer } = await import("./server.ts");
  const midi = values.midi ? (await import("./midi.ts")).openVirtualPort(values.name) : null;
  const server = startServer({ host: values.host, port, midi });
  console.log(`GUI   ${server.url}`);
  console.log(`MIDI  ${midi ? midi.name : "off"}`);
  for (const signal of ["SIGINT", "SIGTERM"] as const) {
    process.on(signal, () => void server.stop().then(() => process.exit(0)));
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}
