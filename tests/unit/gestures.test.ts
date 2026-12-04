import { describe, expect, it } from 'vitest';
import { DEFAULT_TUNING, type MotionFrame, type Tuning } from '../../kit/src/types';
import { upVector } from '../../kit/src/sensors/up-vector';
import { neutralTilt, rightAxis, tiltAngles, tiltStep, type TiltState } from '../../kit/src/gestures/tilt';

/** A frame at the given pose. `up` always comes from upVector so tests cannot drift from the formula. */
export function frame(pose: Partial<MotionFrame> & { beta?: number; gamma?: number } = {}): MotionFrame {
  const beta = pose.beta ?? 0;
  const gamma = pose.gamma ?? 0;
  return {
    seq: 0,
    t: 0,
    alpha: 0,
    ax: 0,
    ay: 0,
    az: 0,
    ...pose,
    beta,
    gamma,
    up: pose.up ?? upVector(beta, gamma),
  };
}

const T: Tuning = DEFAULT_TUNING;

describe('tilt', () => {
  it('picks r from the layout and the sign of up[0]', () => {
    expect(rightAxis('portrait', 0.7)).toEqual([1, 0, 0]);
    expect(rightAxis('portrait', -0.7)).toEqual([1, 0, 0]);
    expect(rightAxis('landscape', 0.7)).toEqual([0, -1, 0]);
    expect(rightAxis('landscape', -0.7)).toEqual([0, 1, 0]);
    expect(rightAxis('landscape', 0)).toEqual([0, -1, 0]);
    expect(neutralTilt({ orientation: 'portrait' })).toEqual({ r: [1, 0, 0], steerZero: 0, pitchZero: 0 });
    expect(neutralTilt({ orientation: 'landscape' }).r).toEqual([0, -1, 0]);
  });

  it('flat phone, right side lowered, steers right (portrait)', () => {
    // A flat phone has up[2] = 1, i.e. pitch angle 90. Calibrated flat, pitch reads 0.
    const state: TiltState = { r: [1, 0, 0], steerZero: 0, pitchZero: 90 };
    const [, ev] = tiltStep(state, frame({ gamma: 20, t: 123 }), T);
    expect(ev?.t).toBe(123);
    expect(ev?.steer).toBeCloseTo((20 - 2) / (40 - 2), 9);
    // pitchAngle = asin(up[2]) measures the screen's lean from level in any direction,
    // so rolling the phone also lowers it. This coupling is in sensors.md as written.
    expect(ev?.pitch).toBeCloseTo((70 - 90 + 2) / 38, 9);
    const [, left] = tiltStep(state, frame({ gamma: -20 }), T);
    expect(left?.steer).toBeCloseTo(-(20 - 2) / (40 - 2), 9);
  });

  it('saturates at +-1', () => {
    const state = neutralTilt({ orientation: 'portrait' });
    expect(tiltStep(state, frame({ gamma: 80 }), T)[1]?.steer).toBe(1);
    expect(tiltStep(state, frame({ gamma: -80 }), T)[1]?.steer).toBe(-1);
  });

  it('landscape, top edge to the left: right side lower is beta increasing', () => {
    // Upright landscape with the top edge to the user's left has gamma = -90 (up[0] > 0).
    const state: TiltState = { r: [0, -1, 0], steerZero: 0, pitchZero: 0 };
    const level = frame({ beta: 0, gamma: -90 });
    expect(level.up[0]).toBeGreaterThan(0.99);
    expect(tiltStep(state, level, T)[1]?.steer).toBe(0);
    const right = tiltStep(state, frame({ beta: 20, gamma: -90 }), T)[1];
    expect(right?.steer).toBeCloseTo((20 - 2) / 38, 9);
    expect(tiltStep(state, frame({ beta: -20, gamma: -90 }), T)[1]?.steer).toBeLessThan(0);
  });

  it('landscape, top edge to the right: the mirror image', () => {
    const state: TiltState = { r: [0, 1, 0], steerZero: 0, pitchZero: 0 };
    expect(tiltStep(state, frame({ beta: 20, gamma: 90 }), T)[1]?.steer).toBeLessThan(0);
    expect(tiltStep(state, frame({ beta: -20, gamma: 90 }), T)[1]?.steer).toBeCloseTo(18 / 38, 9);
  });

  it('a neutral state has zero pitch for an upright phone, and a flat phone reads full pitch', () => {
    const state = neutralTilt({ orientation: 'portrait' });
    expect(tiltStep(state, frame({ beta: 90 }), T)[1]?.pitch).toBe(0);
    expect(tiltStep(state, frame({ beta: 0 }), T)[1]?.pitch).toBe(1);
  });

  it('pitch + means the screen faces more upward', () => {
    const state = neutralTilt({ orientation: 'portrait' });
    // Upright (beta 90) has up[2] = 0. Leaning the top back towards the face reduces beta below 90
    // and makes the screen face more upward.
    const [, ev] = tiltStep(state, frame({ beta: 60 }), T);
    expect(ev?.pitch).toBeCloseTo((tiltAngles(frame({ beta: 60 }).up, [1, 0, 0]).pitch - 2) / 38, 9);
    expect(ev?.pitch).toBeGreaterThan(0);
  });

  it('subtracts the stored zero', () => {
    const state: TiltState = { r: [1, 0, 0], steerZero: 15, pitchZero: 0 };
    expect(tiltStep(state, frame({ gamma: 15 }), T)[1]?.steer).toBe(0);
    expect(tiltStep(state, frame({ gamma: 25 }), T)[1]?.steer).toBeCloseTo(8 / 38, 9);
  });

  it('is not smoothed and does not change state', () => {
    const state = neutralTilt({ orientation: 'portrait' });
    const [s1, e1] = tiltStep(state, frame({ gamma: 30 }), { ...T, smoothing: 1 });
    const [s2, e2] = tiltStep(s1, frame({ gamma: 30 }), { ...T, smoothing: 0 });
    expect(s1).toBe(state);
    expect(s2).toBe(state);
    expect(e1).toEqual(e2);
  });

  it('ignores frames with a non-finite up vector', () => {
    const state = neutralTilt({ orientation: 'portrait' });
    const [s, ev] = tiltStep(state, frame({ up: [NaN, 0, 1] }), T);
    expect(ev).toBeNull();
    expect(s).toBe(state);
  });
});
