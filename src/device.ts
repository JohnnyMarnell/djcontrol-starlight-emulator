import {
  BUTTONS, CC, CENTER, DECKS, IDENTITY_REPLY, IDENTITY_REQUEST, KNOBS, LSB_OFFSET, MAX_VALUE, NOTE,
  PAD_CHANNEL_OFFSET, PAD_MODES, PAD_SHIFT_OFFSET, SHIFT_CHANNEL_OFFSET, decodeBaseColor,
  type ButtonId, type Deck, type KnobId, type LedId, type PadMode, type Rgb,
} from "./protocol.ts";

export type MidiMessage = readonly number[];

export interface Led {
  on: boolean;
  /** Blinking is done by the device itself, the host only sees on/off. */
  blink?: boolean;
  /** Only the base lights have a colour of their own. */
  rgb?: Rgb;
  /** Base lights only: the factory colour fade is running. */
  auto?: boolean;
}

export interface Snapshot {
  pressed: ButtonId[];
  knobs: Record<KnobId, number>;
  touched: Record<Deck, boolean>;
  /** Total detents turned, so a view can draw the wheel's angle. */
  jog: Record<Deck, number>;
  padMode: Record<Deck, PadMode>;
  /** What the BASS/FILTER knobs currently do. */
  knobMode: "bass" | "filter";
  leds: Record<LedId, Led>;
}

/**
 * The controller, without a transport or a user interface: hands go in as
 * press/release/setKnob/touch/turn, MIDI comes out of `send`, and what the host
 * sends back goes into `receive`, which decides what is lit.
 */
export class Starlight {
  private readonly held = new Map<ButtonId, MidiMessage[]>();
  private readonly knobs = Object.fromEntries(
    KNOBS.map((id) => [id, CENTER]),
  ) as Record<KnobId, number>;
  private readonly touchedChannel: Record<Deck, number | null> = { 1: null, 2: null };
  private readonly jog: Record<Deck, number> = { 1: 0, 2: 0 };
  private readonly padMode: Record<Deck, PadMode> = { 1: "hotcue", 2: "hotcue" };
  private knobMode: "bass" | "filter" = "bass";
  /** Last velocity the host sent, by channel << 7 | note. */
  private readonly hostLeds = new Map<number, number>();
  private baseAuto = true;

  constructor(
    private readonly send: (message: MidiMessage) => void,
    private readonly changed: () => void = () => {},
  ) {
    for (const deck of DECKS) this.knobs[`volume${deck}`] = MAX_VALUE;
  }

  // --- hands -------------------------------------------------------------

  press(id: ButtonId): void {
    if (this.held.has(id)) return;
    if (!BUTTONS.includes(id)) throw new RangeError(`unknown button ${id}`);
    // SHIFT may be let go first, so the release must repeat what was pressed.
    const notes = this.notesFor(id);
    this.held.set(id, notes);
    for (const [status, note] of notes) this.send([status!, note!, 0x7f]);
    this.changed();
  }

  release(id: ButtonId): void {
    const notes = this.held.get(id);
    if (!notes) return;
    this.held.delete(id);
    for (const [status, note] of notes) this.send([status!, note!, 0x00]);
    this.changed();
  }

  /** Moves a knob or fader to an absolute 14-bit position. */
  setKnob(id: KnobId, position: number): void {
    if (!KNOBS.includes(id)) throw new RangeError(`unknown knob ${id}`);
    if (!Number.isFinite(position)) throw new RangeError(`bad position for ${id}`);
    const value = Math.min(MAX_VALUE, Math.max(0, Math.round(position)));
    if (value === this.knobs[id]) return;
    this.knobs[id] = value;
    this.sendKnob(id);
    this.changed();
  }

  /** A hand on, or off, the touch-sensitive top of the wheel. */
  touch(deck: Deck, on: boolean): void {
    const channel = this.touchedChannel[deck];
    if (on === (channel !== null)) return;
    if (on) {
      this.touchedChannel[deck] = this.deckChannel(deck);
      this.send([0x90 | this.deckChannel(deck), NOTE.jogTouch, 0x7f]);
    } else {
      this.touchedChannel[deck] = null;
      this.send([0x90 | channel!, NOTE.jogTouch, 0x00]);
    }
    this.changed();
  }

  /** Turns the wheel, clockwise (FWD) positive. One message per detent. */
  turn(deck: Deck, ticks: number): void {
    if (!Number.isInteger(ticks) || Math.abs(ticks) > 2000) throw new RangeError("bad ticks");
    if (ticks === 0) return;
    const cc = this.touchedChannel[deck] === null ? CC.jogRim : CC.jogTouched;
    const message = [0xb0 | this.deckChannel(deck), cc, ticks > 0 ? 0x01 : 0x7f];
    for (let i = Math.abs(ticks); i > 0; i--) this.send(message);
    this.jog[deck] += ticks;
    this.changed();
  }

  // --- host --------------------------------------------------------------

  receive(message: MidiMessage): void {
    const [status = 0, data1 = 0, data2 = 0] = message;
    if (status === 0xf0) {
      // Byte 2 is the device ID, 7F addresses every device
      const asked =
        message.length === IDENTITY_REQUEST.length &&
        IDENTITY_REQUEST.every((byte, i) => i === 2 || byte === message[i]);
      if (asked) this.send(IDENTITY_REPLY);
      return;
    }
    const channel = status & 0x0f;
    switch (status & 0xf0) {
      case 0xb0:
        if (channel === 0 && data1 === CC.dumpRequest && data2 > 0) {
          for (const id of KNOBS) this.sendKnob(id);
        }
        return;
      case 0x80:
        this.setHostLed(channel, data1, 0);
        break;
      case 0x90:
        this.setHostLed(channel, data1, data2);
        break;
      default:
        return;
    }
    this.changed();
  }

  // --- eyes --------------------------------------------------------------

  snapshot(): Snapshot {
    const leds = {
      vinyl: { on: this.lit(1, NOTE.vinyl) || this.lit(2, NOTE.vinyl) },
      bassFilter: { on: this.knobMode === "filter" },
    } as Record<LedId, Led>;
    for (const deck of DECKS) {
      const mode = PAD_MODES.indexOf(this.padMode[deck]);
      leds[`sync${deck}`] = { on: this.layered(deck, NOTE.sync) };
      leds[`cue${deck}`] = { on: this.layered(deck, NOTE.cue) };
      leds[`play${deck}`] = { on: this.layered(deck, NOTE.play) };
      // Mixxx redraws this one itself while SHIFT is held, on the plain note.
      leds[`phones${deck}`] = { on: this.lit(deck, NOTE.phones) };
      // Modes behind SHIFT blink the button they share.
      leds[`modeHotcue${deck}`] = { on: mode === 0 || mode === 2, blink: mode === 2 };
      leds[`modeLoop${deck}`] = { on: mode === 1 || mode === 3, blink: mode === 3 };
      for (const pad of [1, 2, 3, 4] as const) {
        leds[`pad${deck}.${pad}`] = { on: this.padLit(deck, mode * 0x10 + pad - 1) };
      }
      const color = this.hostLeds.get(ledKey(deck, NOTE.base)) ?? 0;
      leds[`base${deck}`] = this.baseAuto
        ? { on: true, auto: true }
        : { on: color > 0, rgb: decodeBaseColor(color) };
    }
    return {
      pressed: [...this.held.keys()],
      knobs: { ...this.knobs },
      touched: { 1: this.touchedChannel[1] !== null, 2: this.touchedChannel[2] !== null },
      jog: { ...this.jog },
      padMode: { ...this.padMode },
      knobMode: this.knobMode,
      leds,
    };
  }

  // --- firmware ----------------------------------------------------------

  private get shifted(): boolean {
    return this.held.has("shift");
  }

  private deckChannel(deck: Deck): number {
    return this.shifted ? deck + SHIFT_CHANNEL_OFFSET : deck;
  }

  /** The [status, note] pairs a button sends, after applying its local effect. */
  private notesFor(id: ButtonId): MidiMessage[] {
    if (id === "shift") return [[0x90, NOTE.shift]];
    if (id === "bassFilter") {
      this.knobMode = this.knobMode === "bass" ? "filter" : "bass";
      return [[0x90, NOTE.bassFilter]];
    }
    if (id === "vinyl") {
      return DECKS.map((deck) => [0x90 | this.deckChannel(deck), NOTE.vinyl]);
    }
    const pad = /^pad([12])\.([1-4])$/.exec(id);
    if (pad) {
      const deck = Number(pad[1]) as Deck;
      const note = PAD_MODES.indexOf(this.padMode[deck]) * 0x10 + Number(pad[2]) - 1;
      return [[
        0x90 | (deck + PAD_CHANNEL_OFFSET),
        note + (this.shifted ? PAD_SHIFT_OFFSET : 0),
      ]];
    }
    const deck = Number(id.slice(-1)) as Deck;
    const name = id.slice(0, -1) as "sync" | "cue" | "play" | "phones" | "modeHotcue" | "modeLoop";
    if (name === "modeHotcue" || name === "modeLoop") {
      const index = (name === "modeLoop" ? 1 : 0) + (this.shifted ? 2 : 0);
      this.padMode[deck] = PAD_MODES[index]!;
      // SHIFT already picked another note, the channel stays the deck's own.
      return [[0x90 | deck, NOTE.mode + index]];
    }
    return [[0x90 | this.deckChannel(deck), NOTE[name]]];
  }

  private sendKnob(id: KnobId): void {
    const value = this.knobs[id];
    let status = 0xb0;
    let cc: number;
    if (id === "crossfader" || id === "master" || id === "headphones") {
      cc = CC[id];
    } else {
      status |= this.deckChannel(Number(id.slice(-1)) as Deck);
      const name = id.slice(0, -1) as "volume" | "bassFilter" | "tempo";
      cc = name === "bassFilter" ? CC[this.knobMode] : CC[name];
    }
    this.send([status, cc, value >> 7]);
    this.send([status, cc + LSB_OFFSET, value & 0x7f]);
  }

  private setHostLed(channel: number, note: number, velocity: number): void {
    if (channel === 0 && note === NOTE.baseAuto) {
      this.baseAuto = velocity > 0;
      return;
    }
    const mode = note - NOTE.mode;
    if ((channel === 1 || channel === 2) && mode >= 0 && mode < PAD_MODES.length) {
      // The host may switch pad banks by sending the mode button's own note.
      if (velocity > 0) this.padMode[channel] = PAD_MODES[mode]!;
      return;
    }
    this.hostLeds.set(ledKey(channel, note), velocity);
  }

  private lit(channel: number, note: number): boolean {
    return (this.hostLeds.get(ledKey(channel, note)) ?? 0) > 0;
  }

  /** While SHIFT is held, a LED shows its shifted state if the host ever set one. */
  private layered(deck: Deck, note: number): boolean {
    const channel = deck + SHIFT_CHANNEL_OFFSET;
    const useShift = this.shifted && this.hostLeds.has(ledKey(channel, note));
    return this.lit(useShift ? channel : deck, note);
  }

  private padLit(deck: Deck, note: number): boolean {
    const channel = deck + PAD_CHANNEL_OFFSET;
    const useShift = this.shifted && this.hostLeds.has(ledKey(channel, note + PAD_SHIFT_OFFSET));
    return this.lit(channel, useShift ? note + PAD_SHIFT_OFFSET : note);
  }
}

function ledKey(channel: number, note: number): number {
  return (channel << 7) | note;
}
