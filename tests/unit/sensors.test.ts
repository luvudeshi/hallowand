import { describe, expect, it } from 'vitest';
import { upVector, type Vec3 } from '../../kit/src/sensors/up-vector';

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
