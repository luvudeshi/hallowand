import type { MotionFrame } from '../types';
import { highPassStep, type HighPassState } from './high-pass';
import { INITIAL_THROTTLE, throttleStep, type ThrottleState } from './throttle';
import { upVector, type Vec3 } from './up-vector';

/**
 * Pure frame builder behind `readMotion`. The DOM glue feeds it samples and gets
 * `MotionFrame`s back, so everything here runs (and is tested) in Node.
 */

/** Same shape as the browser's DeviceMotionEventAcceleration. */
export interface Vec3Reading {
  x: number | null;
  y: number | null;
  z: number | null;
}

export interface MotionSample {
  /** ms, phone clock. */
  t: number;
  acceleration: Vec3Reading | null;
  accelerationIncludingGravity: Vec3Reading | null;
}

export interface OrientationSample {
  /** ms, phone clock. */
  t: number;
  alpha: number | null;
  beta: number | null;
  gamma: number | null;
}

export interface AssemblerState {
  /** The `seq` the next emitted frame gets. */
  readonly seq: number;
  /** Latest acceleration. In the fallback path only `[magnitude, 0, 0]` is meaningful. */
  readonly accel: Vec3;
  /** Time of that acceleration sample, or null if none yet. */
  readonly accelT: number | null;
  readonly highPass: HighPassState | null;
  readonly throttle: ThrottleState;
}

/** Motion is capped at 60 frames per second. */
export const FRAME_INTERVAL_MS = 1000 / 60;

/** Acceleration older than this is reported as zero, so a stalled sensor cannot repeat a spike. */
export const ACCEL_STALE_MS = 250;

export function initialAssembler(): AssemblerState {
  return { seq: 0, accel: [0, 0, 0], accelT: null, highPass: null, throttle: INITIAL_THROTTLE };
}

function finiteVec(r: Vec3Reading | null): Vec3 | null {
  if (r === null) return null;
  const { x, y, z } = r;
  if (typeof x !== 'number' || typeof y !== 'number' || typeof z !== 'number') return null;
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) return null;
  return [x, y, z];
}

/** Take in a `devicemotion` sample. */
export function applyMotion(state: AssemblerState, s: MotionSample): AssemblerState {
  const direct = finiteVec(s.acceleration);
  if (direct !== null) return { ...state, accel: direct, accelT: s.t };

  // sensors.md rule 3: some phones give no gravity-free acceleration. Take the one
  // with gravity, high-pass it, and keep only the magnitude (the sign differs per platform).
  const withGravity = finiteVec(s.accelerationIncludingGravity);
  if (withGravity !== null) {
    const [highPass, out] = highPassStep(state.highPass, withGravity, s.t);
    return { ...state, highPass, accel: [Math.hypot(out[0], out[1], out[2]), 0, 0], accelT: s.t };
  }
  return state;
}

/** Take in a `deviceorientation` sample. Returns a frame unless it is unusable or throttled away. */
export function applyOrientation(state: AssemblerState, s: OrientationSample): [AssemblerState, MotionFrame | null] {
  const { beta, gamma } = s;
  if (typeof beta !== 'number' || typeof gamma !== 'number') return [state, null];
  if (!Number.isFinite(beta) || !Number.isFinite(gamma)) return [state, null];
  const alpha = typeof s.alpha === 'number' && Number.isFinite(s.alpha) ? s.alpha : 0;

  const [throttle, emit] = throttleStep(state.throttle, s.t, FRAME_INTERVAL_MS);
  if (!emit) return [state, null];

  const fresh = state.accelT !== null && s.t - state.accelT <= ACCEL_STALE_MS;
  const [ax, ay, az] = fresh ? state.accel : [0, 0, 0];
  const frame: MotionFrame = { seq: state.seq, t: s.t, alpha, beta, gamma, ax, ay, az, up: upVector(beta, gamma) };
  return [{ ...state, seq: state.seq + 1, throttle }, frame];
}
