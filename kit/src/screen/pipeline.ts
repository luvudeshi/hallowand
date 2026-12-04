// One accepted MotionFrame in, gesture events out. Pure: no DOM, no timers.
// The real phone and the ghost phone both end up here.
// Spec: .kiro/specs/kit-screen/ (requirement 5; properties 2 and 3).

import type { MotionFrame, PadEvents, PadLayout, Tuning } from '../types';
import {
  calibrate,
  freshPointState,
  freshShakeState,
  neutralTilt,
  pointStep,
  shakeStep,
  tiltStep,
  type PointState,
  type ShakeState,
  type TiltState,
} from './deps';

export type GestureEvent =
  | { event: 'tilt'; payload: PadEvents['tilt'] }
  | { event: 'point'; payload: PadEvents['point'] }
  | { event: 'shake'; payload: PadEvents['shake'] };

export interface PipelineState {
  /** False until a frame has set the neutral pose. The next frame then does. */
  readonly calibrated: boolean;
  readonly tilt: TiltState;
  readonly point: PointState;
  readonly shake: ShakeState;
}

export function freshPipeline(layout: Pick<PadLayout, 'orientation'>): PipelineState {
  return { calibrated: false, tilt: neutralTilt(layout), point: freshPointState(), shake: freshShakeState() };
}

/** Make `frame` the neutral pose for tilt and point. Shake keeps its cooldown. */
export function calibratePipeline(
  state: PipelineState,
  frame: MotionFrame,
  layout: Pick<PadLayout, 'orientation'>,
): PipelineState {
  const { tilt, point } = calibrate(frame, layout);
  return { calibrated: true, tilt, point, shake: state.shake };
}

/** Ask for a fresh calibration on the next frame. */
export function uncalibrate(state: PipelineState): PipelineState {
  return state.calibrated ? { ...state, calibrated: false } : state;
}

// The recognisers already promise these ranges. Clamping again here means the
// contract holds for apps even if a recogniser is wrong, and NaN never gets out.
function unit(v: number, lo: number): number {
  return v >= lo ? (v <= 1 ? v : 1) : v < lo ? lo : 0;
}

export function pipelineStep(
  state: PipelineState,
  frame: MotionFrame,
  layout: PadLayout,
  tuning: Tuning,
): [PipelineState, GestureEvent[]] {
  const start = state.calibrated ? state : calibratePipeline(state, frame, layout);
  let { tilt, point, shake } = start;
  const events: GestureEvent[] = [];

  if (layout.gestures.includes('tilt')) {
    const [next, event] = tiltStep(tilt, frame, tuning);
    tilt = next;
    if (event) {
      events.push({ event: 'tilt', payload: { steer: unit(event.steer, -1), pitch: unit(event.pitch, -1), t: event.t } });
    }
  }
  if (layout.gestures.includes('point')) {
    const [next, event] = pointStep(point, frame, tuning);
    point = next;
    if (event) {
      events.push({
        event: 'point',
        payload: { x: unit(event.x, 0), y: unit(event.y, 0), onScreen: event.onScreen === true, t: event.t },
      });
    }
  }
  if (layout.gestures.includes('shake')) {
    const [next, event] = shakeStep(shake, frame, tuning);
    shake = next;
    if (event) events.push({ event: 'shake', payload: { strength: unit(event.strength, 0), t: event.t } });
  }

  return [{ calibrated: true, tilt, point, shake }, events];
}
