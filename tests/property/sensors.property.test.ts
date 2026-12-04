import { describe, it } from 'vitest';
import fc from 'fast-check';
import { upVector } from '../../kit/src/sensors/up-vector';

const RUNS = { numRuns: 200 };
const num = (min: number, max: number) => fc.double({ min, max, noNaN: true, noDefaultInfinity: true });

describe('sensors properties', () => {
  // Property 9 (kit-gestures 2.2): the up vector has length 1
  it('upVector is a unit vector', () => {
    fc.assert(
      fc.property(num(-360, 360), num(-360, 360), (beta, gamma) => {
        const [x, y, z] = upVector(beta, gamma);
        return Math.abs(Math.hypot(x, y, z) - 1) < 1e-9;
      }),
      RUNS,
    );
  });
});
