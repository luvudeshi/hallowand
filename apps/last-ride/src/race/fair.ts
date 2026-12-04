// Fair play for a first race. The wrapped game is an endless runner that ends after three
// hits. A race has to be finished, so the race layer decides three things itself:
// how crowded the road is, how long the kart is safe after a hit, and how candles come back.
// Pure functions over plain data.

import { CLEAR_START, HAZARD_GAP, HAZARD_LANE_GAP, KERB_MARGIN } from './constants';
import type { FieldState } from './types';
import { HEARSE_HALF_WIDTH, LANE_WIDTH, LATERAL_SPEED, ROAD_HALF_WIDTH } from './wrapped';
import type { Obstacle } from './wrapped';

/** Nothing kept yet: far enough back that the first hazard passes both gap rules. */
export const EMPTY_FIELD: FieldState = {
  lastZ: -HAZARD_LANE_GAP,
  laneZ: [-HAZARD_LANE_GAP, -HAZARD_LANE_GAP, -HAZARD_LANE_GAP],
};

/** The furthest the kart's centre may sit from the road centre and still be on the road. */
export const KERB_X = ROAD_HALF_WIDTH - HEARSE_HALF_WIDTH - KERB_MARGIN;

/**
 * The kerb. Trim a steer so it cannot carry the kart off the road in a step of `dt` seconds.
 * `bend` is the sideways push of the road's bend in m/s (the game subtracts it from the steer).
 * Steering back towards the centre is never trimmed.
 */
export function kerbSteer(steer: number, x: number, bend: number, dt: number): number {
  if (!(dt > 0)) return steer;
  const hi = ((KERB_X - x) / dt + bend) / LATERAL_SPEED;
  const lo = ((-KERB_X - x) / dt + bend) / LATERAL_SPEED;
  const upper = Math.max(-1, Math.min(1, hi));
  const lower = Math.min(1, Math.max(-1, lo));
  return Math.max(lower, Math.min(upper, steer));
}

function laneOf(x: number): 0 | 1 | 2 {
  const lane = Math.round(x / LANE_WIDTH) + 1;
  return lane <= 0 ? 0 : lane >= 2 ? 2 : 1;
}

/**
 * Thin the hazards the game has just placed (ids from `fromId` up). Lanterns always stay.
 * A hazard stays only when:
 * - it is past the clear start of the race,
 * - it is at least HAZARD_GAP metres after the last hazard kept, and
 * - it is at least HAZARD_LANE_GAP metres after the last hazard kept in its lane.
 * A ghost wanders, so it counts for every lane.
 */
export function thinField(
  obstacles: readonly Obstacle[],
  fromId: number,
  field: FieldState,
): { obstacles: readonly Obstacle[]; field: FieldState } {
  if (!obstacles.some((o) => o.id >= fromId)) return { obstacles, field };
  let lastZ = field.lastZ;
  const laneZ: [number, number, number] = [field.laneZ[0], field.laneZ[1], field.laneZ[2]];
  const kept: Obstacle[] = [];
  for (const o of obstacles) {
    if (o.id < fromId || o.kind === 'lantern') {
      kept.push(o);
      continue;
    }
    const ghost = o.kind === 'ghost';
    const lane = laneOf(o.x);
    const laneLast = ghost ? Math.max(laneZ[0], laneZ[1], laneZ[2]) : laneZ[lane];
    if (o.z < CLEAR_START || o.z - lastZ < HAZARD_GAP || o.z - laneLast < HAZARD_LANE_GAP) continue;
    kept.push(o);
    lastZ = o.z;
    if (ghost) laneZ.fill(o.z);
    else laneZ[lane] = o.z;
  }
  return { obstacles: kept, field: { lastZ, laneZ } };
}
