import { describe, expect, it } from 'vitest';
import { DEFAULT_TUNING } from 'planchette';

describe('contract', () => {
  it('ships the default tuning from tech.md', () => {
    expect(DEFAULT_TUNING).toEqual({
      steerMaxDeg: 40,
      steerDeadDeg: 2,
      pointYawDeg: 22,
      pointPitchDeg: 13,
      smoothing: 0.5,
      shakeThreshold: 14,
    });
  });
});
