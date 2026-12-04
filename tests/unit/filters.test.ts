import { describe, expect, it } from 'vitest';
import { clamp } from '../../kit/src/filters/clamp';
import { toDegrees, toRadians, wrap180 } from '../../kit/src/filters/angle';
import { shape } from '../../kit/src/filters/shape';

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
