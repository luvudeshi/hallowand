import { describe, expect, it } from 'vitest';
import { maxSpeedAt, nextSpeed } from '../../apps/last-ride/src/logic/speed';

describe('last-ride speed', () => {
  it('gas accelerates at 12 m/s²', () => {
    expect(nextSpeed(10, true, false, false, 0, 0.5)).toBeCloseTo(16, 10);
  });

  it('coasting loses 3 m/s²', () => {
    expect(nextSpeed(10, false, false, false, 0, 1)).toBeCloseTo(7, 10);
  });

  it('brake beats gas and loses 26 m/s²', () => {
    expect(nextSpeed(20, true, true, false, 0, 0.5)).toBeCloseTo(7, 10);
  });

  it('never goes below 0', () => {
    expect(nextSpeed(1, false, true, false, 0, 0.1)).toBe(0);
  });

  it('is capped by the top speed, which rises with distance', () => {
    expect(nextSpeed(22, true, false, false, 0, 0.1)).toBe(22);
    expect(maxSpeedAt(0)).toBe(22);
    expect(maxSpeedAt(1000)).toBe(27);
    expect(maxSpeedAt(4600)).toBe(45);
    expect(maxSpeedAt(100000)).toBe(45);
    expect(nextSpeed(27, true, false, false, 1000, 0.1)).toBe(27);
  });

  it('off the road it sheds 30 m/s² down to 8 m/s and cannot climb past that', () => {
    expect(nextSpeed(20, true, false, true, 0, 0.1)).toBeCloseTo(17, 10);
    expect(nextSpeed(9, true, false, true, 0, 0.1)).toBe(8);
    expect(nextSpeed(5, true, false, true, 0, 0.1)).toBeCloseTo(6.2, 10);
  });

  it('off the road, braking still brakes', () => {
    expect(nextSpeed(20, false, true, true, 0, 0.1)).toBeCloseTo(17, 10);
    expect(nextSpeed(20, false, true, true, 0, 0.01)).toBeCloseTo(19.7, 10);
  });
});
