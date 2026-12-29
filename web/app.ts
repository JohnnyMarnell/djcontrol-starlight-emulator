import type { Snapshot } from "../src/device.ts";
import {
  BLINK_PERIOD_MS, CENTER, DECKS, JOG_TICKS_PER_TURN, MAX_VALUE,
  type ButtonId, type Deck, type KnobId, type LedId,
} from "../src/protocol.ts";
import type { Gesture, LogEntry, Update } from "../src/wire.ts";
import {
  BUTTON_SPECS, JOG, KEYS, KNOB_SPECS, keyName, type ButtonSpec, type KeyAction, type KnobSpec,
} from "./layout.ts";

const panel = document.querySelector<SVGSVGElement>("#panel")!;
const statusLine = document.querySelector<HTMLElement>("#status")!;
const logList = document.querySelector<HTMLOListElement>("#log")!;

// --- connection ----------------------------------------------------------

let socket: WebSocket | null = null;
let state: Snapshot | null = null;

function send(gesture: Gesture): void {
  if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(gesture));
}

function connect(): void {
  const url = new URL("/ws", location.href);
  url.protocol = url.protocol.replace("http", "ws");
  socket = new WebSocket(url);
  socket.onmessage = (event) => {
    const update = JSON.parse(String(event.data)) as Update;
    if (update.type === "midi") {
      appendLog(update.entries);
      return;
    }
    if (update.type === "hello") {
      statusLine.textContent = update.midi ? `MIDI port: ${update.midi}` : "No MIDI port";
      document.body.dataset.connected = "true";
    }
    state = update.state;
    render(state);
  };
  socket.onclose = () => {
    statusLine.textContent = "Emulator is not running. Reconnecting…";
    delete document.body.dataset.connected;
    letGo(false);
    setTimeout(connect, 1000);
  };
}

// --- drawing -------------------------------------------------------------

type Attributes = Record<string, string | number>;

function draw<K extends keyof SVGElementTagNameMap>(
  parent: Element, tag: K, attributes: Attributes = {}, text?: string,
): SVGElementTagNameMap[K] {
  const element = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, String(value));
  if (text !== undefined) element.textContent = text;
  parent.append(element);
  return element;
}

const buttons = new Map<ButtonId, SVGGElement>();
const knobs = new Map<KnobId, { group: SVGGElement; moving: SVGGElement; spec: KnobSpec }>();
const wheels = {} as Record<Deck, { group: SVGGElement; disc: SVGGElement }>;
const bases = {} as Record<Deck, SVGElement>;

function keysFor(match: (action: KeyAction) => boolean): string {
  const names = Object.entries(KEYS).filter(([, action]) => match(action)).map(([code]) => keyName(code));
  return [...new Set(names)].join(" ");
}

function drawPanel(): void {
  const defs = draw(panel, "defs");
  const glow = draw(defs, "filter", { id: "glow", x: "-40%", y: "-60%", width: "180%", height: "220%" });
  draw(glow, "feGaussianBlur", { stdDeviation: 26 });

  // The base lights shine out from under the unit, onto the table.
  for (const deck of DECKS) {
    bases[deck] = draw(panel, "rect", {
      class: "base", "data-base": deck, x: deck === 1 ? 92 : 910, y: 206, width: 800, height: 494,
      rx: 60, filter: "url(#glow)",
    });
  }
  draw(panel, "path", {
    class: "body",
    d: "M130 200H1672A48 48 0 0 1 1720 248V650A48 48 0 0 1 1672 698H1320Q1290 698 1250 685H556Q516 698 486 698H130A48 48 0 0 1 82 650V248A48 48 0 0 1 130 200Z",
  });

  const print = (x: number, y: number, text: string, kind = "print") =>
    draw(panel, "text", { class: kind, x, y }, text);
  print(792, 224, "DJCONTROL", "print brand");
  print(792, 239, "STARLIGHT", "print brand");
  print(902, 221, "BASS / FILTER");
  draw(panel, "path", { class: "trace", d: "M903 270V453M872 453H935" });
  for (const deck of DECKS) {
    const { x } = JOG[deck];
    print(deck === 1 ? 472 : 1332, 268, String(deck), "print deck");
    print(x - 76, 556, "↖ FWD +");
    print(x + 84, 556, "REV − ↗");
    const pads = deck === 1 ? 526 : 1068;
    print(pads + 14, 420, "– FX", "print start");
    print(pads + 118, 420, "– SAMPLER", "print start");
  }

  for (const spec of BUTTON_SPECS) drawButton(spec);
  for (const spec of KNOB_SPECS) drawKnob(spec);
  for (const deck of DECKS) drawWheel(deck);
}

function drawButton(spec: ButtonSpec): void {
  const { x, y, w, h } = spec;
  const group = draw(panel, "g", {
    class: `button ${spec.look}`, "data-id": spec.id, role: "button", tabindex: 0,
    "aria-label": accessibleName(spec),
  });
  buttons.set(spec.id, group);
  if (spec.look === "dot") {
    draw(group, "circle", { class: "face", cx: x + w / 2, cy: y + h / 2, r: w / 2 });
  } else {
    const r = spec.look === "pad" ? 5 : 6;
    const [left, right] = [spec.round === "left" ? h / 2 : r, spec.round === "right" ? h / 2 : r];
    draw(group, "path", {
      class: "face",
      d: `M${x + left} ${y}H${x + w - right}A${right} ${right} 0 0 1 ${x + w} ${y + right}` +
        `V${y + h - right}A${right} ${right} 0 0 1 ${x + w - right} ${y + h}` +
        `H${x + left}A${left} ${left} 0 0 1 ${x} ${y + h - left}V${y + left}A${left} ${left} 0 0 1 ${x + left} ${y}Z`,
    });
    const isPad = spec.look === "pad";
    draw(group, "text", {
      class: "label", x: isPad ? x + 14 : x + w / 2, y: isPad ? y + 21 : y + h / 2,
      "font-size": isPad ? 24 : spec.look === "white" ? 18 : spec.look === "blue" || spec.look === "shift" ? 18 : 21,
    }, spec.label);
  }
  if (spec.sub) {
    draw(panel, "rect", { class: "tag", x: x + 1, y: y + h + 5, width: w - 2, height: 13 });
    draw(panel, "text", { class: "tag-text", x: x + w / 2, y: y + h + 12 }, spec.sub);
  }
  const hint = keysFor((action) => "button" in action && action.button === spec.id);
  drawHint(x + w - 4, y + h - 4, hint);

  let latched = false;
  group.addEventListener("pointerdown", (event) => {
    if (event.button !== 0) return;
    event.preventDefault();
    group.setPointerCapture(event.pointerId);
    latched = false;
    hold(spec.id, "pointer");
  });
  for (const name of ["pointerup", "pointercancel"] as const) {
    group.addEventListener(name, () => {
      if (!latched) unhold(spec.id, "pointer");
    });
  }
  group.addEventListener("contextmenu", (event) => {
    event.preventDefault();
    latched = !latched;
    (latched ? hold : unhold)(spec.id, "pointer");
  });
  group.addEventListener("keydown", (event) => {
    if (event.code !== "Space" && event.code !== "Enter") return;
    event.preventDefault();
    hold(spec.id, "focus");
  });
  group.addEventListener("keyup", (event) => {
    if (event.code === "Space" || event.code === "Enter") unhold(spec.id, "focus");
  });
  group.addEventListener("blur", () => unhold(spec.id, "focus"));
}

function accessibleName(spec: ButtonSpec): string {
  const match = /^(sync|cue|play|phones|modeHotcue|modeLoop|pad)([12])/.exec(spec.id);
  if (!match) return spec.label;
  const names: Record<string, string> = {
    sync: "Sync", cue: "Cue", play: "Play", phones: "Headphones", modeHotcue: "Hot cue mode",
    modeLoop: "Loop mode", pad: `Pad ${spec.label}`,
  };
  return `Deck ${match[2]} ${names[match[1]!]}`;
}

function drawKnob(spec: KnobSpec): void {
  const { x, y, r } = spec;
  const deck = /[12]$/.exec(spec.id)?.[0];
  const group = draw(panel, "g", {
    class: `knob ${spec.kind}`, "data-id": spec.id, role: "slider", tabindex: 0,
    "aria-label": deck ? `Deck ${deck} ${spec.label.toLowerCase()}` : spec.label.toLowerCase(),
    "aria-valuemin": 0, "aria-valuemax": MAX_VALUE,
    "aria-orientation": spec.kind === "horizontal" ? "horizontal" : "vertical",
  });
  let moving: SVGGElement;
  if (spec.kind === "knob") {
    let ticks = "";
    for (let i = 0; i <= 10; i++) {
      const angle = ((-140 + i * 28) * Math.PI) / 180;
      const [sin, cos] = [Math.sin(angle), Math.cos(angle)];
      ticks += `M${x + 46 * sin} ${y - 46 * cos}L${x + 53 * sin} ${y - 53 * cos}`;
    }
    draw(group, "path", { class: "ticks", d: ticks });
    draw(group, "circle", { class: "hit", cx: x, cy: y, r: 54 });
    moving = draw(group, "g");
    draw(moving, "circle", { class: "cap", cx: x, cy: y, r });
    draw(moving, "circle", { class: "cap-top", cx: x, cy: y, r: r * 0.68 });
    draw(moving, "rect", { class: "mark", x: x - 4, y: y - r, width: 8, height: 19, rx: 3 });
    draw(group, "text", { class: "print", x, y: y + 57 }, spec.label);
  } else {
    const vertical = spec.kind === "vertical";
    let ticks = "";
    for (let i = -5; i <= 5; i++) {
      const at = i * (r / 5);
      for (const side of [-1, 1]) {
        ticks += vertical
          ? `M${x + side * 14} ${y + at}h${side * 32}`
          : `M${x + at} ${y + side * 14}v${side * 30}`;
      }
    }
    draw(group, "path", { class: "ticks", d: ticks });
    const slot = vertical
      ? { x: x - 6, y: y - r - 32, width: 12, height: 2 * r + 64 }
      : { x: x - r - 22, y: y - 6, width: 2 * r + 44, height: 12 };
    draw(group, "rect", { class: "slot", ...slot, rx: 5 });
    draw(group, "rect", vertical
      ? { class: "hit", x: x - 52, y: y - r - 40, width: 104, height: 2 * r + 80 }
      : { class: "hit", x: x - r - 30, y: y - 50, width: 2 * r + 60, height: 100 });
    moving = draw(group, "g");
    const cap = vertical
      ? { x: x - 43, y: y - 32, width: 86, height: 64 }
      : { x: x - 18, y: y - 46, width: 36, height: 92 };
    draw(moving, "rect", { class: "cap", ...cap, rx: 6 });
    draw(moving, "rect", vertical
      ? { class: "mark", x: x - 43, y: y - 2, width: 86, height: 4 }
      : { class: "mark", x: x - 2, y: y - 46, width: 4, height: 92 });
    if (vertical) {
      const side = deck === "1" ? x - 54 : x + 54;
      draw(group, "text", { class: "print sign", x: side, y: y - 112 }, "−");
      draw(group, "text", { class: "print sign", x: side, y: y + 112 }, "+");
      draw(group, "text", { class: "print", x, y: y + 140, "font-size": 16 }, spec.label);
    }
  }
  knobs.set(spec.id, { group, moving, spec });
  const hint = (step: 1 | -1) =>
    keysFor((action) => "knob" in action && action.knob === spec.id && action.step === step);
  const label = `${hint(-1)} ${hint(1)}`;
  if (spec.kind === "knob") drawHint(x + 24, y + 6, label);
  else drawHint(x + 26, spec.kind === "vertical" ? y + 166 : y + 64, label);

  let drag: { pointer: number; from: number; value: number } | null = null;
  const along = (event: PointerEvent) => {
    const at = toPanel(event);
    return spec.kind === "horizontal" ? at.x : -at.y;
  };
  // Faders follow the finger, knobs need a longer pull for a full turn.
  const travel = spec.kind === "knob" ? 220 : 2 * r;
  group.addEventListener("pointerdown", (event) => {
    if (event.button !== 0 || !state) return;
    event.preventDefault(); // no focus, or the arrow keys would stop moving the crossfader
    group.setPointerCapture(event.pointerId);
    drag = { pointer: event.pointerId, from: along(event), value: state.knobs[spec.id] };
  });
  group.addEventListener("pointermove", (event) => {
    if (drag?.pointer !== event.pointerId) return;
    setKnob(spec.id, drag.value + ((along(event) - drag.from) / travel) * MAX_VALUE);
  });
  for (const name of ["pointerup", "pointercancel"] as const) {
    group.addEventListener(name, () => (drag = null));
  }
  group.addEventListener("dblclick", () => setKnob(spec.id, CENTER));
  group.addEventListener("wheel", (event) => {
    event.preventDefault();
    nudgeKnob(spec.id, -Math.sign(event.deltaY || event.deltaX) * 0.01);
  }, { passive: false });
  group.addEventListener("keydown", (event) => {
    const steps: Record<string, number> = {
      ArrowUp: 0.01, ArrowRight: 0.01, ArrowDown: -0.01, ArrowLeft: -0.01,
      PageUp: 0.1, PageDown: -0.1, Home: -1, End: 1,
    };
    const step = steps[event.key];
    if (step === undefined) return;
    event.preventDefault();
    event.stopPropagation(); // the arrows would also move the crossfader
    nudgeKnob(spec.id, step);
  });
}

function drawWheel(deck: Deck): void {
  const { x, y } = JOG[deck];
  const group = draw(panel, "g", {
    class: "wheel", "data-jog": deck, role: "group", "aria-label": `Deck ${deck} jog wheel`,
  });
  draw(group, "circle", { class: "rim", cx: x, cy: y, r: JOG.rim });
  const disc = draw(group, "g");
  let grooves = "";
  for (let i = 0; i < 36; i++) {
    const angle = (i * Math.PI) / 18;
    const [sin, cos] = [Math.sin(angle), Math.cos(angle)];
    grooves += `M${x + 122 * sin} ${y - 122 * cos}L${x + 136 * sin} ${y - 136 * cos}`;
  }
  draw(disc, "path", { class: "grooves", d: grooves });
  draw(disc, "circle", { class: "top", cx: x, cy: y, r: JOG.top - 7 });
  draw(disc, "circle", { class: "ring", cx: x, cy: y, r: 38 });
  draw(disc, "path", { class: "pointer", d: `M${x - 13} ${y - 26}L${x} ${y - 46}L${x + 13} ${y - 26}Z` });
  wheels[deck] = { group, disc };
  const hint = (touch: boolean) =>
    keysFor((action) => "jog" in action && action.jog === deck && action.touch === touch);
  drawHint(x + 30, y + 80, `touch ${hint(true)}`);
  drawHint(x + 26, y + 134, `rim ${hint(false)}`);

  let drag: { pointer: number; angle: number; rest: number; touch: boolean } | null = null;
  const polar = (event: PointerEvent) => {
    const at = toPanel(event);
    return { angle: Math.atan2(at.y - y, at.x - x), radius: Math.hypot(at.x - x, at.y - y) };
  };
  group.addEventListener("pointerdown", (event) => {
    if (event.button !== 0) return;
    event.preventDefault();
    group.setPointerCapture(event.pointerId);
    const { angle, radius } = polar(event);
    drag = { pointer: event.pointerId, angle, rest: 0, touch: radius < JOG.top };
    if (drag.touch) send({ type: "touch", deck, on: true });
  });
  group.addEventListener("pointermove", (event) => {
    if (drag?.pointer !== event.pointerId) return;
    const { angle } = polar(event);
    let delta = angle - drag.angle;
    if (delta > Math.PI) delta -= 2 * Math.PI;
    if (delta < -Math.PI) delta += 2 * Math.PI;
    drag.angle = angle;
    drag.rest += (delta / (2 * Math.PI)) * JOG_TICKS_PER_TURN;
    const ticks = Math.trunc(drag.rest);
    drag.rest -= ticks;
    if (ticks !== 0) send({ type: "turn", deck, ticks });
  });
  for (const name of ["pointerup", "pointercancel"] as const) {
    group.addEventListener(name, () => {
      if (drag?.touch) send({ type: "touch", deck, on: false });
      drag = null;
    });
  }
  group.addEventListener("wheel", (event) => {
    event.preventDefault();
    const ticks = Math.sign(event.deltaX || -event.deltaY) * 2;
    if (ticks !== 0) send({ type: "turn", deck, ticks });
  }, { passive: false });
}

function drawHint(x: number, y: number, text: string): void {
  if (text.trim()) draw(panel, "text", { class: "hint", x, y }, text);
}

function toPanel(event: MouseEvent): DOMPoint {
  return new DOMPoint(event.clientX, event.clientY).matrixTransform(panel.getScreenCTM()!.inverse());
}

// --- hands ---------------------------------------------------------------

/** A button stays down until everything that holds it has let go. */
const holders = new Map<ButtonId, Set<string>>();

function hold(id: ButtonId, by: string): void {
  const set = holders.get(id) ?? new Set();
  holders.set(id, set);
  if (set.size === 0) send({ type: "press", id });
  set.add(by);
}

function unhold(id: ButtonId, by: string): void {
  const set = holders.get(id);
  if (set?.delete(by) && set.size === 0) send({ type: "release", id });
}

function setKnob(id: KnobId, value: number): void {
  const clamped = Math.round(Math.min(MAX_VALUE, Math.max(0, value)));
  // Shown at once, and the base for the next nudge until the server's answer.
  if (state) state.knobs[id] = clamped;
  renderKnob(id, clamped);
  send({ type: "knob", id, value: clamped });
}

function nudgeKnob(id: KnobId, step: number): void {
  if (state) setKnob(id, state.knobs[id] + step * MAX_VALUE);
}

const keysDown = new Map<string, () => void>();

function repeat(action: () => void, everyMs: number): () => void {
  action();
  const timer = setInterval(action, everyMs);
  return () => clearInterval(timer);
}

function perform(action: KeyAction, by: string): () => void {
  if ("button" in action) {
    hold(action.button, by);
    return () => unhold(action.button, by);
  }
  if ("knob" in action) return repeat(() => nudgeKnob(action.knob, action.step * 0.01), 40);
  const { jog: deck, dir, touch } = action;
  if (touch) send({ type: "touch", deck, on: true });
  const stop = repeat(() => send({ type: "turn", deck, ticks: dir * 2 }), 20);
  return () => {
    stop();
    if (touch) send({ type: "touch", deck, on: false });
  };
}

function letGo(tell = true): void {
  for (const stop of keysDown.values()) stop();
  keysDown.clear();
  for (const [id, set] of holders) {
    if (tell && set.size > 0) send({ type: "release", id });
    set.clear();
  }
}

window.addEventListener("keydown", (event) => {
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  const action = KEYS[event.code];
  if (!action) return;
  event.preventDefault();
  if (event.repeat || keysDown.has(event.code)) return;
  keysDown.set(event.code, perform(action, event.code));
});
window.addEventListener("keyup", (event) => {
  keysDown.get(event.code)?.();
  keysDown.delete(event.code);
});
// The keyup of a key held while switching windows never arrives.
window.addEventListener("blur", () => letGo());

// --- eyes ----------------------------------------------------------------

function renderKnob(id: KnobId, value: number): void {
  const { group, moving, spec } = knobs.get(id)!;
  const position = value / MAX_VALUE;
  const offset = (position - 0.5) * 2 * spec.r;
  moving.setAttribute("transform",
    spec.kind === "knob" ? `rotate(${-140 + position * 280} ${spec.x} ${spec.y})`
    : spec.kind === "vertical" ? `translate(0 ${-offset})`
    : `translate(${offset} 0)`);
  group.setAttribute("aria-valuenow", String(value));
}

function render(snapshot: Snapshot): void {
  for (const [id, group] of buttons) {
    const led = id === "shift" ? undefined : snapshot.leds[id as LedId];
    const wasBlinking = group.classList.contains("blink");
    group.classList.toggle("lit", led?.on ?? false);
    group.classList.toggle("blink", led?.blink ?? false);
    // The unit has one blink clock, so all blinking buttons agree.
    if (led?.blink && !wasBlinking) {
      group.style.setProperty("--blink-delay", `${-(Date.now() % BLINK_PERIOD_MS)}ms`);
    }
    group.classList.toggle("pressed", snapshot.pressed.includes(id));
    group.setAttribute("aria-pressed", String(snapshot.pressed.includes(id)));
  }
  for (const id of knobs.keys()) renderKnob(id, snapshot.knobs[id]);
  for (const deck of DECKS) {
    const { x, y } = JOG[deck];
    const { group, disc } = wheels[deck];
    disc.setAttribute("transform", `rotate(${(snapshot.jog[deck] * 360) / JOG_TICKS_PER_TURN} ${x} ${y})`);
    group.classList.toggle("touched", snapshot.touched[deck]);
    const base = snapshot.leds[`base${deck}`];
    bases[deck].classList.toggle("auto", base.auto ?? false);
    bases[deck].style.fill = base.rgb ? `rgb(${base.rgb.join(" ")})` : "";
    bases[deck].style.opacity = base.on ? "" : "0";
  }
}

const LOG_LINES = 200;

function appendLog(entries: LogEntry[]): void {
  const atEnd = logList.scrollTop + logList.clientHeight >= logList.scrollHeight - 8;
  for (const entry of entries.slice(-LOG_LINES)) {
    // Moving controls and the pulsing base would flush everything else out, so
    // they keep updating the line they already have, if it is a recent one.
    const streams = (entry.bytes[0]! & 0xf0) === 0xb0 || entry.name.endsWith("base light");
    const key = `${entry.dir} ${entry.name}`;
    const recent = streams ? [...logList.children].slice(-8) : [];
    const line = (recent.find((li) => (li as HTMLElement).dataset.stream === key) as HTMLElement | undefined)
      ?? document.createElement("li");
    line.className = entry.dir;
    if (streams) line.dataset.stream = key;
    const hex = entry.bytes.map((byte) => byte.toString(16).padStart(2, "0").toUpperCase()).join(" ");
    line.textContent = `${entry.dir === "out" ? "→ host" : "← host"}  ${hex.padEnd(8)}  ${entry.name}`;
    if (!line.isConnected) logList.append(line);
  }
  while (logList.childElementCount > LOG_LINES) logList.firstElementChild!.remove();
  if (atEnd) logList.scrollTop = logList.scrollHeight;
}

function fillHelp(): void {
  const table = document.querySelector<HTMLTableElement>("#keys")!;
  const knobRow = (id: KnobId, name: string): [string, string] => [
    name,
    `${keysFor((a) => "knob" in a && a.knob === id && a.step === -1)} / ${keysFor((a) => "knob" in a && a.knob === id && a.step === 1)}`,
  ];
  const rows: [string, string][] = [
    ...BUTTON_SPECS.map((spec): [string, string] => [
      accessibleName(spec), keysFor((a) => "button" in a && a.button === spec.id),
    ]),
    ...KNOB_SPECS.map((spec) => knobRow(spec.id, knobs.get(spec.id)!.group.getAttribute("aria-label")!)),
    ...DECKS.flatMap((deck): [string, string][] => [true, false].map((touch) => [
      `Deck ${deck} jog, ${touch ? "touched" : "rim"} (back / forward)`,
      keysFor((a) => "jog" in a && a.jog === deck && a.touch === touch).replace(" ", " / "),
    ])),
  ];
  for (const [name, keys] of rows) {
    const row = table.insertRow();
    row.insertCell().textContent = name;
    const cell = row.insertCell();
    const kbd = document.createElement("kbd");
    kbd.textContent = keys;
    cell.append(kbd);
  }
}

drawPanel();
fillHelp();
document.documentElement.style.setProperty("--blink", `${BLINK_PERIOD_MS}ms`);
document.querySelector("#toggle-keys")!.addEventListener("click", (event) => {
  const on = panel.classList.toggle("show-keys");
  (event.currentTarget as HTMLElement).setAttribute("aria-pressed", String(on));
});
document.querySelector("#toggle-help")!.addEventListener("click", (event) => {
  const help = document.querySelector<HTMLElement>("#help")!;
  help.hidden = !help.hidden;
  (event.currentTarget as HTMLElement).setAttribute("aria-expanded", String(!help.hidden));
});
connect();
