// The night-shift sound.
//
// - Pages play a low, slow music loop (an original piece rendered for this site).
// - The intro plays recorded rain and one recorded thunderclap with the lightning;
//   the rain fades once the camera pulls back from the window.
// - PC-speaker beeps and key ticks are synthesized with Web Audio.
//
// Sound is on by default. Browsers only let a page start audio after a user
// gesture, so the engine starts at the first click, tap or key press, and the
// toggle shows "tap for sound" until then. The recordings load only then. The
// choice is stored in localStorage. Without Web Audio (tests, old browsers)
// every call is a no-op.
//
// Sources: third_party/NOTICES.md ("Sound").
import musicUrl from "./assets/music.mp3?url";
import rainUrl from "./assets/rain.mp3?url";
import thunderUrl from "./assets/thunder.mp3?url";

const STORAGE_KEY = "ge-sound";

/** Mix levels for the three recordings. */
const LEVEL = { music: 0.42, rain: 0.6, thunder: 0.95 };
/** The thunder file starts with a short pre-rumble; skip it so the crack lands with the flash. */
const THUNDER_OFFSET = 0.3;

export interface SoundState {
  /** The visitor's choice: on unless they turned it off. */
  enabled: boolean;
  /** Audio is actually playing (enabled and started by a gesture). */
  running: boolean;
}

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let musicGain: GainNode | null = null;
let rainGain: GainNode | null = null;
let noise: AudioBuffer | null = null;
let thunderBuffer: AudioBuffer | null = null;
let enabled = readEnabled();
let armed = false;
// What each bed should play now (0..1). The intro changes these; pages keep the defaults.
let musicLevel = 1;
let rainLevel = 0;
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

async function decode(c: AudioContext, url: string): Promise<AudioBuffer | null> {
  try {
    const response = await fetch(url);
    if (!response.ok) return null;
    return await c.decodeAudioData(await response.arrayBuffer());
  } catch {
    return null;
  }
}

function loop(c: AudioContext, buffer: AudioBuffer | null, out: AudioNode): void {
  if (!buffer) return;
  const src = c.createBufferSource();
  src.buffer = buffer;
  src.loop = true;
  src.connect(out);
  src.start();
}

function ramp(node: GainNode | null, value: number, seconds: number): void {
  if (!ctx || !node) return;
  const t = ctx.currentTime;
  node.gain.cancelScheduledValues(t);
  node.gain.setValueAtTime(node.gain.value, t);
  node.gain.linearRampToValueAtTime(value, t + Math.max(0.02, seconds));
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
    const c = ctx;
    master = c.createGain();
    master.gain.value = 0.9;
    master.connect(c.destination);
    musicGain = c.createGain();
    musicGain.gain.value = 0;
    musicGain.connect(master);
    rainGain = c.createGain();
    rainGain.gain.value = 0;
    rainGain.connect(master);
    c.onstatechange = emit;
    const out = { music: musicGain, rain: rainGain };
    void decode(c, musicUrl).then((buffer) => {
      loop(c, buffer, out.music);
      ramp(out.music, musicLevel * LEVEL.music, 2.5);
    });
    void decode(c, rainUrl).then((buffer) => {
      loop(c, buffer, out.rain);
      ramp(out.rain, rainLevel * LEVEL.rain, 0.8);
    });
    void decode(c, thunderUrl).then((buffer) => {
      thunderBuffer = buffer;
    });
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

/** Fade the page music to `level` (0..1) over `seconds`. Pages play it at 1. */
export function music(level: number, seconds = 1): void {
  musicLevel = level;
  ramp(musicGain, level * LEVEL.music, seconds);
}

/** Fade the recorded rain to `level` (0..1) over `seconds`. Only the intro uses it. */
export function rain(level: number, seconds = 1): void {
  rainLevel = level;
  ramp(rainGain, level * LEVEL.rain, seconds);
}

function live(): { c: AudioContext; out: GainNode } | null {
  if (!ctx || !master || !enabled || ctx.state !== "running") return null;
  return { c: ctx, out: master };
}

/** One recorded thunderclap; its crack lands about 0.1 s after the call. */
export function thunder(): void {
  const audio = live();
  if (!audio || !thunderBuffer) return;
  const { c, out } = audio;
  const src = c.createBufferSource();
  src.buffer = thunderBuffer;
  const gain = c.createGain();
  gain.gain.value = LEVEL.thunder;
  src.connect(gain).connect(out);
  src.start(c.currentTime, THUNDER_OFFSET);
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
