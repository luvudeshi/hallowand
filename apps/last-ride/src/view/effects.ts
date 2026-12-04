// Effect maths: shake, parallax, sparks, things crossing the sky. Pure.
// Every function takes `reduced` (prefers-reduced-motion) and stays still for it.

import { clamp, finite } from './ride';

export const SHAKE_MAX = 7; // CSS pixels, per axis
export const SHAKE_SECONDS = 0.4;

/** Screen shake offset. `strength` runs 1 -> 0 over SHAKE_SECONDS after a hit. */
export function shakeOffset(time: number, strength: number, reduced: boolean): { x: number; y: number } {
  if (reduced) return { x: 0, y: 0 };
  const s = clamp(finite(strength), 0, 1);
  if (s === 0) return { x: 0, y: 0 };
  const t = finite(time) % 1000; // wrapped, so a huge clock cannot overflow the sine
  return { x: Math.sin(t * 61) * SHAKE_MAX * s, y: Math.cos(t * 47) * SHAKE_MAX * 0.7 * s };
}

/** Spark colour for a boost tier: bone, then ember, then spectral. */
export function sparkTint(tier: number): 'bone' | 'ember' | 'spectral' {
  return tier >= 3 ? 'spectral' : tier >= 2 ? 'ember' : 'bone';
}

/** Move `current` towards `target`, closing `rate` of the gap per second. */
export function ease(current: number, target: number, rate: number, dt: number): number {
  const from = finite(current);
  const to = finite(target);
  const k = 1 - Math.exp(-Math.max(0, finite(rate)) * clamp(finite(dt), 0, 1));
  return from + (to - from) * k;
}

/** Horizontal offset of a tiled horizon layer, in 0 <= offset < tile. Zero for reduced motion. */
export function parallax(scroll: number, rate: number, tile: number, reduced: boolean): number {
  if (reduced || !(tile > 0) || !Number.isFinite(tile)) return 0;
  const raw = (finite(scroll) * finite(rate)) % tile;
  const wrapped = raw < 0 ? raw + tile : raw;
  return wrapped >= tile || !Number.isFinite(wrapped) ? 0 : wrapped;
}

export interface Bat {
  u: number; // 0..1 across the moon's box
  v: number; // 0..1 down the moon's box
  flap: number; // -1..1 wing position
  size: number; // 0.6..1.2
}

export interface SkyTraffic {
  bats: Bat[];
  witch: { u: number; v: number } | null; // 0..1 across the whole sky
}

const BAT_COUNT = 6;
const WITCH_EVERY = 38; // seconds between crossings
const WITCH_FLIGHT = 11; // seconds one crossing takes

/** Bats around the moon and, now and then, a witch crossing the sky. Still for reduced motion. */
export function skyTraffic(time: number, reduced: boolean): SkyTraffic {
  const t = reduced ? 0 : Math.max(0, finite(time)) % 86400;
  const bats: Bat[] = [];
  for (let i = 0; i < BAT_COUNT; i += 1) {
    const period = 9 + i * 2.3;
    const phase = i * 0.37;
    const along = (t / period + phase) % 1;
    bats.push({
      u: clamp(i % 2 === 0 ? along : 1 - along, 0, 1),
      v: clamp(0.5 + 0.34 * Math.sin(t * 0.6 + i * 1.9) + 0.06 * Math.sin(t * 2.3 + i), 0, 1),
      flap: reduced ? 0.4 : Math.sin(t * 13 + i * 2.1),
      size: 0.6 + (i % 3) * 0.3,
    });
  }
  if (reduced) return { bats, witch: null };
  const since = (t + WITCH_EVERY - 6) % WITCH_EVERY; // the first crossing starts six seconds in
  const witch = since < WITCH_FLIGHT ? { u: since / WITCH_FLIGHT, v: clamp(0.22 + 0.05 * Math.sin(since * 1.4), 0, 1) } : null;
  return { bats, witch };
}

/** Opacity of the boost glow: eases in and out, the same for reduced motion. */
export function boostGlow(current: number, boosting: boolean, dt: number): number {
  return clamp(ease(current, boosting ? 1 : 0, boosting ? 10 : 4, dt), 0, 1);
}
