// Plays the score of score.ts with Web Audio. One music player per page: the first synth to wake builds
// it on its own context, and any later synth (two views on one page) shares it, so the page never plays
// two copies. Notes are scheduled ahead on the audio clock by one look-ahead timer, never one timer per
// note, so a slow frame does not make the music stutter.

import {
  DRONE_MIDI,
  FINISH_PHRASE,
  GAMEOVER_PHRASE,
  LAYERS,
  LAYER_PEAK,
  LEVELS,
  MUSIC_LEVEL,
  START,
  HOOK_BAR,
  STEP_SECONDS,
  due,
  follow,
  hz,
  jumpTo,
  louder,
  notesAt,
} from './score';
import type { Follow, Layer, MusicState, PhraseNote, Signal } from './score';

/** How far ahead notes are scheduled, in seconds. */
const LOOK_AHEAD = 0.3;
/** How often the scheduler wakes, in milliseconds. */
const TICK_MS = 50;

export interface Voices {
  /** Move every layer towards its level for `state`. */
  setLevels(state: MusicState, at: number, smooth: number): void;
  /** Schedule the notes of loop step `step` at audio time `at`, skipping layers that are silent in `state`. */
  step(step: number, at: number, state: MusicState): void;
  /** Play a stinger starting at `at`. */
  phrase(notes: readonly PhraseNote[], at: number): void;
}

/** One second of white noise. */
export function makeNoise(ctx: BaseAudioContext): AudioBuffer {
  const buffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
  return buffer;
}

/** A gentle compressor in front of `dest`, so the summed sound does not clip. */
export function makeLimiter(ctx: BaseAudioContext, dest: AudioNode): DynamicsCompressorNode {
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -10;
  comp.knee.value = 8;
  comp.ratio.value = 6;
  comp.attack.value = 0.004;
  comp.release.value = 0.25;
  comp.connect(dest);
  return comp;
}

/** The music's instruments, wired into `out`. The drone starts at once and never stops. */
export function makeVoices(ctx: BaseAudioContext, out: AudioNode, noise: AudioBuffer): Voices {
  const layers = {} as Record<Layer, GainNode>;
  for (const layer of LAYERS) {
    const g = ctx.createGain();
    g.gain.value = 0;
    g.connect(out);
    layers[layer] = g;
  }
  let state: MusicState = 'title';

  // Stingers skip the layer levels, which are low or off in the end state.
  const stinger = ctx.createGain();
  stinger.gain.value = 1;
  stinger.connect(out);

  // ---- drone: D2 and A2 through a low-pass that breathes slowly ----
  const droneFilter = ctx.createBiquadFilter();
  droneFilter.type = 'lowpass';
  droneFilter.frequency.value = 340;
  droneFilter.Q.value = 2;
  droneFilter.connect(layers.drone);
  const breathe = ctx.createOscillator();
  breathe.frequency.value = 0.07;
  const breatheDepth = ctx.createGain();
  breatheDepth.gain.value = 140;
  breathe.connect(breatheDepth);
  breatheDepth.connect(droneFilter.frequency);
  breathe.start();
  DRONE_MIDI.forEach((midi, i) => {
    const osc = ctx.createOscillator();
    osc.type = i === 0 ? 'sawtooth' : 'triangle';
    osc.frequency.value = hz(midi);
    osc.detune.value = i === 0 ? -4 : 5;
    const g = ctx.createGain();
    g.gain.value = LAYER_PEAK.drone;
    osc.connect(g);
    g.connect(droneFilter);
    osc.start();
  });

  // Shared colour for the organ and the pulse.
  const organTone = ctx.createBiquadFilter();
  organTone.type = 'lowpass';
  organTone.frequency.value = 1100;
  organTone.connect(layers.organ);
  const pulseTone = ctx.createBiquadFilter();
  pulseTone.type = 'lowpass';
  pulseTone.frequency.value = 520;
  pulseTone.Q.value = 3;
  pulseTone.connect(layers.pulse);
  const tickTone = ctx.createBiquadFilter();
  tickTone.type = 'bandpass';
  tickTone.frequency.value = 5200;
  tickTone.Q.value = 1.5;
  tickTone.connect(layers.tick);

  function env(g: GainNode, at: number, peak: number, attack: number, hold: number, release: number): number {
    g.gain.setValueAtTime(0.0001, at);
    g.gain.linearRampToValueAtTime(peak, at + attack);
    if (hold > attack) g.gain.setValueAtTime(peak, at + hold);
    const end = at + Math.max(hold, attack) + release;
    g.gain.exponentialRampToValueAtTime(0.0001, end);
    return end;
  }

  function osc(type: OscillatorType, freq: number, to: AudioNode, at: number, end: number): OscillatorNode {
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.value = freq;
    o.connect(to);
    o.start(at);
    o.stop(end + 0.05);
    return o;
  }

  function box(midi: number, at: number, velocity: number, to: AudioNode, ring = 1): void {
    const peak = LAYER_PEAK.box * velocity;
    const g = ctx.createGain();
    g.connect(to);
    const end = env(g, at, peak * 0.8, 0.004, 0, ring);
    osc('sine', hz(midi), g, at, end);
    // A bell-like partial that dies fast.
    const p = ctx.createGain();
    p.connect(to);
    const pend = env(p, at, peak * 0.2, 0.002, 0, ring * 0.3);
    osc('sine', hz(midi) * 2.76, p, at, pend);
  }

  function organ(midi: number, at: number, seconds: number, velocity: number, to: AudioNode): void {
    const g = ctx.createGain();
    g.connect(to === layers.organ ? organTone : to);
    const end = env(g, at, LAYER_PEAK.organ * velocity, 0.3, seconds, 0.4);
    osc('triangle', hz(midi), g, at, end).detune.value = 3;
    const o = ctx.createGain();
    o.gain.value = 0.3;
    o.connect(g);
    osc('sine', hz(midi) * 2, o, at, end);
  }

  let leadHz = 0;
  function lead(midi: number, at: number, seconds: number, velocity: number, to: AudioNode): void {
    const g = ctx.createGain();
    g.connect(to);
    const end = env(g, at, LAYER_PEAK.lead * velocity, 0.12, seconds, 0.25);
    const o = osc('sine', hz(midi), g, at, end);
    // A theremin slides in from the last note.
    if (leadHz > 0) {
      o.frequency.setValueAtTime(leadHz, at);
      o.frequency.exponentialRampToValueAtTime(hz(midi), at + 0.09);
    }
    leadHz = hz(midi);
    // Vibrato that blooms after the attack.
    const v = ctx.createOscillator();
    v.frequency.value = 5.4;
    const d = ctx.createGain();
    d.gain.setValueAtTime(0, at);
    d.gain.linearRampToValueAtTime(22, at + Math.min(0.4, seconds));
    v.connect(d);
    d.connect(o.detune);
    v.start(at);
    v.stop(end + 0.05);
  }

  function pulse(midi: number, at: number, velocity: number): void {
    const g = ctx.createGain();
    g.connect(pulseTone);
    const end = env(g, at, LAYER_PEAK.pulse * velocity, 0.006, 0, 0.26);
    osc('triangle', hz(midi), g, at, end);
  }

  function tick(at: number, velocity: number): void {
    const src = ctx.createBufferSource();
    src.buffer = noise;
    src.loop = true;
    const g = ctx.createGain();
    src.connect(g);
    g.connect(tickTone);
    const end = env(g, at, LAYER_PEAK.tick * velocity, 0.002, 0, 0.05);
    src.start(at, Math.random() * 0.5);
    src.stop(end + 0.05);
  }

  return {
    setLevels(next: MusicState, at: number, smooth: number): void {
      state = next;
      for (const layer of LAYERS) {
        const g = layers[layer].gain;
        g.cancelScheduledValues(at);
        if (smooth <= 0) g.setValueAtTime(LEVELS[next][layer], at);
        else g.setTargetAtTime(LEVELS[next][layer], at, smooth);
      }
    },
    step(k: number, at: number, playing: MusicState): void {
      const levels = LEVELS[playing ?? state];
      for (const n of notesAt(k)) {
        if (levels[n.layer] <= 0) continue;
        const seconds = n.steps * STEP_SECONDS;
        if (n.layer === 'tick') tick(at, n.velocity);
        else if (n.midi === null) continue;
        else if (n.layer === 'box') box(n.midi, at, n.velocity, layers.box);
        else if (n.layer === 'organ') organ(n.midi, at, seconds - 0.3, n.velocity, layers.organ);
        else if (n.layer === 'pulse') pulse(n.midi, at, n.velocity);
        else lead(n.midi, at, seconds - 0.12, n.velocity, layers.lead);
      }
    },
    phrase(notes: readonly PhraseNote[], at: number): void {
      for (const n of notes) {
        const t = at + n.at;
        if (n.layer === 'box') box(n.midi, t, n.velocity, stinger, n.seconds);
        else if (n.layer === 'organ') organ(n.midi, t, n.seconds, n.velocity, stinger);
        else lead(n.midi, t, n.seconds, n.velocity, stinger);
      }
    },
  };
}

// ---------- the one player per page ----------

export interface MusicHandle {
  signal(signal: Signal): void;
  setMuted(muted: boolean): void;
  /** Dip the music for a moment under a loud effect. */
  duck(): void;
}

interface Player {
  ctx: AudioContext;
  voices: Voices;
  bus: GainNode;
  ducker: GainNode;
  follows: Map<number, Follow>;
  state: MusicState;
  origin: number;
  next: number;
  timer: ReturnType<typeof setInterval> | null;
  muted: boolean;
  hidden: boolean;
  steps: number;
  analyser: AnalyserNode | null;
}

let player: Player | null = null;
let handles = 0;

function busLevel(p: Player): number {
  return p.muted || p.hidden ? 0 : MUSIC_LEVEL;
}

function setBus(p: Player): void {
  const now = p.ctx.currentTime;
  p.bus.gain.cancelScheduledValues(now);
  p.bus.gain.setTargetAtTime(busLevel(p), now, p.hidden ? 0.15 : 0.05);
}

function refresh(p: Player, now: number): void {
  let state: MusicState = 'title';
  for (const [id, f] of p.follows) {
    const next = follow(f, null, now);
    p.follows.set(id, next);
    state = louder(state, next.state);
  }
  if (state !== p.state) {
    p.state = state;
    p.voices.setLevels(state, now, state === 'title' || state === 'end' ? 0.8 : 0.4);
  }
}

function tick(p: Player): void {
  try {
    if (p.ctx.state === 'closed') {
      stopTimer(p);
      return;
    }
    const now = p.ctx.currentTime;
    refresh(p, now);
    const { steps, next } = due(p.next, p.origin, now, LOOK_AHEAD);
    for (const k of steps) p.voices.step(k, p.origin + k * STEP_SECONDS, p.state);
    p.steps += steps.length;
    p.next = next;
  } catch {
    // One bad tick must never stop the race.
  }
}

function startTimer(p: Player): void {
  if (p.timer === null && !p.hidden) p.timer = setInterval(() => tick(p), TICK_MS);
}

function stopTimer(p: Player): void {
  if (p.timer !== null) clearInterval(p.timer);
  p.timer = null;
}

function onVisibility(): void {
  const p = player;
  if (!p || typeof document === 'undefined') return;
  try {
    p.hidden = document.visibilityState === 'hidden';
    setBus(p);
    if (p.hidden) stopTimer(p);
    else startTimer(p); // due() skips the steps that went by while hidden
  } catch {
    // Stay quiet.
  }
}

function build(ctx: AudioContext, out: AudioNode, noise: AudioBuffer, muted: boolean): Player {
  const bus = ctx.createGain();
  const hidden = typeof document !== 'undefined' && document.visibilityState === 'hidden';
  bus.gain.value = muted || hidden ? 0 : MUSIC_LEVEL;
  bus.connect(out);
  const ducker = ctx.createGain();
  ducker.gain.value = 1;
  ducker.connect(bus);
  const voices = makeVoices(ctx, ducker, noise);
  voices.setLevels('title', ctx.currentTime, 0);
  const start = jumpTo(HOOK_BAR, ctx.currentTime);
  const p: Player = {
    ctx,
    voices,
    bus,
    ducker,
    follows: new Map(),
    state: 'title',
    origin: start.origin,
    next: start.next,
    timer: null,
    muted,
    hidden,
    steps: 0,
    analyser: null,
  };
  if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVisibility);
  return p;
}

/**
 * Join the page's music. The first call builds the player on `ctx`, playing into `out`; later calls
 * share it. Call from inside `wake()`, so nothing is made before the player acts.
 */
export function joinMusic(ctx: AudioContext, out: AudioNode, noise: AudioBuffer, muted: boolean): MusicHandle {
  if (!player || player.ctx.state === 'closed') {
    if (player) stopTimer(player);
    player = build(ctx, out, noise, muted);
  }
  const p = player;
  const id = handles;
  handles += 1;
  p.follows.set(id, START);
  startTimer(p);

  return {
    signal(signal: Signal): void {
      try {
        const now = p.ctx.currentTime;
        const before = p.follows.get(id) ?? START;
        const after = follow(before, signal, now);
        if (after !== before) p.follows.set(id, after);
        if (signal.kind === 'event' && signal.type === 'go') {
          // Right after "go", jump to the theremin phrase so the race opens on the hook.
          const jump = jumpTo(HOOK_BAR, now, 0.05);
          p.origin = jump.origin;
          p.next = jump.next;
        }
        if (signal.kind === 'event' && (signal.type === 'finish' || signal.type === 'gameover')) {
          p.voices.phrase(signal.type === 'finish' ? FINISH_PHRASE : GAMEOVER_PHRASE, now + 0.35);
        }
        if (after.state !== before.state) refresh(p, now);
      } catch {
        // Stay quiet.
      }
    },
    setMuted(muted: boolean): void {
      try {
        p.muted = muted;
        setBus(p);
      } catch {
        // Stay quiet.
      }
    },
    duck(): void {
      try {
        const now = p.ctx.currentTime;
        const g = p.ducker.gain;
        g.cancelScheduledValues(now);
        g.setTargetAtTime(0.5, now, 0.02);
        g.setTargetAtTime(1, now + 0.3, 0.35);
      } catch {
        // Stay quiet.
      }
    },
  };
}

/** What the music is doing, for checks in a browser. `rms` is measured on the music bus. */
export function musicDebug(): { running: boolean; state: MusicState; steps: number; muted: boolean; hidden: boolean; rms: number } {
  const p = player;
  if (!p) return { running: false, state: 'title', steps: 0, muted: false, hidden: false, rms: 0 };
  let rms = 0;
  try {
    if (!p.analyser) {
      p.analyser = p.ctx.createAnalyser();
      p.analyser.fftSize = 2048;
      p.bus.connect(p.analyser);
    }
    const data = new Float32Array(p.analyser.fftSize);
    p.analyser.getFloatTimeDomainData(data);
    rms = Math.sqrt(data.reduce((s, v) => s + v * v, 0) / data.length);
  } catch {
    rms = 0;
  }
  return { running: p.timer !== null, state: p.state, steps: p.steps, muted: p.muted, hidden: p.hidden, rms };
}
