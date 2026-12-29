import type { ServerWebSocket } from "bun";
import page from "../web/index.html";
import { describe } from "./describe.ts";
import { Starlight, type MidiMessage } from "./device.ts";
import type { ButtonId, Deck } from "./protocol.ts";
import type { Gesture, LogEntry, Update } from "./wire.ts";

/** The other end of the USB cable. */
export interface MidiPort {
  readonly name: string;
  send(message: MidiMessage): void;
  onMessage(handler: (message: MidiMessage) => void): void;
  close(): void;
}

/** What one browser is holding, so that a closed tab lets go of it. */
interface Client {
  held: Set<ButtonId>;
  touching: Set<Deck>;
}

const FRAME_MS = 16;

export function startServer(options: { host: string; port: number; midi: MidiPort | null }) {
  const { midi } = options;
  const sockets = new Set<ServerWebSocket<Client>>();
  let log: LogEntry[] = [];
  let dirty = false;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const broadcast = (update: Update) => {
    const text = JSON.stringify(update);
    for (const socket of sockets) socket.send(text);
  };
  // A jog wheel or a level meter makes hundreds of messages a second. MIDI goes
  // out at once, the browsers get one update per frame.
  const schedule = () => {
    timer ??= setTimeout(() => {
      timer = null;
      if (log.length > 0) broadcast({ type: "midi", entries: log });
      log = [];
      if (dirty) broadcast({ type: "state", state: device.snapshot() });
      dirty = false;
    }, FRAME_MS);
  };
  const record = (dir: LogEntry["dir"], message: MidiMessage) => {
    log.push({ dir, bytes: [...message], name: describe(message) });
    schedule();
  };

  const device = new Starlight(
    (message) => {
      midi?.send(message);
      record("out", message);
    },
    () => {
      dirty = true;
      schedule();
    },
  );
  const receive = (message: MidiMessage) => {
    record("in", message);
    device.receive(message);
  };
  midi?.onMessage(receive);

  const perform = (gesture: Gesture, client: Client) => {
    switch (gesture.type) {
      case "press":
        device.press(gesture.id);
        client.held.add(gesture.id);
        break;
      case "release":
        device.release(gesture.id);
        client.held.delete(gesture.id);
        break;
      case "knob":
        device.setKnob(gesture.id, gesture.value);
        break;
      case "touch":
      case "turn":
        if (gesture.deck !== 1 && gesture.deck !== 2) throw new RangeError("bad deck");
        if (gesture.type === "turn") {
          device.turn(gesture.deck, gesture.ticks);
        } else {
          device.touch(gesture.deck, gesture.on);
          client.touching[gesture.on ? "add" : "delete"](gesture.deck);
        }
        break;
      default:
        throw new RangeError("unknown gesture");
    }
  };

  const server = Bun.serve<Client>({
    hostname: options.host,
    port: options.port,
    routes: {
      "/": page,
      "/state": () => Response.json(device.snapshot()),
    },
    fetch(request, server) {
      const url = new URL(request.url);
      if (url.pathname !== "/ws") return new Response("Not found", { status: 404 });
      // Other sites may not play this controller through a visitor's browser.
      const origin = request.headers.get("origin");
      if (origin && new URL(origin).host !== url.host) {
        return new Response("Forbidden", { status: 403 });
      }
      const client: Client = { held: new Set(), touching: new Set() };
      if (server.upgrade(request, { data: client })) return undefined;
      return new Response("Expected a WebSocket", { status: 426 });
    },
    websocket: {
      open(socket) {
        sockets.add(socket);
        const hello: Update = { type: "hello", midi: midi?.name ?? null, state: device.snapshot() };
        socket.send(JSON.stringify(hello));
      },
      message(socket, text) {
        try {
          perform(JSON.parse(String(text)) as Gesture, socket.data);
        } catch (error) {
          console.error(`ignored ${String(text).slice(0, 200)}: ${error}`);
        }
      },
      close(socket) {
        sockets.delete(socket);
        for (const id of socket.data.held) device.release(id);
        for (const deck of socket.data.touching) device.touch(deck, false);
      },
    },
  });

  return {
    url: server.url,
    device,
    /** Stands in for the host in tests, where there is no MIDI port. */
    receive,
    async stop() {
      if (timer) clearTimeout(timer);
      midi?.close();
      await server.stop(true);
    },
  };
}
