import { describe, expect, it } from 'vitest';
import { clamp } from '../../kit/src/filters/clamp';
import { toDegrees, toRadians, wrap180 } from '../../kit/src/filters/angle';
import { shape } from '../../kit/src/filters/shape';
import { oneEuroStep, smoothingToParams } from '../../kit/src/filters/one-euro';

describe('clamp', () => {
  it('limits to the range', () => {
    expect(clamp(5, 0, 1)).toBe(1);
    expect(clamp(-5, 0, 1)).toBe(0);
    expect(clamp(0.25, 0, 1)).toBe(0.25);
  });
});

describe('wrap180', () => {
  it('maps to (-180, 180]', () => {
    expect(wrap180(0)).toBe(0);
    expect(wrap180(190)).toBe(-170);
    expect(wrap180(-190)).toBe(170);
    expect(wrap180(360)).toBe(0);
    expect(wrap180(180)).toBe(180);
    expect(wrap180(-180)).toBe(180);
    expect(wrap180(725)).toBe(5);
  });
  it('converts between degrees and radians', () => {
    expect(toRadians(180)).toBeCloseTo(Math.PI, 12);
    expect(toDegrees(Math.PI / 2)).toBeCloseTo(90, 12);
  });
});

describe('shape', () => {
  it('is 0 inside the dead zone, edge included', () => {
    expect(shape(0, 2, 40)).toBe(0);
    expect(shape(2, 2, 40)).toBe(0);
    expect(shape(-2, 2, 40)).toBe(0);
  });
  it('reaches exactly +-1 at the max angle', () => {
    expect(shape(40, 2, 40)).toBe(1);
    expect(shape(-40, 2, 40)).toBe(-1);
    expect(shape(400, 2, 40)).toBe(1);
  });
  it('rises linearly between dead zone and max', () => {
    expect(shape(21, 2, 40)).toBeCloseTo(0.5, 12);
    expect(shape(-21, 2, 40)).toBeCloseTo(-0.5, 12);
  });
  it('is a step when max <= dead', () => {
    expect(shape(1, 2, 2)).toBe(0);
    expect(shape(3, 2, 2)).toBe(1);
    expect(shape(-3, 2, 1)).toBe(-1);
  });
});

describe('one-euro', () => {
  const heavy = smoothingToParams(1);
  const medium = smoothingToParams(0.5);

  it('returns the first sample unchanged', () => {
    const [state, y] = oneEuroStep(null, 0.37, 100, medium);
    expect(y).toBe(0.37);
    expect(state.x).toBe(0.37);
  });

  it('passes samples through when smoothing is 0', () => {
    expect(smoothingToParams(0)).toBeNull();
    expect(smoothingToParams(-1)).toBeNull();
    const [s1] = oneEuroStep(null, 0, 0, null);
    const [, y] = oneEuroStep(s1, 1, 16, null);
    expect(y).toBe(1);
  });

  it('smooths a jump: moves towards the input but not all the way', () => {
    const [s1] = oneEuroStep(null, 0, 0, heavy);
    const [, y] = oneEuroStep(s1, 1, 16, heavy);
    expect(y).toBeGreaterThan(0);
    expect(y).toBeLessThan(1);
  });

  it('follows fast motion more closely than slow motion', () => {
    // Same step size, but the filter has seen high speed first.
    const run = (speedUp: boolean) => {
      let [s] = oneEuroStep(null, 0, 0, medium);
      let y = 0;
      for (let i = 1; i <= 10; i++) [s, y] = oneEuroStep(s, speedUp ? i * 0.1 : i * 0.001, i * 16, medium);
      return 1 - y / (speedUp ? 1 : 0.01); // relative lag
    };
    expect(run(true)).toBeLessThan(run(false));
  });

  it('survives repeated and backwards timestamps', () => {
    const [s1] = oneEuroStep(null, 0, 100, medium);
    const [s2, y2] = oneEuroStep(s1, 1, 100, medium);
    const [, y3] = oneEuroStep(s2, 1, 50, medium);
    expect(Number.isFinite(y2)).toBe(true);
    expect(Number.isFinite(y3)).toBe(true);
    expect(y3).toBeGreaterThanOrEqual(y2);
    expect(y3).toBeLessThanOrEqual(1);
  });

  it('lowers the resting cutoff as smoothing rises', () => {
    let prev = Infinity;
    for (const s of [0.01, 0.1, 0.25, 0.5, 0.75, 0.9, 1, 5]) {
      const p = smoothingToParams(s);
      expect(p).not.toBeNull();
      expect(p!.minCutoff).toBeLessThanOrEqual(prev);
      prev = p!.minCutoff;
    }
  });
});
