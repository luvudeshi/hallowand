import { describe, it } from 'vitest';
import * as fc from 'fast-check';
import { CURVE_MAX, CURVE_MAX_SLOPE } from '../../apps/last-ride/src/logic/constants';
import { MIN_SPACING, SPACING_JITTER } from '../../apps/last-ride/src/logic/constants';
import { curvatureAt } from '../../apps/last-ride/src/logic/road';
import { emptyWorld, extendWorld, spacingAt } from '../../apps/last-ride/src/logic/spawn';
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

  // Property 16 (last-ride-logic 2.2, 2.3, 2.4, 2.5): the road is deterministic, bounded,
  // starts straight, changes gently, and can be switched off
  it('curvatureAt is deterministic, bounded, straight at 0, gentle, and zero when scaled to 0', () => {
    const seed = fc.integer({ min: 0, max: 2 ** 32 - 1 });
    const dist = fc.double({ min: 0, max: 20000, noNaN: true });
    fc.assert(
      fc.property(seed, dist, dist, (s, d1, d2) => {
        const c1 = curvatureAt(s, d1);
        if (c1 !== curvatureAt(s, d1)) return false;
        if (Math.abs(c1) > CURVE_MAX) return false;
        if (curvatureAt(s, 0) !== 0) return false;
        if (curvatureAt(s, d1, 0) !== 0) return false;
        const c2 = curvatureAt(s, d2);
        return Math.abs(c1 - c2) <= CURVE_MAX_SLOPE * Math.abs(d1 - d2) + 1e-12;
      }),
      RUNS,
    );
  });

  // Property 18 (last-ride-logic 6.4): spacing never grows with distance, never drops below
  // the floor, and real gaps stay within the jitter band
  it('spacingAt shrinks monotonically and slot gaps stay within the jitter band', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 2 ** 32 - 1 }),
        fc.double({ min: 0, max: 30000, noNaN: true }),
        fc.double({ min: 0, max: 30000, noNaN: true }),
        (seed, a, b) => {
          const [lo, hi] = a <= b ? [a, b] : [b, a];
          if (spacingAt(hi) > spacingAt(lo) || spacingAt(hi) < MIN_SPACING) return false;
          const { obstacles } = extendWorld(emptyWorld(seed), hi + 500);
          for (let i = 1; i < obstacles.length; i++) {
            const prev = obstacles[i - 1]!;
            const gap = obstacles[i]!.z - prev.z;
            const base = spacingAt(prev.z);
            const eps = 1e-9;
            if (gap < base * (1 - SPACING_JITTER) - eps || gap > base * (1 + SPACING_JITTER) + eps) return false;
          }
          return true;
        },
      ),
      RUNS,
    );
  });
});
