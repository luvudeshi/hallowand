import { describe, expect, it } from 'vitest';
import { upVector, type Vec3 } from '../../kit/src/sensors/up-vector';
import { highPassStep } from '../../kit/src/sensors/high-pass';
import { INITIAL_THROTTLE, throttleStep, type ThrottleState } from '../../kit/src/sensors/throttle';

function expectVec(actual: Vec3, expected: Vec3): void {
  expect(actual[0]).toBeCloseTo(expected[0], 9);
  expect(actual[1]).toBeCloseTo(expected[1], 9);
  expect(actual[2]).toBeCloseTo(expected[2], 9);
}

describe('upVector', () => {
  it('flat on a table, face up, is (0, 0, 1)', () => {
    expectVec(upVector(0, 0), [0, 0, 1]);
  });
  it('upright portrait is (0, 1, 0)', () => {
    expectVec(upVector(90, 0), [0, 1, 0]);
  });
  it('right side lowered (gamma > 0) gives a negative x', () => {
    expectVec(upVector(0, 30), [-0.5, 0, Math.cos(Math.PI / 6)]);
  });
  it('upright landscape, either way round, lies in the x-y plane', () => {
    expectVec(upVector(0, -90), [1, 0, 0]);
    expectVec(upVector(0, 90), [-1, 0, 0]);
  });
  it('is continuous across the gamma flip: the same pose reported either way gives the same vector', () => {
    // Beyond gamma = 90 the browser reports (180 - beta, gamma - 180) for the same physical pose.
    expectVec(upVector(20, 91), upVector(160, -89));
    expectVec(upVector(-35, 100), upVector(215, -80));
  });
});

describe('highPassStep', () => {
  it('returns zero for the first sample', () => {
    const [, out] = highPassStep(null, [0, 0, 9.81], 0);
    expect(out).toEqual([0, 0, 0]);
  });
  it('lets a sudden change through and then lets it fade', () => {
    let [state] = highPassStep(null, [0, 0, 9.81], 0);
    let out: Vec3;
    [state, out] = highPassStep(state, [20, 0, 9.81], 16);
    expect(out[0]).toBeGreaterThan(15);
    for (let t = 32; t < 5000; t += 16) [state, out] = highPassStep(state, [20, 0, 9.81], t);
    expect(Math.abs(out[0])).toBeLessThan(1e-3);
  });
  it('ignores the sign of gravity: flipped input gives the same magnitude', () => {
    const run = (sign: number) => {
      let [state] = highPassStep(null, [0, 0, 9.81 * sign], 0);
      let out: Vec3 = [0, 0, 0];
      [state, out] = highPassStep(state, [12 * sign, 3 * sign, 9.81 * sign], 16);
      return Math.hypot(...out);
    };
    expect(run(1)).toBeCloseTo(run(-1), 9);
  });
  it('does not blow up when time repeats or goes backwards', () => {
    const [s1] = highPassStep(null, [1, 2, 3], 100);
    const [, out] = highPassStep(s1, [4, 5, 6], 50);
    expect(out.every(Number.isFinite)).toBe(true);
  });
});

describe('throttleStep', () => {
  const I = 1000 / 60;
  const run = (times: number[]) => {
    let s: ThrottleState = INITIAL_THROTTLE;
    return times.filter((t) => {
      let ok: boolean;
      [s, ok] = throttleStep(s, t, I);
      return ok;
    });
  };
  it('passes the first frame and drops one that comes too soon', () => {
    expect(run([0, 5, 10])).toEqual([0]);
  });
  it('keeps 60 Hz with jittery timestamps instead of halving it', () => {
    const times = Array.from({ length: 60 }, (_, i) => i * 16 + (i % 2 === 0 ? 0 : 1)); // 16, 17 ms gaps
    expect(run(times).length).toBeGreaterThanOrEqual(55);
  });
  it('thins a 200 Hz sensor to at most 60 per second', () => {
    const times = Array.from({ length: 200 }, (_, i) => i * 5);
    expect(run(times).length).toBeLessThanOrEqual(61);
  });
  it('restarts when the clock goes backwards', () => {
    expect(run([10_000, 10_020, 5, 30])).toEqual([10_000, 10_020, 5, 30]);
  });
});
