import { toRadians } from '../filters/angle';

export type Vec3 = [number, number, number];

/**
 * Unit "up" vector in device coordinates (x = right edge in portrait, y = top edge,
 * z = out of the screen), from W3C beta and gamma in degrees.
 * Derived from orientation only, never from acceleration (see sensors.md).
 */
export function upVector(betaDeg: number, gammaDeg: number): Vec3 {
  const b = toRadians(betaDeg);
  const g = toRadians(gammaDeg);
  return [-Math.cos(b) * Math.sin(g), Math.sin(b), Math.cos(b) * Math.cos(g)];
}
