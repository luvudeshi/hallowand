// Drawing between two race steps. The race moves in fixed steps; a frame can
// fall between two of them, so positions are blended to keep motion smooth. Pure.

import { clamp, finite } from './ride';
import type { RideSnapshot } from './ride';

function lerp(a: number, b: number, t: number): number {
  return finite(a) + (finite(b) - finite(a)) * t;
}

/**
 * The snapshot to draw `t` (0..1) of the way from `prev` to `next`. Only positions
 * are blended; everything else is `next`. A new race (the distance went back)
 * is never blended.
 */
export function blendRide(prev: RideSnapshot, next: RideSnapshot, t: number): RideSnapshot {
  const k = clamp(finite(t, 1), 0, 1);
  if (k >= 1 || prev === next || prev.seed !== next.seed || next.distance < prev.distance) return next;
  return {
    ...next,
    distance: lerp(prev.distance, next.distance, k),
    x: lerp(prev.x, next.x, k),
    rivals: next.rivals.map((rival, i) => {
      const before = prev.rivals[i];
      if (!before || before.id !== rival.id) return rival;
      return { ...rival, z: lerp(before.z, rival.z, k), x: lerp(before.x, rival.x, k) };
    }),
  };
}
