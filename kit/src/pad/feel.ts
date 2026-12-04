// What the pad shows of the hand that holds it: how far it leans, where it drifts, when
// it is shaken. Pure. It is worked out from the same motion frames that go to the screen
// and it adds nothing to the wire. It is a sign that the page feels the hand; the real
// steering and pointing are done on the screen side.
// Spec: .kiro/specs/kit-pad/ (requirement 14).

import { DEFAULT_TUNING } from '../types';
import type { MotionFrame, PadLayout } from '../types';
import type { Side } from './geometry';
import { freshShakeState, rightAxis, shakeStep, tiltAngles, type ShakeState } from './kit-adapter';

export interface Feel {
  /** -1..1, + = right side lower. */
  steer: number;
  /** -1..1, + = pointing further right. */
  aimX: number;
  /** -1..1, + = pointing lower. */
  aimY: number;
  /** Counts shakes. The view jolts when it rises. */
  jolts: number;
}

export interface FeelState {
  readonly feel: Feel;
  /** The yaw and pitch the wisp rests at. They follow the phone slowly. Null before the first frame. */
  readonly rest: { readonly alpha: number; readonly beta: number } | null;
  readonly shake: ShakeState;
}

export const AT_REST: Feel = Object.freeze({ steer: 0, aimX: 0, aimY: 0, jolts: 0 });

/** Share of the way to the new reading taken per frame. Takes the tremble out of a hand. */
const SMOOTH = 0.3;
/** Share of the way the resting pose moves toward the phone per frame, so the wisp settles. */
const SETTLE = 0.02;

export function freshFeel(): FeelState {
  return { feel: AT_REST, rest: null, shake: freshShakeState() };
}

function unit(value: number): number {
  return Number.isFinite(value) ? Math.min(1, Math.max(-1, value)) : 0;
}

/** Degrees from `from` to `to`, the short way round, within -180..180. */
function turn(to: number, from: number): number {
  const d = (((to - from) % 360) + 540) % 360;
  return d - 180;
}

function toward(now: number, target: number, share: number): number {
  return unit(now + (unit(target) - now) * share);
}

/** One frame in, one Feel out. Never throws; a frame with unusable numbers changes nothing it cannot read. */
export function feelStep(
  state: FeelState,
  frame: MotionFrame,
  layout: Pick<PadLayout, 'orientation'>,
  side: Side,
): [FeelState, Feel] {
  let { steer, aimX, aimY, jolts } = state.feel;
  let rest = state.rest;

  const up = frame.up;
  if (Array.isArray(up) && up.length === 3 && up.every(Number.isFinite)) {
    const angles = tiltAngles(up, rightAxis(layout.orientation, side));
    steer = toward(steer, angles.steer / DEFAULT_TUNING.steerMaxDeg, SMOOTH);
  }

  const { alpha, beta } = frame;
  if (Number.isFinite(alpha) && Number.isFinite(beta)) {
    const at = rest ?? { alpha, beta };
    const dYaw = turn(alpha, at.alpha); // + = pointing further left
    const dPitch = beta - at.beta; // + = pointing higher
    aimX = toward(aimX, -dYaw / DEFAULT_TUNING.pointYawDeg, SMOOTH);
    aimY = toward(aimY, -dPitch / DEFAULT_TUNING.pointPitchDeg, SMOOTH);
    rest = { alpha: at.alpha + dYaw * SETTLE, beta: at.beta + dPitch * SETTLE };
    if (!Number.isFinite(rest.alpha) || !Number.isFinite(rest.beta)) rest = null;
  }

  const [shake, shaken] = shakeStep(state.shake, frame, DEFAULT_TUNING);
  if (shaken !== null) jolts += 1;

  const feel: Feel = { steer, aimX, aimY, jolts };
  return [{ feel, rest, shake }, feel];
}

/** For ?demo= on a desktop: a mouse position (0..1 each way) as a gentle feel. */
export function feelFromPointer(x: number, y: number, jolts: number): Feel {
  const at = (v: number): number => unit((Number.isFinite(v) ? v : 0.5) * 2 - 1);
  return { steer: at(x) * 0.8, aimX: at(x) * 0.8, aimY: at(y) * 0.8, jolts: Number.isFinite(jolts) ? jolts : 0 };
}
