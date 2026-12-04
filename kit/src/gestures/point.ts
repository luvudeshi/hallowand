import { clamp } from '../filters/clamp';
import { wrap180 } from '../filters/angle';
import { oneEuroStep, smoothingToParams, type OneEuroState } from '../filters/one-euro';
import type { MotionFrame, PadEvents, Tuning } from '../types';

/**
 * Point recogniser. Formulas and signs: .kiro/steering/sensors.md, "Point".
 * Depends only on alpha (yaw) and beta (pitch). Wrist roll (gamma) cannot move the dot.
 */

export interface PointState {
  /** Pose that maps to the centre of the screen. Null = take the first frame's pose. */
  readonly zero: { readonly alpha: number; readonly beta: number } | null;
  readonly fx: OneEuroState | null;
  readonly fy: OneEuroState | null;
}

export function freshPointState(): PointState {
  return { zero: null, fx: null, fy: null };
}

export function pointStep(
  state: PointState,
  frame: MotionFrame,
  tuning: Tuning,
): [PointState, PadEvents['point'] | null] {
  const { alpha, beta, t } = frame;
  if (!Number.isFinite(alpha) || !Number.isFinite(beta) || !Number.isFinite(t)) return [state, null];

  const zero = state.zero ?? { alpha, beta };
  const dYaw = wrap180(alpha - zero.alpha); // + = pointing further left
  const dPitch = beta - zero.beta; // + = pointing higher
  const rawX = 0.5 - dYaw / (2 * tuning.pointYawDeg);
  const rawY = 0.5 - dPitch / (2 * tuning.pointPitchDeg);
  if (!Number.isFinite(rawX) || !Number.isFinite(rawY)) return [state, null];

  const onScreen = rawX >= 0 && rawX <= 1 && rawY >= 0 && rawY <= 1;
  const params = smoothingToParams(tuning.smoothing);
  const [fx, x] = oneEuroStep(state.fx, clamp(rawX, 0, 1), t, params);
  const [fy, y] = oneEuroStep(state.fy, clamp(rawY, 0, 1), t, params);
  return [{ zero, fx, fy }, { x, y, onScreen, t }];
}
