import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { fitBox } from '../../apps/clicker/src/pdf/fit';
import { THUMBNAIL_LADDER } from '../../apps/clicker/src/pdf/thumbnail-ladder';

const RUNS = { numRuns: 200 };

const sizeArb = fc.double({ min: 1e-3, max: 1e5, noNaN: true });
const ratioArb = fc.double({ min: 0.5, max: 4, noNaN: true });

describe('clicker pdf properties', () => {
  // Property 12 (clicker-logic 7.1, 7.6): the page fits the box, keeps its shape and touches at least one side
  it('fitBox fits inside the box, keeps the aspect ratio and fills one side', () => {
    fc.assert(
      fc.property(sizeArb, sizeArb, sizeArb, sizeArb, ratioArb, (pw, ph, bw, bh, ratio) => {
        const r = fitBox(pw, ph, bw, bh, ratio);
        for (const v of [r.cssWidth, r.cssHeight, r.scale]) {
          expect(Number.isFinite(v)).toBe(true);
          expect(v).toBeGreaterThan(0);
        }
        expect(r.cssWidth).toBeLessThanOrEqual(bw);
        expect(r.cssHeight).toBeLessThanOrEqual(bh);
        expect(r.cssWidth === bw || r.cssHeight === bh).toBe(true);
        const want = pw / ph;
        const got = r.cssWidth / r.cssHeight;
        expect(Math.abs(got - want) / want).toBeLessThan(1e-9);
      }),
      RUNS,
    );
  });

  // Property 12 (clicker-logic 7.2): the backing store is the CSS size times the pixel ratio, in whole pixels
  it('fitBox backing size is whole pixels, at least 1, and within half a pixel of css * ratio', () => {
    fc.assert(
      fc.property(sizeArb, sizeArb, sizeArb, sizeArb, ratioArb, (pw, ph, bw, bh, ratio) => {
        const r = fitBox(pw, ph, bw, bh, ratio);
        expect(Number.isInteger(r.pixelWidth)).toBe(true);
        expect(Number.isInteger(r.pixelHeight)).toBe(true);
        expect(r.pixelWidth).toBeGreaterThanOrEqual(1);
        expect(r.pixelHeight).toBeGreaterThanOrEqual(1);
        for (const [pixels, css] of [[r.pixelWidth, r.cssWidth], [r.pixelHeight, r.cssHeight]] as const) {
          const exact = css * ratio;
          if (exact < 0.5) expect(pixels).toBe(1);
          else expect(Math.abs(pixels - exact)).toBeLessThanOrEqual(0.5 + 1e-9 * exact);
        }
        expect(r.scale * pw).toBeCloseTo(r.pixelWidth, 6);
      }),
      RUNS,
    );
  });

  // Property 12 (clicker-logic 7.6): any inputs at all give usable numbers
  it('fitBox never returns a non-finite or zero result, whatever it is given', () => {
    const wild = fc.oneof(fc.double({ noNaN: false }), fc.constantFrom(0, -0, NaN, Infinity, -Infinity, 1e-300, 1e300));
    fc.assert(
      fc.property(wild, wild, wild, wild, wild, (pw, ph, bw, bh, ratio) => {
        const r = fitBox(pw, ph, bw, bh, ratio);
        for (const v of [r.cssWidth, r.cssHeight, r.scale]) {
          expect(Number.isFinite(v)).toBe(true);
          expect(v).toBeGreaterThan(0);
        }
        expect(Number.isSafeInteger(r.pixelWidth) && r.pixelWidth >= 1).toBe(true);
        expect(Number.isSafeInteger(r.pixelHeight) && r.pixelHeight >= 1).toBe(true);
      }),
      RUNS,
    );
  });

  // Property 13 (clicker-logic 8.4): the thumbnail ladder never grows, and every step is valid
  it('every pair of steps along the ladder gets no bigger and no better', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: THUMBNAIL_LADDER.length - 2 }), fc.nat({ max: THUMBNAIL_LADDER.length }), (i, extra) => {
        const j = Math.min(THUMBNAIL_LADDER.length - 1, i + 1 + (extra % THUMBNAIL_LADDER.length));
        const a = THUMBNAIL_LADDER[i];
        const b = THUMBNAIL_LADDER[j];
        expect(a).toBeDefined();
        expect(b).toBeDefined();
        expect(b?.width).toBeLessThanOrEqual(a?.width ?? 0);
        expect(b?.quality).toBeLessThanOrEqual(a?.quality ?? 0);
        expect(a?.width).toBeGreaterThan(0);
        expect(a?.quality).toBeGreaterThan(0);
        expect(a?.quality).toBeLessThanOrEqual(1);
      }),
      RUNS,
    );
  });
});
