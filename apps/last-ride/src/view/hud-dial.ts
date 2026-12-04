// The speed dial and the boost arc around it: angles only. Pure, no canvas.
// Angles are canvas angles: 0 points right and they grow clockwise.

import { clamp, finite } from './ride';

/** The dial opens at the bottom: it runs from lower left, over the top, to lower right. */
export const DIAL_START = Math.PI * 0.75;
export const DIAL_SWEEP = Math.PI * 1.5;
export const DIAL_END = DIAL_START + DIAL_SWEEP;
/** The top of the scale. A full boost at the top speed shows about 223 km/h. */
export const DIAL_TOP_KMH = 240;
export const POP_SECONDS = 0.45;
const ARC_GAP = 0.09; // radians between two boost tiers

/** 0..1 along the dial for a speed in metres per second. */
export function dialFraction(metresPerSecond: number, topKmh = DIAL_TOP_KMH): number {
  const top = Math.max(1, finite(topKmh, DIAL_TOP_KMH));
  return clamp((finite(metresPerSecond) * 3.6) / top, 0, 1);
}

/** The angle of the needle for a speed. Always inside the sweep. */
export function dialAngle(metresPerSecond: number, topKmh = DIAL_TOP_KMH): number {
  return DIAL_START + dialFraction(metresPerSecond, topKmh) * DIAL_SWEEP;
}

export interface BoostArc {
  readonly from: number; // where the tier starts
  readonly to: number; // where it ends
  readonly fill: number; // the filled part ends here, between `from` and `to`
  readonly lit: boolean; // the tier has been reached
}

/** Three arcs around the dial, one per boost tier, filled by the charge. */
export function boostArcs(charge: number, tier: number): BoostArc[] {
  const c = clamp(finite(charge), 0, 1);
  const reached = clamp(Math.round(finite(tier)), 0, 3);
  const span = (DIAL_SWEEP - 2 * ARC_GAP) / 3;
  return [0, 1, 2].map((i) => {
    const from = DIAL_START + i * (span + ARC_GAP);
    const part = clamp(c * 3 - i, 0, 1);
    return { from, to: from + span, fill: from + span * part, lit: reached > i };
  });
}

/** True when the boost is as full as it gets. */
export function boostFull(charge: number, tier: number): boolean {
  return finite(tier) >= 3 || finite(charge) >= 1;
}

/**
 * How large the place badge is drawn `age` seconds after the place changed:
 * it starts 22% larger and settles to exactly 1. With reduced motion it is always 1.
 */
export function popScale(age: number, reduced: boolean): number {
  if (reduced || !(age >= 0) || age >= POP_SECONDS) return 1;
  const left = 1 - age / POP_SECONDS;
  return 1 + 0.22 * left * left * left;
}

/** 1 just after the place changed, falling to 0 over `seconds`. Used for the still outline too. */
export function popGlow(age: number, seconds = 1.2): number {
  if (!(age >= 0) || !(seconds > 0) || age >= seconds) return 0;
  return 1 - age / seconds;
}
