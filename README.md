# DJControl Starlight emulator

A software stand-in for the [Hercules DJControl Starlight](https://www.hercules.com/en-us/product/djcontrolstarlight/),
a small two-deck DJ controller. It shows up as a MIDI device called **DJControl Starlight**, so
[Mixxx](https://mixxx.org) and other DJ software use their existing mapping for it, and it puts the
controller's panel in a browser, where you play it with the mouse, touch or keyboard. What the
software lights up on the controller lights up on the panel.

![The panel](docs/gui.png)

Here it is with Mixxx, both on one screen. Watch
[the mix this is from](https://johnnymarnell--j5-media-web.us-east.modal.run/v/djcontrol-starlight-emulator/2026-12-29/first-mix-v01-3cb7b4dee00d/),
which goes from a 116 to a 122 BPM song on the emulator alone.

![Mixxx above, the emulator below](docs/with-mixxx.png)

## Run it

You need [Bun](https://bun.sh). It is tested on arm64 Linux, and should run on a 64-bit
Raspberry Pi and on macOS, which its MIDI library supports, but neither has been tried yet.

```sh
bun install
bun start            # GUI on http://127.0.0.1:7340, see also --help
```

Then, in this order, because Mixxx looks for controllers when it launches:

1. Start the emulator.
2. Start Mixxx.
3. Under Preferences > Controllers > DJControl Starlight, tick **Enabled** and pick the
   **Hercules DJControl Starlight** mapping. Mixxx remembers this.

On Linux your user needs access to `/dev/snd/seq`: join the `audio` group, and run
`sudo modprobe snd-seq` if the file is missing. Windows has no virtual MIDI ports.

`--host 0.0.0.0` lets a phone or tablet on your network play it. There is no password.

## Play it

Knobs and faders are dragged or scrolled, and centred by a double-click. The top of a jog wheel is
touch-sensitive and scratches, its outer ring nudges. Hold SHIFT, or right-click it to latch it.
**Show keys** prints each control's key on the panel:

![The keyboard shortcuts](docs/gui-keys.png)

## How it works

```
browser  --gestures-->  server: Starlight (src/device.ts)  --MIDI-->  Mixxx
         <--lights----                                     <--MIDI--
```

`src/device.ts` is the controller: gestures in, MIDI out, host messages in, lights out. It knows
nothing of browsers or MIDI ports, so everything the hardware does by itself (the SHIFT layer, pad
banks, blinking modes, the BASS/FILTER switch) is in one tested place.

| Read | For |
|---|---|
| [docs/midi.md](docs/midi.md) | Every message in both directions, where it is known from and **what is still a guess** |
| [docs/layout.md](docs/layout.md) | The panel, control by control |
| [docs/reference](docs/reference/README.md) | Hercules' manuals and photos |
| [docs/video-text.md](docs/video-text.md) | Playlist, captions and light behaviour from a video of the unit with Mixxx on a Raspberry Pi |

## Mixing by script

`scripts/demo` recorded that video, and shows how to test against the real Mixxx without a screen, a
sound card or a controller: a virtual display, a dummy JACK server, and a real mouse pointer on the panel.
It needs the [Mixxx fork](https://github.com/JohnnyMarnell/mixxx/tree/main/docs/fork) with its remote
control, which it uses to load the songs and to check that the mix really happened.

```sh
sg audio -c 'bun scripts/demo/record.ts ~/src/mixxx song1.m4a song2.m4a out.mp4'
```

## Tests

```sh
bun run test         # the device, its layout, and that Mixxx's mapping is covered
bun run test:e2e     # every control in a real browser, by mouse and by key
bun run test:midi    # the real MIDI port, needs ALSA or CoreMIDI
```

`bunx playwright install chromium` fetches the browser if you have none. CI runs the first two on
each push. The macOS job only runs when started by hand (`gh workflow run test -f macos=true`).

## Next steps

- [ ] **Stems.** Mixxx 2.6 plays NI stem files (`.stem.mp4`), with a volume and a mute per stem. Record a
      transition that uses them, say the drums of one song under the vocals of the other. The Starlight
      mapping has no stem controls yet, so this needs a pad bank for them, and stem files to play.
- [x] **How does Mixxx find the BPM, and does it announce beats?** Answered in
      [analysis-and-beats.md](https://github.com/JohnnyMarnell/mixxx/blob/main/docs/fork/analysis-and-beats.md).
      In short: it analyses files, in a batch or on load, and never live sound. BPM and beats are then
      controls inside Mixxx, which scripts can subscribe to, but nothing is sent to other programs.
- [ ] **BPM and beat events, as a proof of concept.** Add `GET /events` to the fork's remote control, which
      pushes `bpm` and `beat_active` changes, and flash something on the beat. Send the expected time
      of the beat along, because Mixxx raises `beat_active` before the sound is heard.
- [ ] **Compare with a real Starlight**, starting with the guesses listed in [docs/midi.md](docs/midi.md).

- [ ] **The bigger picture**, in [docs/vision.md](docs/vision.md): a backpack setup that a DJ used to Pioneer
      and Rekordbox can walk up to, and an instrument for playing a *live* stereo mix, with loops, filters and
      stems a few seconds behind the band or the playlist.

This is an unofficial project, not connected to Hercules.
