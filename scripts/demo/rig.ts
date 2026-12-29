/**
 * Brings up everything the demo needs, on a virtual screen and a virtual sound
 * card: JACK, Xvfb, the emulator, Mixxx with a throwaway profile, and a browser.
 */
import { chromium, type Page } from "@playwright/test";
import type { Subprocess } from "bun";
import { mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { openVirtualPort } from "../../src/midi.ts";
import { PORT_NAME } from "../../src/protocol.ts";
import { startServer } from "../../src/server.ts";

export const SCREEN = { width: 1920, height: 1080 };
/** Mixxx on top, the emulator below. */
export const SPLIT = 640;

const DISPLAY = ":87";
const JACK_SERVER = "starlight-demo";
const REMOTE = "http://127.0.0.1:7341";

export interface DeckState {
  playing: boolean;
  bpm: number;
  file_bpm: number;
  rate_ratio: number;
  position_seconds: number;
  duration: number;
  volume: number;
  eq_low: number;
  filter: number;
  sync_enabled: number;
  track: { title: string; artist: string } | null;
}
export interface MixxxState {
  crossfader: number;
  decks: [DeckState, DeckState];
}

async function request(path: string, body?: unknown): Promise<any> {
  const response = await fetch(REMOTE + path, body ? { method: "POST", body: JSON.stringify(body) } : {});
  const json = await response.json();
  if (!response.ok) throw new Error(`${path}: ${response.status} ${JSON.stringify(json)}`);
  return json;
}

/** The fork's remote control. The demo only uses it to prepare and to check. */
export const mixxx = {
  state: (): Promise<MixxxState> => request("/state"),
  get: async (group: string, key: string): Promise<number> =>
    (await request(`/control?${new URLSearchParams({ group, key })}`)).value,
  set: (group: string, key: string, value: number) => request("/control", { group, key, value }),
  load: (deck: 1 | 2, path: string) => request("/load", { deck, path }),
};

export async function until<T>(what: string, check: () => Promise<T | false | null | undefined>, seconds = 30): Promise<T> {
  const end = Date.now() + seconds * 1000;
  let last: unknown;
  while (Date.now() < end) {
    try {
      const result = await check();
      if (result) return result;
    } catch (error) {
      last = error;
    }
    await Bun.sleep(100);
  }
  throw new Error(`timed out waiting for ${what}${last ? `: ${last}` : ""}`);
}

export async function startRig(options: { mixxxRoot: string; workDir: string }) {
  const { mixxxRoot, workDir } = options;
  rmSync(workDir, { recursive: true, force: true });
  const profile = join(workDir, "profile");
  mkdirSync(profile, { recursive: true });
  mkdirSync(join(workDir, "music"));

  const processes: Subprocess[] = [];
  const cleanups: (() => unknown)[] = [];
  const env = {
    ...process.env, DISPLAY, JACK_DEFAULT_SERVER: JACK_SERVER, JACK_NO_START_SERVER: "1",
    QT_QPA_PLATFORM: "xcb", LIBGL_ALWAYS_SOFTWARE: "1",
  } as Record<string, string>;
  const spawn = (name: string, command: string[]) => {
    const child = Bun.spawn(command, {
      env, stdin: "pipe",
      stdout: Bun.file(join(workDir, `${name}.log`)), stderr: Bun.file(join(workDir, `${name}.err`)),
    });
    processes.push(child);
    return child;
  };
  const stop = async () => {
    for (const cleanup of cleanups.reverse()) await cleanup();
    for (const child of processes.reverse()) {
      child.kill("SIGTERM");
      await Promise.race([child.exited, Bun.sleep(8000)]);
      child.kill("SIGKILL");
    }
  };
  const run = async (command: string[]): Promise<string> => {
    const child = Bun.spawn(command, { env, stdout: "pipe", stderr: "pipe" });
    const [out, err] = await Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text()]);
    if ((await child.exited) !== 0) throw new Error(`${command.join(" ")}: ${err || out}`);
    return out;
  };

  try {
    spawn("xvfb", ["Xvfb", DISPLAY, "-screen", "0", `${SCREEN.width}x${SCREEN.height}x24`, "-nolisten", "tcp"]);
    await until("Xvfb", () => run(["xdotool", "getdisplaygeometry"]));
    await Bun.write(join(workDir, "openbox.xml"), `<?xml version="1.0"?>
<openbox_config xmlns="http://openbox.org/3.4/rc"><applications>
<application class="*"><decor>no</decor></application>
<application title="*Mixxx" type="normal"><position force="yes"><x>0</x><y>0</y></position>
<size><width>${SCREEN.width}</width><height>${SPLIT}</height></size></application>
</applications></openbox_config>`);
    spawn("openbox", ["openbox", "--config-file", join(workDir, "openbox.xml")]);
    spawn("jack", ["jackd", "-n", JACK_SERVER, "--no-realtime", "-d", "dummy", "-r", "48000", "-p", "1024"]);
    await until("JACK", () => run(["jack_lsp"]));

    // The controller has to be there before Mixxx looks for it.
    const emulator = startServer({ host: "127.0.0.1", port: 0, midi: openVirtualPort(PORT_NAME) });
    cleanups.push(() => emulator.stop());

    const device = PORT_NAME.replaceAll(" ", "_");
    await Bun.write(join(profile, "mixxx.cfg"), `[Config]
ResizableSkin LateNight
Scheme PaleMoon
StartInFullscreen 0

[Controller]
${device} 1

[ControllerPreset]
${device} Hercules DJControl Starlight.midi.xml

[Library]
RescanOnStartup 0
`);
    await Bun.write(join(profile, "soundconfig.xml"), `<!DOCTYPE SoundManagerConfig>
<SoundManagerConfig api="JACK Audio Connection Kit" samplerate="48000" latency="5" sync_buffers="2" deck_count="2">
 <SoundDevice name="system" deviceIndex="0"><output type="Master" index="0" channel="0" channel_count="2"/></SoundDevice>
</SoundManagerConfig>
`);
    const mixxxProcess = spawn("mixxx", [
      join(mixxxRoot, "build/mixxx"), "--resource-path", join(mixxxRoot, "res"),
      "--settings-path", profile, "--remote-control-port", new URL(REMOTE).port, "--controller-debug",
    ]);
    // Answers of the first-run dialogs (music folder, and the like)
    const dismiss = setInterval(() => {
      void run(["xdotool", "search", "--name", "Choose music library|Welcome|Mixxx - |Error|Warning"])
        .then((ids) => Promise.all(ids.trim().split("\n").map(async (id) => {
          const title = await run(["xdotool", "getwindowname", id]);
          console.log(`window: ${title.trim()}`);
        })))
        .catch(() => {});
    }, 5000);
    cleanups.push(() => clearInterval(dismiss));

    const browser = await chromium.launchPersistentContext(join(workDir, "browser"), {
      headless: false, viewport: null, env,
      args: [
        `--app=${emulator.url}`, `--window-position=0,${SPLIT}`,
        `--window-size=${SCREEN.width},${SCREEN.height - SPLIT}`, "--force-device-scale-factor=1",
      ],
      ignoreDefaultArgs: ["--enable-automation"],
    });
    cleanups.push(() => browser.close());
    const page: Page = browser.pages()[0]!;
    await page.waitForSelector("body[data-connected]");

    return { emulator, page, run, spawn, stop, env, mixxxProcess, profile, workDir };
  } catch (error) {
    await stop();
    throw error;
  }
}
