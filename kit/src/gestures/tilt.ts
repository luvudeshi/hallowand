import { clamp } from '../filters/clamp';
import { toDegrees } from '../filters/angle';
import { shape } from '../filters/shape';
import type { MotionFrame, PadEvents, PadLayout, Tuning } from '../types';
import type { Vec3 } from '../sensors/up-vector';

/**
 * Tilt recogniser. Formulas and signs: .kiro/steering/sensors.md, "Tilt".
 * One formula covers turning an upright phone like a wheel and tipping a flat phone like a tray.
 */

export interface TiltState {
  /** Device axis that points to the user's right in the neutral pose. */
  readonly r: Vec3;
  /** Steer angle at the neutral pose, degrees. */
  readonly steerZero: number;
  /** Pitch angle at the neutral pose, degrees. */
  readonly pitchZero: number;
}

/**
 * The right axis `r` for a layout, given the x component of `up` at calibration.
 * Landscape with the top edge to the user's left has up[0] > 0.
 * Landscape with up[0] = 0 (nothing to go on) takes the top-left case.
 */
export function rightAxis(orientation: PadLayout['orientation'], upX: number): Vec3 {
  if (orientation === 'portrait') return [1, 0, 0];
  return upX < 0 ? [0, 1, 0] : [0, -1, 0];
}

/** Zero offsets and the default axis, for use before the first frame arrives. */
export function neutralTilt(layout: Pick<PadLayout, 'orientation'>): TiltState {
  return { r: rightAxis(layout.orientation, 0), steerZero: 0, pitchZero: 0 };
}

/** Un-zeroed angles in degrees: steer + = right side lower, pitch + = screen faces more upward. */
export function tiltAngles(up: Vec3, r: Vec3): { steer: number; pitch: number } {
  const dot = up[0] * r[0] + up[1] * r[1] + up[2] * r[2];
  return {
    steer: -toDegrees(Math.asin(clamp(dot, -1, 1))),
    pitch: toDegrees(Math.asin(clamp(up[2], -1, 1))),
  };
}

export function tiltStep(
  state: TiltState,
  frame: MotionFrame,
  tuning: Tuning,
): [TiltState, PadEvents['tilt'] | null] {
  if (!frame.up.every(Number.isFinite)) return [state, null];
  const angles = tiltAngles(frame.up, state.r);
  const steer = shape(angles.steer - state.steerZero, tuning.steerDeadDeg, tuning.steerMaxDeg);
  const pitch = shape(angles.pitch - state.pitchZero, tuning.steerDeadDeg, tuning.steerMaxDeg);
  return [state, { steer, pitch, t: frame.t }];
}
