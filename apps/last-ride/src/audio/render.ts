// Offline renders of the music and the wail, for checking levels in a browser. Not imported by the game,
// so it is not in the build. Use from the console of the dev page:
//   const r = await import('/apps/last-ride/src/audio/render.ts');
//   r.measure(await r.renderMusic('race', 20));

import { playWail } from './ghost';
import { makeNoise, makeVoices } from './music';
import { MUSIC_LEVEL, STEP_SECONDS } from './score';
import type { MusicState } from './score';
import { wailShape } from './wail';

const RATE = 44100;
const MASTER_LEVEL = 0.7; // synth.ts

/** `seconds` of the loop in one state, at the music bus level, with no compressor. */
export async function renderMusic(state: MusicState, seconds = 20): Promise<AudioBuffer> {
  const ctx = new OfflineAudioContext(1, Math.ceil(seconds * RATE), RATE);
  const bus = ctx.createGain();
  bus.gain.value = MUSIC_LEVEL;
  bus.connect(ctx.destination);
  const voices = makeVoices(ctx, bus, makeNoise(ctx));
  voices.setLevels(state, 0, 0);
  const origin = 0.05;
  for (let k = 0; origin + k * STEP_SECONDS < seconds; k += 1) voices.step(k, origin + k * STEP_SECONDS, state);
  return ctx.startRendering();
}

/** One wail at the master level, with no compressor. `seed` picks the shape. */
export async function renderWail(seed = 0.5): Promise<AudioBuffer> {
  const ctx = new OfflineAudioContext(1, Math.ceil(1.2 * RATE), RATE);
  const master = ctx.createGain();
  master.gain.value = MASTER_LEVEL;
  master.connect(ctx.destination);
  let x = seed;
  const random = (): number => {
    x = (x * 9301 + 49297) % 233280 / 233280 + 0.0001;
    return x % 1;
  };
  playWail(ctx, master, makeNoise(ctx), wailShape(random), 0.02);
  return ctx.startRendering();
}

function fft(re: Float64Array, im: Float64Array): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i += 1) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j] ?? 0, re[i] ?? 0];
      [im[i], im[j]] = [im[j] ?? 0, im[i] ?? 0];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const a = (-2 * Math.PI) / len;
    for (let i = 0; i < n; i += len) {
      for (let k = 0; k < len / 2; k += 1) {
        const c = Math.cos(a * k);
        const s = Math.sin(a * k);
        const p = i + k;
        const q = p + len / 2;
        const tr = (re[q] ?? 0) * c - (im[q] ?? 0) * s;
        const ti = (re[q] ?? 0) * s + (im[q] ?? 0) * c;
        re[q] = (re[p] ?? 0) - tr;
        im[q] = (im[p] ?? 0) - ti;
        re[p] = (re[p] ?? 0) + tr;
        im[p] = (im[p] ?? 0) + ti;
      }
    }
  }
}

/** Peak, RMS and the share of energy in each octave band (by its low edge in Hz), strongest first. */
export function measure(buffer: AudioBuffer): { peak: number; rms: number; bands: { hz: number; share: number }[] } {
  const data = buffer.getChannelData(0);
  let peak = 0;
  let sum = 0;
  for (const v of data) {
    peak = Math.max(peak, Math.abs(v));
    sum += v * v;
  }
  const edges = [31, 62, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];
  const energy = edges.map(() => 0);
  const n = 8192;
  for (let start = 0; start + n <= data.length; start += n) {
    const re = new Float64Array(n);
    const im = new Float64Array(n);
    for (let i = 0; i < n; i += 1) re[i] = (data[start + i] ?? 0) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n));
    fft(re, im);
    for (let b = 1; b < n / 2; b += 1) {
      const f = (b * buffer.sampleRate) / n;
      let band = -1;
      edges.forEach((e, i) => {
        if (f >= e) band = i;
      });
      if (band >= 0) energy[band] = (energy[band] ?? 0) + (re[b] ?? 0) ** 2 + (im[b] ?? 0) ** 2;
    }
  }
  const total = energy.reduce((a, b) => a + b, 0) || 1;
  const bands = edges
    .map((hz, i) => ({ hz, share: Math.round(((energy[i] ?? 0) / total) * 1000) / 1000 }))
    .sort((a, b) => b.share - a.share);
  return { peak: Math.round(peak * 1000) / 1000, rms: Math.round(Math.sqrt(sum / data.length) * 10000) / 10000, bands };
}
