# DJControl Starlight emulator

A software stand-in for the [Hercules DJControl Starlight](https://www.hercules.com/en-us/product/djcontrolstarlight/),
a small two-deck DJ controller. It shows up as a MIDI device called **DJControl Starlight**, so
[Mixxx](https://mixxx.org) and other DJ software use their existing mapping for it, and it puts the
controller's panel in a browser, where you play it with the mouse, touch or keyboard. What the
software lights up on the controller lights up on the panel.

![The panel](docs/gui.png)

## Run it

You need [Bun](https://bun.sh). It runs on macOS and on Linux, including a 64-bit Raspberry Pi.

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
| [docs/video-text.md](docs/video-text.md) | Captions and light behaviour from a video of the unit with Mixxx on a Raspberry Pi |

## Tests

```sh
bun run test         # the device, its layout, and that Mixxx's mapping is covered
bun run test:e2e     # every control in a real browser, by mouse and by key
bun run test:midi    # the real MIDI port, needs ALSA or CoreMIDI
```

`bunx playwright install chromium` fetches the browser if you have none. CI runs the first two on
each push. The macOS job only runs when started by hand (`gh workflow run test -f macos=true`).

This is an unofficial project, not connected to Hercules.
