# Where this could go

Two different instruments, both starting from Mixxx, a Raspberry Pi and a controller that fits in a
backpack. Facts about Mixxx are from its source in December 2026. Anything marked *(estimate)* has not
been measured.

## 1. The DJ booth in a backpack

**The goal:** a hyper-portable setup that a working DJ, at home on Pioneer decks and Rekordbox, can walk
up to and use, with as much of their knowledge and library as possible carrying over.

What already carries over:

| They have | Mixxx today |
|---|---|
| A USB stick exported from Rekordbox | Reads its tracks and playlists directly, from the stick only and not from the Rekordbox collection on a laptop |
| A Pioneer controller | Ships mappings for the DDJ-200, 400, FLX4, SB to SB3 and SX, and several CDJs |
| Serato or Traktor libraries | Reads those too |
| Stem files | Plays NI stems since 2.6 |

What probably does not, and needs trying with a real DJ:

- **Fewer controls.** The Starlight has 4 pads per deck where they expect 8, one knob for both bass and
  filter where they expect three EQ bands and a filter, no browse knob and no load buttons. Library control
  is the biggest hole: SHIFT + jog wheel, or a phone, could fill it.
- **Different names and behaviour.** Sync lock and leader, quantize, cue modes (Mixxx has a Pioneer cue
  mode in its preferences), and what the pads do. A one-page "you know X, here it is Y" sheet and a preset
  with Pioneer-like defaults may be worth more than code.
- **Trust.** It has to boot straight into Mixxx, survive a pulled plug, and never glitch. Buffer size
  against dropouts on the actual Pi has to be measured before anyone plays out with it.

First steps: put the emulator in front of a DJ and watch where they reach in vain. Then load their
Rekordbox stick, and compare cues, loops and beat grids with what their own gear shows.

## 2. Playing the live mix

**The goal:** take a stereo mix that is happening now, from a live band or a streaming playlist, and
play it like a deck: beat repeat, filter sweeps, stem tricks. Perhaps held back by a few seconds, so that
analysis can look ahead.

### What Mixxx can do now, and where it stops

A deck can pass a live input through instead of a file ("passthrough"). It then still goes through the EQ,
the filter, the effects and the crossfader, so **filter sweeps and most effects on a live band work
today**, and the Glitch effect is a crude repeat. But passthrough goes around the part of the deck that
plays back, and [there is no beat detection on live sound](https://github.com/JohnnyMarnell/mixxx/blob/main/docs/fork/analysis-and-beats.md).
So no loops, no scratching, no sync, and nothing lands on the beat unless it is tapped in.

### The missing piece: a deck with a few seconds of memory

```
live input --> ring buffer (say 60 s) --> play position, D seconds behind --> EQ, FX --> out
                     |                              ^
                     +--> beat tracker, stems ------+  results are ready before the sound is played
```

The delay D is the central choice, because it buys certainty and costs immediacy:

| Delay | Allows | Fits |
|---|---|---|
| None, only the buffers (10-30 ms) | Effects. Repeats of what has *already* been played, which is all a beat repeat needs. Beats predicted from the past | A band in the same room, whose own sound is heard as well |
| About 25-50 ms | The above, plus low-latency stem separation, at lower quality | A band heard only through the speakers. Musicians cannot monitor through it |
| 2-4 s, one or two bars | Beats that are known instead of predicted, downbeats, drops seen coming | A playlist, a radio stream, a remote audience |
| 8 s and more | Better stem separation, phrases, key | A playlist only |

- **For a playlist, delay costs nothing**: nobody knows when the original played. Start there. It is also
  the easiest to test, because the true answers can be computed from the file afterwards.
- **For a band in the room, delay is out of the question** for the main sound. Even 30 ms next to the
  drum kit is an audible echo. What works is to leave the dry sound alone and send only the *effects*, or
  to take over completely for a moment: a repeat, a sweep, a drop to the vocals, then back to live.
- **Coming back** needs a plan. After holding a two-bar loop, the deck is two bars behind. It can jump
  back to live on a downbeat, or catch up by playing a little faster.

### Is it feasible?

| Part | Judgement |
|---|---|
| Ring buffer, repeat, scratch, filter | Easy. Common in loopers and samplers |
| Live tempo and beats | Feasible. Steady music locks within a few bars *(estimate)*. Live drummers drift, so the tempo must be followed. Tap tempo as a fallback |
| Live downbeats | Hard. Let a person tap the "one" |
| Live stems | Feasible with compromises. [HS-TasNet](https://arxiv.org/abs/2402.17701) (2024) reports 23 ms of latency at 4.65 dB SDR on MusDB, 5.55 with more training data. [RT-STT](https://arxiv.org/abs/2511.13146), a 2025 preprint, reports 5.17 dB with a smaller model. That is audibly rougher than offline separation, but good enough to try for "drop the drums for a bar" |
| Live stems on a Raspberry Pi | Unknown. The papers' timings are not from a Pi, so this has to be measured. A laptop or a small GPU nearby is the fallback |

### Open questions

1. What is the shortest delay at which a beat repeat reliably lands on the grid, with a playlist and with a
   live drummer? Measure it as the error in milliseconds against an offline analysis of the same recording.
2. How far off can it be before people notice? About 10-20 ms is a fair starting guess *(estimate)*.
3. Build it into Mixxx as a new kind of source, so that loops, scratching and sync come for free? Or as a
   separate small engine (this controller's emulator plus a ring buffer), which is quicker to try? The
   separate one first, to learn what D has to be.
4. Do low-latency stems run on a Pi 5 at all?
5. A playlist from a streaming service: capturing the computer's own output is technically simple, but what
   the service allows, and what a venue's licence covers, needs checking before any public use.

### A first experiment

Take a recorded song and feed it in as if it were live. Keep the last 30 seconds in memory, play it 4
seconds late, and run beat tracking on what has arrived. Map one pad to "repeat the last beat" and one to
"repeat the last bar", with the filter on a knob. Then lower the 4 seconds until it stops feeling right.
That answers the first two questions, with the emulator as the instrument.
