import { GHOST_LIMIT, HEARSE_HALF_LENGTH, HEARSE_HALF_WIDTH } from './constants';
import type { Obstacle, ObstacleKind } from './types';

export interface ObstacleSpec {
  readonly halfWidth: number;
  readonly halfDepth: number;
  readonly weight: number; // chance of this kind in a slot; weights sum to 1
  readonly hazard: boolean; // false = pickup
}

export const OBSTACLE_KINDS: readonly ObstacleKind[] = ['pumpkin', 'headstone', 'ghost', 'lantern'];

export const OBSTACLE_SPECS: Readonly<Record<ObstacleKind, ObstacleSpec>> = {
  pumpkin: { halfWidth: 0.7, halfDepth: 0.7, weight: 0.35, hazard: true },
  headstone: { halfWidth: 0.8, halfDepth: 0.5, weight: 0.25, hazard: true },
  ghost: { halfWidth: 0.8, halfDepth: 0.6, weight: 0.15, hazard: true },
  lantern: { halfWidth: 1.0, halfDepth: 1.0, weight: 0.25, hazard: false },
};

/** Move a ghost sideways for `dt` seconds, bouncing off ±GHOST_LIMIT. Other kinds are returned as is. */
export function driftGhost(o: Obstacle, dt: number): Obstacle {
  if (o.kind !== 'ghost' || o.vx === 0) return o;
  let x = o.x + o.vx * dt;
  let vx = o.vx;
  if (x > GHOST_LIMIT) {
    x = 2 * GHOST_LIMIT - x;
    vx = -vx;
  } else if (x < -GHOST_LIMIT) {
    x = -2 * GHOST_LIMIT - x;
    vx = -vx;
  }
  x = Math.max(-GHOST_LIMIT, Math.min(GHOST_LIMIT, x));
  return { ...o, x, vx };
}

/**
 * Does the hearse, at lateral position `x` after moving from `fromDistance` to `toDistance`,
 * touch the obstacle? The test covers the whole stretch driven, so a long step cannot skip it.
 */
export function overlaps(o: Obstacle, x: number, fromDistance: number, toDistance: number): boolean {
  const spec = OBSTACLE_SPECS[o.kind];
  if (o.z + spec.halfDepth < fromDistance - HEARSE_HALF_LENGTH) return false;
  if (o.z - spec.halfDepth > toDistance + HEARSE_HALF_LENGTH) return false;
  return Math.abs(o.x - x) < spec.halfWidth + HEARSE_HALF_WIDTH;
}
