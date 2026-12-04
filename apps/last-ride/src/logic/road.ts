import { CURVE_MAX, CURVE_RAMP, CURVE_WAVELENGTH, LANE_WIDTH } from './constants';
import { hash01 } from './rng';

function smoothstep(f: number): number {
  return f * f * (3 - 2 * f);
}

/**
 * Road curvature at `distance` metres: -CURVE_MAX..CURVE_MAX, positive = bends right.
 * A pure function of the seed. Value noise on a lattice CURVE_WAVELENGTH apart,
 * blended with smoothstep, faded in over the first CURVE_RAMP metres.
 */
export function curvatureAt(seed: number, distance: number, curveScale = 1): number {
  if (!(distance > 0) || !(curveScale > 0)) return 0;
  const scale = Math.min(1, curveScale);
  const cell = Math.floor(distance / CURVE_WAVELENGTH);
  const f = distance / CURVE_WAVELENGTH - cell;
  const a = hash01(seed, cell) * 2 - 1;
  const b = hash01(seed, cell + 1) * 2 - 1;
  const noise = a + (b - a) * smoothstep(f);
  const ramp = Math.min(1, distance / CURVE_RAMP);
  const c = noise * ramp * CURVE_MAX * scale;
  return c === 0 ? 0 : Math.max(-CURVE_MAX, Math.min(CURVE_MAX, c));
}

/** Which lane (0 left, 1 centre, 2 right) the lateral position `x` is nearest to. */
export function laneIndexOf(x: number): 0 | 1 | 2 {
  const lane = Math.round(x / LANE_WIDTH) + 1;
  return lane <= 0 ? 0 : lane >= 2 ? 2 : 1;
}
