import { clamp } from './clamp';

/** One-euro filter (Casiez et al. 2012) as a pure step function. */

export interface OneEuroParams {
  /** Cutoff at rest, Hz. Lower = smoother and laggier. */
  minCutoff: number;
  /** How much the cutoff rises with speed, Hz per (unit/s). */
  beta: number;
  /** Cutoff for the speed estimate, Hz. */
  dCutoff: number;
}

export interface OneEuroState {
  /** Last output. */
  readonly x: number;
  /** Filtered speed, units per second. */
  readonly dx: number;
  /** Time of the last sample, ms. */
  readonly t: number;
}

const MIN_DT_SEC = 0.001;

function alpha(cutoffHz: number, dtSec: number): number {
  const tau = 1 / (2 * Math.PI * cutoffHz);
  return 1 / (1 + tau / dtSec);
}

/**
 * Feed one sample. `state` is null before the first sample; the first sample is
 * returned unchanged. `params` null means pass through (smoothing 0).
 *
 * The output is a convex combination of the previous output and the new input,
 * so it never leaves the range of the inputs seen so far.
 */
export function oneEuroStep(
  state: OneEuroState | null,
  x: number,
  t: number,
  params: OneEuroParams | null,
): [OneEuroState, number] {
  if (state === null || params === null) return [{ x, dx: 0, t }, x];

  const dt = Math.max((t - state.t) / 1000, MIN_DT_SEC);
  const dxRaw = (x - state.x) / dt;
  const dx = state.dx + alpha(params.dCutoff, dt) * (dxRaw - state.dx);
  const cutoff = params.minCutoff + params.beta * Math.abs(dx);
  const y = state.x + alpha(cutoff, dt) * (x - state.x);
  // The maths already keeps y in range; this removes the last ulp of rounding error.
  const out = clamp(y, Math.min(state.x, x), Math.max(state.x, x));
  return [{ x: out, dx, t }, out];
}

/**
 * Map the public `smoothing` tuning (0 = raw, 1 = heavy) to filter parameters.
 * Returns null for 0 so the caller passes samples through untouched.
 * The constants are starting values from paper and need tuning on a phone.
 */
export function smoothingToParams(smoothing: number): OneEuroParams | null {
  if (!(smoothing > 0)) return null;
  const s = Math.min(smoothing, 1);
  return { minCutoff: 0.5 * 20 ** (1 - s), beta: 4 * (1 - s), dCutoff: 1 };
}
