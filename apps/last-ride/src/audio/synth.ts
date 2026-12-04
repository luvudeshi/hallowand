// Every sound in Last Ride, made with Web Audio oscillators and noise. No
// recordings. Nothing is created until wake() is called from a key press, a
// pointer press or a pad press, so the page is silent until the player acts.
// If Web Audio is missing or fails, every method quietly does nothing.

import { chimeHz, engineHz, engineLevel } from './tones';

const MUTE_KEY = 'planchette.last-ride.muted';
const MASTER_LEVEL = 0.7;

/** The events the synth has a sound for. Anything else is ignored. */
export type Sound =
  | { readonly type: 'hit' }
  | { readonly type: 'lantern'; readonly lanterns: number }
  | { readonly type: 'offroad' }
  | { readonly type: 'gameover' }
  | { readonly type: 'countdown'; readonly count: number }
  | { readonly type: 'go' }
  | { readonly type: 'overtake' }
  | { readonly type: 'overtaken' }
  | { readonly type: 'drift-start' }
  | { readonly type: 'charge'; readonly tier: number }
  | { readonly type: 'bump' }
  | { readonly type: 'boost'; readonly tier: number }
  | { readonly type: 'lap'; readonly lap: number }
  | { readonly type: 'candle' }
  | { readonly type: 'finish'; readonly place: number; readonly time: number };

export interface Synth {
  /** Start the audio engine. Call from a user gesture; safe to call again. */
  wake(): void;
  readonly muted: boolean;
  setMuted(muted: boolean): void;
  /** Keep the engine note in step with the kart. `on` false fades it out. */
  engine(speed: number, topSpeed: number, gas: boolean, on: boolean): void;
  play(sound: Sound): void;
}

function readMuted(): boolean {
  try {
    return window.localStorage.getItem(MUTE_KEY) === '1';
  } catch {
    return false;
  }
}

function writeMuted(muted: boolean): void {
  try {
    window.localStorage.setItem(MUTE_KEY, muted ? '1' : '0');
  } catch {
    // Storage can be blocked; the choice then lasts for this visit only.
  }
}

interface Engine {
  low: OscillatorNode;
  high: OscillatorNode;
  sub: OscillatorNode;
  filter: BiquadFilterNode;
  gain: GainNode;
}

export function createSynth(): Synth {
  let ctx: AudioContext | null = null;
  let master: GainNode | null = null;
  let engine: Engine | null = null;
  let hiss: AudioBuffer | null = null;
  let muted = readMuted();

  function build(): void {
    const Maker = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Maker) return;
    const made = new Maker();
    const out = made.createGain();
    out.gain.value = muted ? 0 : MASTER_LEVEL;
    out.connect(made.destination);

    // One second of noise, shared by every thud and whoosh.
    const buffer = made.createBuffer(1, made.sampleRate, made.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;

    const filter = made.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 320;
    filter.Q.value = 1.2;
    const gain = made.createGain();
    gain.gain.value = 0;
    filter.connect(gain);
    gain.connect(out);
    const voice = (type: OscillatorType, detune: number): OscillatorNode => {
      const osc = made.createOscillator();
      osc.type = type;
      osc.frequency.value = 50;
      osc.detune.value = detune;
      osc.connect(filter);
      osc.start();
      return osc;
    };
    engine = { low: voice('sawtooth', -6), high: voice('sawtooth', 9), sub: voice('square', 0), filter, gain };
    ctx = made;
    master = out;
    hiss = buffer;
  }

  function wake(): void {
    try {
      if (!ctx) build();
      if (ctx && ctx.state === 'suspended') void ctx.resume().catch(() => undefined);
    } catch {
      ctx = null;
      master = null;
      engine = null;
    }
  }

  /** A single note: quick attack, long fall, optional glide to `endHz`. */
  function tone(hz: number, delay: number, seconds: number, peak: number, type: OscillatorType = 'sine', endHz = hz): void {
    if (!ctx || !master) return;
    const start = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, hz), start);
    if (endHz !== hz) osc.frequency.exponentialRampToValueAtTime(Math.max(20, endHz), start + seconds);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(peak, start + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + seconds);
    osc.connect(gain);
    gain.connect(master);
    osc.start(start);
    osc.stop(start + seconds + 0.05);
  }

  /** A burst of filtered noise, optionally sweeping the filter to `endHz`. */
  function noise(hz: number, delay: number, seconds: number, peak: number, kind: BiquadFilterType, endHz = hz): void {
    if (!ctx || !master || !hiss) return;
    const start = ctx.currentTime + delay;
    const source = ctx.createBufferSource();
    source.buffer = hiss;
    source.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = kind;
    filter.Q.value = 0.9;
    filter.frequency.setValueAtTime(Math.max(20, hz), start);
    if (endHz !== hz) filter.frequency.exponentialRampToValueAtTime(Math.max(20, endHz), start + seconds);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(peak, start + Math.min(0.04, seconds / 3));
    gain.gain.exponentialRampToValueAtTime(0.0001, start + seconds);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(master);
    source.start(start);
    source.stop(start + seconds + 0.05);
  }

  function sound(s: Sound): void {
    switch (s.type) {
      case 'hit':
        tone(150, 0, 0.28, 0.5, 'sine', 42);
        noise(900, 0, 0.2, 0.32, 'lowpass');
        break;
      case 'lantern': {
        const hz = chimeHz(s.lanterns);
        tone(hz, 0, 0.6, 0.2);
        tone(hz * 2, 0, 0.4, 0.07);
        tone(hz * 3.01, 0, 0.25, 0.035);
        break;
      }
      case 'candle': // a candle relights: two soft rising notes
        tone(523.25, 0, 0.35, 0.1);
        tone(783.99, 0.12, 0.45, 0.08);
        break;
      case 'offroad':
        noise(180, 0, 0.3, 0.16, 'bandpass');
        break;
      case 'gameover':
        [196, 146.83, 98].forEach((hz, i) => {
          tone(hz, i * 0.45, 1.7, 0.26);
          tone(hz * 2.01, i * 0.45, 1.1, 0.06, 'triangle');
        });
        break;
      case 'countdown':
        tone(440, 0, 0.16, 0.22, 'triangle');
        break;
      case 'go':
        tone(880, 0, 0.45, 0.24, 'triangle');
        tone(1320, 0, 0.3, 0.08);
        break;
      case 'overtake':
        tone(660, 0, 0.12, 0.1, 'triangle', 990);
        break;
      case 'overtaken':
        tone(520, 0, 0.14, 0.09, 'triangle', 390);
        break;
      case 'drift-start':
        noise(2400, 0, 0.22, 0.07, 'bandpass', 1500);
        break;
      case 'charge':
        // Each tier of the meter rings a step higher.
        tone(520 + 180 * Math.max(1, Math.min(3, Math.round(s.tier))), 0, 0.18, 0.09, 'triangle');
        break;
      case 'bump':
        tone(120, 0, 0.14, 0.26, 'sine', 70);
        noise(1400, 0, 0.08, 0.1, 'bandpass');
        break;
      case 'boost': {
        const tier = Math.max(1, Math.min(3, Math.round(s.tier)));
        noise(400, 0, 0.45 + 0.15 * tier, 0.16 + 0.05 * tier, 'bandpass', 1600 + 600 * tier);
        tone(180, 0, 0.4 + 0.1 * tier, 0.12 + 0.03 * tier, 'sawtooth', 320 + 110 * tier);
        break;
      }
      case 'lap':
        tone(783.99, 0, 0.7, 0.2);
        tone(1046.5, 0.16, 0.8, 0.2);
        break;
      case 'finish':
        [523.25, 659.25, 783.99, 1046.5].forEach((hz, i) => {
          tone(hz, i * 0.14, i === 3 ? 1.2 : 0.4, 0.2, 'triangle');
        });
        break;
    }
  }

  return {
    wake,
    get muted(): boolean {
      return muted;
    },
    setMuted(next: boolean): void {
      muted = next;
      writeMuted(next);
      if (ctx && master) master.gain.setTargetAtTime(next ? 0 : MASTER_LEVEL, ctx.currentTime, 0.03);
    },
    engine(speed: number, topSpeed: number, gas: boolean, on: boolean): void {
      if (!ctx || !engine) return;
      try {
        const now = ctx.currentTime;
        const hz = engineHz(speed, topSpeed);
        const level = on ? engineLevel(speed, topSpeed, gas) * 0.1 : 0;
        engine.low.frequency.setTargetAtTime(hz, now, 0.06);
        engine.high.frequency.setTargetAtTime(hz * 1.5, now, 0.06);
        engine.sub.frequency.setTargetAtTime(hz / 2, now, 0.06);
        engine.filter.frequency.setTargetAtTime(260 + hz * 6 + (gas ? 300 : 0), now, 0.08);
        engine.gain.gain.setTargetAtTime(level, now, 0.08);
      } catch {
        // A closed context cannot be driven; stay silent.
      }
    },
    play(s: Sound): void {
      if (!ctx || muted) return;
      try {
        sound(s);
      } catch {
        // One failed sound must never stop the race.
      }
    },
  };
}
