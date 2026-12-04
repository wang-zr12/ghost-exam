// The night-shift sound: rain on the shop window, a low drone, thunder,
// PC-speaker beeps and key ticks. Everything is synthesized with Web Audio; the
// site ships no audio files.
//
// Sound is on by default. Browsers only let a page start audio after a user
// gesture, so the engine starts at the first click, tap or key press, and the
// toggle shows "tap for sound" until then. The choice is stored in
// localStorage. Without Web Audio (tests, old browsers) every call is a no-op.

const STORAGE_KEY = "ge-sound";

export interface SoundState {
  /** The visitor's choice: on unless they turned it off. */
  enabled: boolean;
  /** Audio is actually playing (enabled and started by a gesture). */
  running: boolean;
}

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let noise: AudioBuffer | null = null;
let enabled = readEnabled();
let armed = false;
const listeners = new Set<(state: SoundState) => void>();

function readEnabled(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) !== "off";
  } catch {
    return true;
  }
}

function audioConstructor(): typeof AudioContext | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as {
    AudioContext?: typeof AudioContext;
    webkitAudioContext?: typeof AudioContext;
  };
  return w.AudioContext ?? w.webkitAudioContext ?? null;
}

export function soundState(): SoundState {
  return { enabled, running: enabled && ctx !== null && ctx.state === "running" };
}

function emit(): void {
  const state = soundState();
  listeners.forEach((listener) => listener(state));
}

export function subscribeSound(listener: (state: SoundState) => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function noiseBuffer(c: AudioContext): AudioBuffer {
  if (noise) return noise;
  const buffer = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  noise = buffer;
  return buffer;
}

// The bed that plays under everything: band-limited rain and a slow drone.
function startBed(c: AudioContext, out: AudioNode): void {
  const rain = c.createBufferSource();
  rain.buffer = noiseBuffer(c);
  rain.loop = true;
  const high = c.createBiquadFilter();
  high.type = "highpass";
  high.frequency.value = 500;
  const low = c.createBiquadFilter();
  low.type = "lowpass";
  low.frequency.value = 2600;
  const rainGain = c.createGain();
  rainGain.gain.value = 0.04;
  rain.connect(high).connect(low).connect(rainGain).connect(out);
  rain.start();

  const droneFilter = c.createBiquadFilter();
  droneFilter.type = "lowpass";
  droneFilter.frequency.value = 320;
  const droneGain = c.createGain();
  droneGain.gain.value = 0.03;
  const voices: Array<[number, number, OscillatorType]> = [
    [55, 0, "sine"],
    [82.41, 4, "sine"],
    [110, -3, "triangle"],
  ];
  for (const [frequency, detune, type] of voices) {
    const osc = c.createOscillator();
    osc.type = type;
    osc.frequency.value = frequency;
    osc.detune.value = detune;
    osc.connect(droneFilter);
    osc.start();
  }
  const lfo = c.createOscillator();
  lfo.frequency.value = 0.06;
  const depth = c.createGain();
  depth.gain.value = 0.012;
  lfo.connect(depth).connect(droneGain.gain);
  lfo.start();
  droneFilter.connect(droneGain).connect(out);
}

function start(): void {
  if (!enabled) return;
  const Ctor = audioConstructor();
  if (!Ctor) return;
  if (!ctx) {
    try {
      ctx = new Ctor();
    } catch {
      return;
    }
    master = ctx.createGain();
    master.gain.value = 0.9;
    master.connect(ctx.destination);
    startBed(ctx, master);
    ctx.onstatechange = emit;
  }
  void ctx.resume().then(emit, emit);
  emit();
}

/** Start the sound at the first gesture, and pause it while the tab is hidden. */
export function armSound(): void {
  if (armed || typeof window === "undefined") return;
  armed = true;
  const go = (event: Event): void => {
    // A press on a sound switch is the switch's own decision; starting here as
    // well would let the same click turn the sound straight back off.
    const path = typeof event.composedPath === "function" ? event.composedPath() : [];
    if (path.some((node) => node instanceof HTMLElement && node.dataset["soundToggle"] !== undefined)) return;
    window.removeEventListener("pointerdown", go, true);
    window.removeEventListener("keydown", go, true);
    start();
  };
  window.addEventListener("pointerdown", go, true);
  window.addEventListener("keydown", go, true);
  document.addEventListener("visibilitychange", () => {
    if (!ctx) return;
    if (document.hidden) void ctx.suspend().then(emit, emit);
    else if (enabled) void ctx.resume().then(emit, emit);
  });
}

/** The toggle: waiting for a gesture → start; playing → off; off → on. */
export function toggleSound(): void {
  const state = soundState();
  if (state.enabled && !state.running) {
    start();
    return;
  }
  enabled = !state.enabled;
  try {
    localStorage.setItem(STORAGE_KEY, enabled ? "on" : "off");
  } catch {
    /* The choice still holds for this visit. */
  }
  if (enabled) start();
  else if (ctx) void ctx.suspend().then(emit, emit);
  emit();
}

export function soundLabel(state: SoundState): string {
  if (state.running) return "Sound on";
  return state.enabled ? "Tap for sound" : "Sound off";
}

function live(): { c: AudioContext; out: GainNode } | null {
  if (!ctx || !master || !enabled || ctx.state !== "running") return null;
  return { c: ctx, out: master };
}

/** A thunder roll: filtered noise with a long decay. */
export function thunder(): void {
  const audio = live();
  if (!audio) return;
  const { c, out } = audio;
  const t = c.currentTime;
  const src = c.createBufferSource();
  src.buffer = noiseBuffer(c);
  src.loop = true;
  const low = c.createBiquadFilter();
  low.type = "lowpass";
  low.frequency.setValueAtTime(900, t);
  low.frequency.exponentialRampToValueAtTime(110, t + 2.6);
  const gain = c.createGain();
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.exponentialRampToValueAtTime(0.45, t + 0.08);
  gain.gain.exponentialRampToValueAtTime(0.16, t + 0.7);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + 3);
  src.connect(low).connect(gain).connect(out);
  src.start(t);
  src.stop(t + 3.1);
}

/** PC-speaker beeps: a short square wave, repeated `times` times. */
export function beep(times = 1, frequency = 988): void {
  const audio = live();
  if (!audio) return;
  const { c, out } = audio;
  for (let i = 0; i < times; i++) {
    const t = c.currentTime + i * 0.16;
    const osc = c.createOscillator();
    osc.type = "square";
    osc.frequency.value = frequency;
    const gain = c.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(0.045, t + 0.005);
    gain.gain.setValueAtTime(0.045, t + 0.1);
    gain.gain.linearRampToValueAtTime(0.0001, t + 0.11);
    osc.connect(gain).connect(out);
    osc.start(t);
    osc.stop(t + 0.12);
  }
}

/** One key tick on the old keyboard. */
export function tick(): void {
  const audio = live();
  if (!audio) return;
  const { c, out } = audio;
  const t = c.currentTime;
  const src = c.createBufferSource();
  src.buffer = noiseBuffer(c);
  const high = c.createBiquadFilter();
  high.type = "highpass";
  high.frequency.value = 1800;
  const gain = c.createGain();
  gain.gain.setValueAtTime(0.05, t);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.03);
  src.connect(high).connect(gain).connect(out);
  src.start(t, Math.random() * 1.5);
  src.stop(t + 0.04);
}
