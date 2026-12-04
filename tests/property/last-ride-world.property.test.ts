import { describe, it } from 'vitest';
import * as fc from 'fast-check';
import { hash01, nextRandom, normaliseSeed } from '../../apps/last-ride/src/logic/rng';

const RUNS = { numRuns: 200 };

describe('last-ride world properties', () => {
  // Property 20 (last-ride-logic 1.2): seeds are total and random values stay in [0, 1)
  it('normaliseSeed returns a uint32, and hash01 and nextRandom stay in [0, 1)', () => {
    fc.assert(
      fc.property(fc.double(), fc.integer(), fc.integer({ min: 0, max: 2 ** 32 - 1 }), (seed, index, state) => {
        const n = normaliseSeed(seed);
        if (!Number.isInteger(n) || n < 0 || n > 2 ** 32 - 1) return false;
        const h = hash01(seed, index);
        const r = nextRandom(state);
        return h >= 0 && h < 1 && r.value >= 0 && r.value < 1 && Number.isInteger(r.state);
      }),
      RUNS,
    );
  });
});
