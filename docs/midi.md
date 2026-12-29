# The Starlight's MIDI

Hercules publishes no MIDI table for this model. This one was put together from software that talks
to the real unit, and none of it has been checked against hardware yet. Statuses are in hex.

## Sources

| Short name | What it is |
|---|---|
| Mixxx | [`Hercules DJControl Starlight.midi.xml`](https://github.com/mixxxdj/mixxx/blob/main/res/controllers/Hercules%20DJControl%20Starlight.midi.xml) and its script, written by Hercules support and Kerrick Staley |
| DJUCED, DEX3, Traktor, djay | Hercules' own mapping packs from the [support page](https://support.hercules.com/en/product/djcontrolstarlight-en/) |
| mdevtk | [Oscar Acena's Python driver](https://github.com/oscaracena/mdevtk/blob/main/mdevtk/devices/djcontrol_starlight.py) |
| VirtualDJ | [Its hardware manual](https://virtualdj.com/manuals/hardware/hercules/starlight/controls.html) |
| Video | [What the lights do in a filmed set](video-text.md) |

## From the controller

Buttons send velocity `7F` when pressed and `00` when released.

| Control | Deck 1 | Deck 2 | With SHIFT |
|---|---|---|---|
| SHIFT | `90 03` | | |
| BASS/FILTER | `90 01` | | |
| VINYL | `91 03` and `92 03` | | `94 03` and `95 03` (guess) |
| SYNC, CUE, PLAY | `91 05`, `06`, `07` | `92 …` | `94 …`, `95 …` |
| Headphones | `91 0C` | `92 0C` | `94 0C`, `95 0C` |
| HOT CUE, LOOP | `91 0F`, `10` | `92 …` | FX `11`, SAMPLER `12`, same channel |
| Jog wheel touched | `91 08` | `92 08` | `94 08`, `95 08` |
| Pads 1-4 | `96 00`-`03` | `97 …` | note + `08` |
| … in LOOP, FX, SAMPLER | note + `10`, `20`, `30` | | note + `08` more |

Knobs and faders are 14-bit: the number below carries the upper 7 bits, number + `20` the lower 7.

| Control | Deck 1 | Deck 2 | With SHIFT |
|---|---|---|---|
| Crossfader, master, headphones | `B0 00`, `03`, `04` | | same |
| Volume | `B1 00` | `B2 00` | `B4`, `B5` (guess) |
| BASS/FILTER knob as filter | `B1 01` | `B2 01` | `B4 01`, `B5 01` |
| BASS/FILTER knob as bass | `B1 02` | `B2 02` | `B4 02`, `B5 02` |
| Tempo, `7F 7F` at the top (−, slower) | `B1 08` | `B2 08` | `B4`, `B5` (guess) |
| Jog, rim turned | `B1 09` | `B2 09` | `B4 09`, `B5 09` |
| Jog, turned while touched | `B1 0A` | `B2 0A` | `B4 0A`, `B5 0A` |

The jog wheels send `01` per detent clockwise and `7F` per detent back, about 248 to a turn.

It answers the standard identity request with `F0 7E 7F 06 02 00 01 4E 02 00 1B 00 01 00 00 00 F7`.

## To the controller

| Message | Effect |
|---|---|
| Any button's or pad's note | Its light: velocity 0 is off, anything else on |
| `91 0F`-`12`, `92 0F`-`12` | Switches the pad bank |
| `91 23`, `92 23` | Colour of the left / right base lights, in the velocity: `rrgggbb` |
| `90 24` | `7F`: the base fades through colours by itself, as from the factory. `00`: the host is in charge |
| `B0 7F 7F` | Asks for the position of every knob and fader |

The device lights HOT CUE and LOOP itself: steady for the printed mode, blinking for the one behind
SHIFT (1.02 s per blink, both decks in step, measured in the video).

## What is inferred

- **VINYL sends two messages.** Mixxx and DEX3 listen for `91 03`, Traktor and mdevtk for `92 03`,
  DJUCED and djay for both, one per deck. One button sending both is the only reading that fits all six.
- **The tempo fader's direction.** DJUCED marks it as inverted, and Mixxx's mapping only follows the
  printed − and + if the top sends the maximum. No source says so outright.
- **BASS/FILTER is lit for filter.** From VirtualDJ's "enable filter mode". The mode after power-up
  is a guess: the emulator starts in bass.
- **SHIFT + light.** While SHIFT is held, the emulator shows a button's SHIFT-layer light if the host
  has set one, and its normal light otherwise. That there are two is certain: DJUCED writes CUE, PLAY
  and VINYL to both. What an unset one looks like is not. The headphone buttons always show their normal light:
  in the video they change with SHIFT because Mixxx redraws them.
- **A release repeats the press** if SHIFT went up in between.
- **Start-up positions**: volumes up, everything else centred.

## Things that look wrong upstream

In Mixxx's mapping, not yet confirmed on hardware:

- `sync_leader` lights go to `93 05` and `94 05`, one channel below the SHIFT layer that the same
  file reads from (`94 05`, `95 05`). With SHIFT held, deck 2's leader light would show on deck 1,
  and deck 1's nowhere.
- The base lights are sent `level * 127` as if it were brightness. It is a colour, so they cycle
  through colours as the music gets louder.
- The Mixxx manual says the loop pads are 1/2, 1, 2 and 4 beats. The mapping does 1, 2, 4 and 8.
