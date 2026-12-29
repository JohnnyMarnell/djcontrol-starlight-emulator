/**
 * Records a transition between two songs of different tempo, mixed on the emulator alone.
 *
 *   sg audio -c 'bun scripts/demo/record.ts <mixxx checkout> <song 1> <song 2> <out.mp4>'
 *
 * Linux only. Needs jackd2, xvfb, openbox, xdotool and ffmpeg. The cue points in PLAN belong to the
 * songs of the first recording, other songs need their own.
 */
import { copyFileSync } from "node:fs";
import { basename, extname, join } from "node:path";
import { Hands } from "./hands.ts";
import { SCREEN, mixxx, startRig, until, type MixxxState } from "./rig.ts";

const [mixxxRoot, song1, song2, out, mode] = process.argv.slice(2);
if (!mixxxRoot || !song1 || !song2 || !out) {
  console.log("usage: record.ts <mixxx checkout> <song 1> <song 2> <out.mp4> [--setup-only]");
  process.exit(1);
}

/** Seconds into each file, on the first beat of a phrase. */
const PLAN = { start1: 84.5, start2: 24.9, deck2In: 109.4, bassSwap: 117.6, breakdown: 125.9 };

const rig = await startRig({ mixxxRoot, workDir: `${out}.work` });
const { page, run, spawn, emulator, workDir } = rig;
const samples: ({ t: number } & MixxxState)[] = [];
let sampler: ReturnType<typeof setInterval> | undefined;
try {
  await until("Mixxx", () => mixxx.state(), 90);
  const hands = new Hands(page, run);

  // --- Preparation, off camera ---
  const paths = [song1, song2].map((song) => {
    const path = join(workDir, "music", basename(song));
    copyFileSync(song, path); // Mixxx may write tags
    return path;
  });
  for (const deck of [1, 2] as const) {
    const group = `[Channel${deck}]`;
    await mixxx.load(deck, paths[deck - 1]!);
    await until(`deck ${deck} to be analysed`, async () => {
      const { file_bpm, track } = (await mixxx.state()).decks[deck - 1]!;
      return track && file_bpm > 0;
    }, 180);
    await mixxx.set(group, "quantize", 1);
    await mixxx.set(group, "keylock", 1); // both songs are in D, and stay there
    const { duration } = (await mixxx.state()).decks[deck - 1]!;
    await mixxx.set(group, "playposition", (deck === 1 ? PLAN.start1 : PLAN.start2) / duration);
    await Bun.sleep(500);
    for (const key of ["cue_set", "hotcue_1_set"]) {
      await mixxx.set(group, key, 1);
      await mixxx.set(group, key, 0);
    }
  }
  console.log("loaded", (await mixxx.state()).decks.slice(0, 2).map((d) => `${d.track!.title} ${d.file_bpm}`));
  // The controller tells Mixxx its positions, so the crossfader starts where the emulator has it.
  emulator.device.setKnob("crossfader", 0);
  await hands.dressPage();
  await page.locator("#log").evaluate((log) => log.replaceChildren());
  await until("the crossfader to reach Mixxx", async () => (await mixxx.state()).crossfader < -0.99);
  await Bun.sleep(1500);
  await run(["import", "-window", "root", join(workDir, "setup.png")]);
  if (mode === "--setup-only") throw new Error(`setup only, see ${workDir}/setup.png`);

  // --- On camera ---
  const raw = join(workDir, "raw.mkv");
  const recorder = spawn("ffmpeg", [
    "ffmpeg", "-y", "-loglevel", "warning",
    "-thread_queue_size", "1024", "-f", "x11grab", "-framerate", "30", "-draw_mouse", "1",
    "-video_size", `${SCREEN.width}x${SCREEN.height}`, "-i", ":87",
    "-thread_queue_size", "1024", "-f", "jack", "-channels", "2", "-i", "recorder",
    "-c:v", "libx264", "-preset", "ultrafast", "-crf", "14", "-c:a", "pcm_s16le", raw,
  ]);
  const ports = await until("the recorder", async () => {
    const list = (await run(["jack_lsp"])).split("\n");
    const from = list.filter((p) => !p.startsWith("system:") && !p.startsWith("recorder:") && /out/i.test(p));
    return list.some((p) => p.startsWith("recorder:")) && from.length >= 2 && from;
  });
  await run(["jack_connect", ports[0]!, "recorder:input_1"]);
  await run(["jack_connect", ports[1]!, "recorder:input_2"]);

  const began = performance.now();
  sampler = setInterval(() => {
    void mixxx.state().then((state) => samples.push({ t: (performance.now() - began) / 1000, ...state }), () => {});
  }, 250);

  /** Waits until deck 1 has reached a point in its song. */
  const at = async (seconds: number) => {
    for (;;) {
      const deck = (await mixxx.state()).decks[0];
      const left = (seconds - deck.position_seconds) / deck.rate_ratio;
      if (left <= 0) return;
      await Bun.sleep(Math.max(5, Math.min(left * 1000 - 5, 200)));
    }
  };
  const bpm = (value: number) => value.toFixed(1);
  const [one, two] = (await mixxx.state()).decks;

  await hands.caption(`Deck 1: ${bpm(one.file_bpm)} BPM. Deck 2, waiting: ${bpm(two.file_bpm)} BPM.`);
  await Bun.sleep(1500);
  await hands.click("play1");
  await Bun.sleep(3500);
  await hands.caption("Deck 2 goes to the headphones");
  await hands.click("phones2");
  await Bun.sleep(1200);
  await hands.caption("Take the bass out of deck 2");
  await hands.drag("bassFilter2", 0, 1.6);
  await Bun.sleep(800);
  await hands.caption(`SYNC: deck 2 slows down from ${bpm(two.file_bpm)} to ${bpm(one.bpm)} BPM`);
  await hands.hover("sync2");
  await hands.tap(900); // a short tap matches the tempo once, holding locks it and lights the button
  await Bun.sleep(300);
  const { sync_enabled } = (await mixxx.state()).decks[1];
  await hands.hover("play2");
  await at(PLAN.deck2In - 0.12);
  await hands.tap();
  await hands.caption("Deck 2 comes in on the beat");
  await hands.drag("crossfader", 0.5, 6);

  await hands.caption("Swap the bass lines");
  await hands.hover("vinyl", 0.2); // out of the way
  await at(PLAN.bassSwap - 1.2);
  await hands.drag("bassFilter1", 0, 0.8);
  await hands.drag("bassFilter2", 0.5, 0.8);

  await hands.caption("Two songs, one tempo");
  await hands.click("phones2");

  // Deck 1 has no bass from here on, so its knob can go back to the centre unheard. The filter
  // starts where the knob stands, and off the centre it would cut in at once.
  await at(PLAN.breakdown);
  await hands.caption("BASS/FILTER switches the knobs: sweep a filter over deck 1");
  await hands.drag("bassFilter1", 0.5, 0.6);
  await hands.click("bassFilter");
  await hands.drag("bassFilter1", 0.82, 4);

  await hands.caption("LOOP mode, pad 3: hold four beats of deck 1");
  await hands.click("modeLoop1");
  await hands.click("pad1.3");
  await Bun.sleep(1500);
  await hands.caption("Crossfader over to deck 2, on the keyboard this time (→)");
  await hands.holdKey("Right", 3.4);
  await hands.caption("Deck 1 is done");
  await hands.click("pad1.3");
  await hands.click("play1");
  await Bun.sleep(600);

  await hands.caption("SYNC off, and the tempo fader brings deck 2 back to its own speed");
  await hands.click("sync2");
  // The fader takes over once it passes the tempo that SYNC had set.
  await hands.drag("tempo2", 0.95, 1.2);
  await hands.drag("tempo2", 0.5, 6);
  await hands.caption(`Deck 2 at ${bpm((await mixxx.state()).decks[1].bpm)} BPM. One scratch…`);
  await Bun.sleep(2500);
  await hands.scratch(2, [-50, 50, -50, 50, -50, 50], 0.24);
  await hands.caption("…and that was the transition.");
  await Bun.sleep(5000);

  clearInterval(sampler);
  recorder.stdin.write("q");
  recorder.stdin.end();
  await recorder.exited;
  await Bun.write(join(workDir, "samples.json"), JSON.stringify(samples));

  // --- Did it happen? ---
  const both = samples.filter((s) => s.decks[0].playing && s.decks[1].playing);
  const last = samples.at(-1)!;
  const check = (what: string, ok: boolean) => {
    console.log(`${ok ? "ok  " : "FAIL"} ${what}`);
    if (!ok) process.exitCode = 1;
  };
  check("SYNC was locked, then let go", sync_enabled === 1 && last.decks[1].sync_enabled === 0);
  check("both decks played together", both.length > 40);
  check("at the same tempo", both.every((s) => Math.abs(s.decks[0].bpm - s.decks[1].bpm) < 0.1));
  check("the crossfader went all the way", last.crossfader > 0.99);
  check("deck 1 stopped, deck 2 plays", !last.decks[0].playing && last.decks[1].playing);
  check("deck 2 is back at its own tempo", Math.abs(last.decks[1].bpm - last.decks[1].file_bpm) < 0.5);

  const encoded = await run([
    "ffmpeg", "-y", "-loglevel", "error", "-i", raw, "-c:v", "libx264", "-preset", "medium", "-crf", "21",
    "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", out,
  ]);
  console.log(encoded, extname(out) === ".mp4" ? out : `${out} (not an mp4?)`);
} finally {
  clearInterval(sampler);
  await rig.stop();
}
