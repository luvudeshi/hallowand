import type { Vec3 } from './up-vector';

export interface HighPassState {
  /** Slow estimate of the steady part (gravity). */
  readonly g: Vec3;
  /** Time of the last sample, ms. */
  readonly t: number;
}

export const HIGH_PASS_TAU_MS = 200;

/**
 * Remove the slowly changing part of a 3-axis signal. Used when a phone reports
 * no gravity-free `acceleration` and only `accelerationIncludingGravity`.
 * The first sample returns zero. A constant input decays to zero.
 */
export function highPassStep(
  state: HighPassState | null,
  v: Vec3,
  t: number,
  tauMs: number = HIGH_PASS_TAU_MS,
): [HighPassState, Vec3] {
  if (state === null) return [{ g: v, t }, [0, 0, 0]];
  const dt = Math.max(t - state.t, 0);
  const a = dt / (tauMs + dt);
  const g: Vec3 = [
    state.g[0] + a * (v[0] - state.g[0]),
    state.g[1] + a * (v[1] - state.g[1]),
    state.g[2] + a * (v[2] - state.g[2]),
  ];
  return [{ g, t }, [v[0] - g[0], v[1] - g[1], v[2] - g[2]]];
}
