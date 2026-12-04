import { describe, it } from 'vitest';
import fc from 'fast-check';
import { clamp } from '../../kit/src/filters/clamp';
import { wrap180 } from '../../kit/src/filters/angle';
import { shape } from '../../kit/src/filters/shape';
import { oneEuroStep, smoothingToParams, type OneEuroState } from '../../kit/src/filters/one-euro';

import { num } from './gestures-arbitraries';

const RUNS = { numRuns: 200 };

/** dead zone and max angle with 0 <= dead < max. */
const band = fc
  .tuple(num(0, 20), num(0.001, 90))
  .map(([dead, extra]) => ({ dead, max: dead + extra }));

describe('filters properties', () => {
  // Property 1 (kit-gestures 1.1): clamp stays in range and is the identity inside it
  it('clamp is within [lo, hi] and the identity inside', () => {
    fc.assert(
      fc.property(num(-1e6, 1e6), num(-1e3, 1e3), num(0, 1e3), (v, lo, width) => {
        const hi = lo + width;
        const out = clamp(v, lo, hi);
        if (out < lo || out > hi) return false;
        return v < lo || v > hi || out === v;
      }),
      RUNS,
    );
  });

  // Property 2 (kit-gestures 1.2): wrap180 lands in (-180, 180] and has period 360
  it('wrap180 is within (-180, 180] and 360-periodic', () => {
    fc.assert(
      fc.property(
        fc.oneof(num(-1e4, 1e4), fc.integer({ min: -50, max: 50 }).map((n) => n * 180)), // includes the +-180 seam
        fc.integer({ min: -1000, max: 1000 }),
        (a, k) => {
          const w = wrap180(a);
          if (!(w > -180 && w <= 180)) return false;
          // At the antipode one ulp of rounding picks the other end of the interval.
          if (Math.abs(Math.abs(w) - 180) < 1e-6) return true;
          return Math.abs(wrap180(a + 360 * k) - w) < 1e-6;
        },
      ),
      RUNS,
    );
  });

  // Property 3 (kit-gestures 1.4): shape is bounded by 1
  it('shape stays within -1..1', () => {
    fc.assert(
      fc.property(num(-1e4, 1e4), band, (a, { dead, max }) => {
        const s = shape(a, dead, max);
        return s >= -1 && s <= 1;
      }),
      RUNS,
    );
  });

  // Property 4 (kit-gestures 1.5): shape is odd
  it('shape is odd', () => {
    fc.assert(
      fc.property(num(-1e4, 1e4), band, (a, { dead, max }) => shape(-a, dead, max) === -shape(a, dead, max)),
      RUNS,
    );
  });

  // Property 5 (kit-gestures 1.6): shape is non-decreasing
  it('shape is non-decreasing', () => {
    fc.assert(
      fc.property(num(-200, 200), num(-200, 200), band, (x, y, { dead, max }) => {
        const [a, b] = x <= y ? [x, y] : [y, x];
        return shape(a, dead, max) <= shape(b, dead, max);
      }),
      RUNS,
    );
  });

  // Property 6 (kit-gestures 1.3, 1.7): exactly 0 in the dead zone, exactly +-1 at and beyond max
  it('shape is 0 in the dead zone and +-1 beyond max', () => {
    fc.assert(
      fc.property(num(0, 1), num(0, 1e3), band, fc.boolean(), (f, extra, { dead, max }, neg) => {
        const sign = neg ? -1 : 1;
        const inside = shape(sign * dead * f, dead, max);
        const beyond = shape(sign * (max + extra), dead, max);
        return inside === 0 && beyond === sign;
      }),
      RUNS,
    );
  });

  // Property 7 (kit-gestures 1.11, 1.13): one-euro output stays within min/max of the inputs seen,
  // for any smoothing and any timestamps, including repeated and backwards ones
  it('one-euro output stays within the range of its inputs', () => {
    const sample = fc.record({ x: num(-1e3, 1e3), t: num(-1e5, 1e5) });
    fc.assert(
      fc.property(fc.array(sample, { minLength: 1, maxLength: 60 }), num(0, 1), (samples, smoothing) => {
        const params = smoothingToParams(smoothing);
        let state: OneEuroState | null = null;
        let lo = Infinity;
        let hi = -Infinity;
        for (const { x, t } of samples) {
          lo = Math.min(lo, x);
          hi = Math.max(hi, x);
          let y: number;
          [state, y] = oneEuroStep(state, x, t, params);
          if (!(y >= lo && y <= hi)) return false;
        }
        return true;
      }),
      RUNS,
    );
  });

  // Property 8 (kit-gestures 1.10, 1.12): first sample unchanged; smoothing 0 is a pass-through
  it('one-euro returns the first sample unchanged and passes through at smoothing 0', () => {
    const sample = fc.record({ x: num(-1e3, 1e3), t: num(0, 1e5) });
    fc.assert(
      fc.property(fc.array(sample, { minLength: 1, maxLength: 30 }), num(0, 1), (samples, smoothing) => {
        const [first] = samples;
        if (first === undefined) return true;
        const [, y0] = oneEuroStep(null, first.x, first.t, smoothingToParams(smoothing));
        if (y0 !== first.x) return false;
        let state: OneEuroState | null = null;
        for (const { x, t } of samples) {
          let y: number;
          [state, y] = oneEuroStep(state, x, t, smoothingToParams(0));
          if (y !== x) return false;
        }
        return true;
      }),
      RUNS,
    );
  });
});
