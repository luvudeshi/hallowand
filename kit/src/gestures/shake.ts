import { clamp } from '../filters/clamp';
import type { MotionFrame, PadEvents, Tuning } from '../types';

/** Shake recogniser. Rule: .kiro/steering/sensors.md, "Shake". */

export interface ShakeState {
  /** Frame time of the last emitted shake, or null if none yet. */
  readonly lastT: number | null;
}

/** At most one shake event per this many ms of frame time. */
export const SHAKE_COOLDOWN_MS = 400;

export function freshShakeState(): ShakeState {
  return { lastT: null };
}

export function shakeStep(
  state: ShakeState,
  frame: MotionFrame,
  tuning: Tuning,
): [ShakeState, PadEvents['shake'] | null] {
  const { ax, ay, az, t } = frame;
  if (!Number.isFinite(ax) || !Number.isFinite(ay) || !Number.isFinite(az) || !Number.isFinite(t)) {
    return [state, null];
  }
  const magnitude = Math.hypot(ax, ay, az);
  const strength = clamp((magnitude - tuning.shakeThreshold) / tuning.shakeThreshold, 0, 1);
  if (!(strength > 0)) return [state, null];

  // `t < lastT` means the phone clock restarted: treat the cooldown as over.
  const coolingDown = state.lastT !== null && t >= state.lastT && t - state.lastT < SHAKE_COOLDOWN_MS;
  if (coolingDown) return [state, null];
  return [{ lastT: t }, { strength, t }];
}
