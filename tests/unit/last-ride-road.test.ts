import { describe, expect, it } from 'vitest';
import { curvatureAt, laneIndexOf } from '../../apps/last-ride/src/logic/road';
import { CURVE_MAX } from '../../apps/last-ride/src/logic/constants';

describe('last-ride road', () => {
  it('starts straight', () => {
    expect(curvatureAt(123, 0)).toBe(0);
    expect(curvatureAt(123, -50)).toBe(0);
    expect(curvatureAt(123, Number.NaN)).toBe(0);
  });

  it('fades in over the first 100 m', () => {
    const early = Math.abs(curvatureAt(5, 1));
    expect(early).toBeLessThan(0.01 * CURVE_MAX + 1e-9);
  });

  it('bends somewhere along a long run, in both directions across seeds', () => {
    let max = 0;
    let sawLeft = false;
    let sawRight = false;
    for (let seed = 0; seed < 20; seed++) {
      for (let d = 0; d < 3000; d += 10) {
        const c = curvatureAt(seed, d);
        max = Math.max(max, Math.abs(c));
        if (c < -0.1) sawLeft = true;
        if (c > 0.1) sawRight = true;
      }
    }
    expect(max).toBeGreaterThan(0.3);
    expect(max).toBeLessThanOrEqual(CURVE_MAX);
    expect(sawLeft && sawRight).toBe(true);
  });

  it('is straight when curveScale is 0 and halves when curveScale is 0.5', () => {
    expect(curvatureAt(9, 500, 0)).toBe(0);
    expect(curvatureAt(9, 500, 0.5)).toBeCloseTo(curvatureAt(9, 500, 1) / 2, 12);
  });

  it('maps lateral position to lanes', () => {
    expect(laneIndexOf(-3)).toBe(0);
    expect(laneIndexOf(0)).toBe(1);
    expect(laneIndexOf(3)).toBe(2);
    expect(laneIndexOf(-1.4)).toBe(1);
    expect(laneIndexOf(1.6)).toBe(2);
    expect(laneIndexOf(-6)).toBe(0);
    expect(laneIndexOf(6)).toBe(2);
  });
});
