import type { MotionFrame, PadLayout } from '../types';
import { freshPointState, type PointState } from './point';
import { neutralTilt, rightAxis, tiltAngles, type TiltState } from './tilt';

export interface Calibration {
  tilt: TiltState;
  point: PointState;
}

/**
 * Make the pose in `frame` neutral. This is what `Pad.recenter()` runs.
 *
 * - Tilt: stores the frame's steer and pitch angles as zero. For landscape layouts the
 *   right axis comes from the sign of up[0] (which way round the phone is held).
 * - Point: stores alpha and beta as zero and empties the smoothing filters, so the next
 *   dot is exactly at the centre instead of gliding there.
 *
 * A frame with non-finite numbers cannot be a pose: that part falls back to its
 * uncalibrated state (neutral tilt, or point zeroing itself on its first frame).
 */
export function calibrate(frame: MotionFrame, layout: Pick<PadLayout, 'orientation'>): Calibration {
  const upOk = frame.up.every(Number.isFinite);
  let tilt = neutralTilt(layout);
  if (upOk) {
    const r = rightAxis(layout.orientation, frame.up[0]);
    const angles = tiltAngles(frame.up, r);
    tilt = { r, steerZero: angles.steer, pitchZero: angles.pitch };
  }

  const point: PointState =
    Number.isFinite(frame.alpha) && Number.isFinite(frame.beta)
      ? { zero: { alpha: frame.alpha, beta: frame.beta }, fx: null, fy: null }
      : freshPointState();

  return { tilt, point };
}
