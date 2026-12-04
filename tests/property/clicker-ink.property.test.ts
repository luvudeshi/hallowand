import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import {
  beginStroke,
  clearAllInk,
  clearSlide,
  createInk,
  endStroke,
  extendStroke,
  strokesFor,
  type InkState,
} from '../../apps/clicker/src/logic/ink';

const RUNS = { numRuns: 200 };

type Op =
  | { k: 'begin' | 'extend'; slide: number; x: number; y: number }
  | { k: 'end' }
  | { k: 'clearSlide'; slide: number }
  | { k: 'clearAll' };

const coordArb = fc.oneof(
  fc.double({ noNaN: false }),
  fc.double({ min: -2, max: 3, noNaN: true }),
  fc.double({ min: 0, max: 1, noNaN: true }),
  fc.constantFrom(NaN, Infinity, -Infinity, 0, 1, -0, Number.MAX_VALUE, -Number.MAX_VALUE, Number.MIN_VALUE),
);
const slideArb = fc.oneof(fc.integer({ min: -3, max: 12 }), fc.double({ noNaN: false }));

const opArb: fc.Arbitrary<Op> = fc.oneof(
  { weight: 3, arbitrary: fc.record({ k: fc.constant('begin' as const), slide: slideArb, x: coordArb, y: coordArb }) },
  { weight: 6, arbitrary: fc.record({ k: fc.constant('extend' as const), slide: slideArb, x: coordArb, y: coordArb }) },
  { weight: 2, arbitrary: fc.constant<Op>({ k: 'end' }) },
  { weight: 1, arbitrary: fc.record({ k: fc.constant('clearSlide' as const), slide: slideArb }) },
  { weight: 1, arbitrary: fc.constant<Op>({ k: 'clearAll' }) },
);

function apply(ink: InkState, op: Op): InkState {
  switch (op.k) {
    case 'begin':
      return beginStroke(ink, op.slide, op.x, op.y);
    case 'extend':
      return extendStroke(ink, op.slide, op.x, op.y);
    case 'end':
      return endStroke(ink);
    case 'clearSlide':
      return clearSlide(ink, op.slide);
    case 'clearAll':
      return clearAllInk(ink);
  }
}

function deepFreeze<T>(value: T): T {
  if (typeof value === 'object' && value !== null && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const v of Object.values(value)) deepFreeze(v);
  }
  return value;
}

const pagesArb = fc.integer({ min: 1, max: 10 });
const opsArb = fc.array(opArb, { maxLength: 80 });

function run(pages: number, ops: Op[]): InkState {
  return ops.reduce(apply, createInk(pages));
}

describe('clicker ink properties', () => {
  // Property 10 (clicker-logic 5.7, 5.8, 5.9): ink stays in the unit square, on real slides, with no empty strokes
  it('keeps every stored point within [0,1] whatever is thrown at it', () => {
    fc.assert(
      fc.property(pagesArb, opsArb, (pages, ops) => {
        let ink = createInk(pages);
        for (const op of ops) {
          ink = apply(ink, op);
          for (const [key, strokes] of Object.entries(ink.strokes)) {
            const slide = Number(key);
            expect(Number.isInteger(slide)).toBe(true);
            expect(slide).toBeGreaterThanOrEqual(0);
            expect(slide).toBeLessThan(pages);
            for (const stroke of strokes) {
              expect(stroke.points.length).toBeGreaterThanOrEqual(1);
              for (const p of stroke.points) {
                expect(p.x).toBeGreaterThanOrEqual(0);
                expect(p.x).toBeLessThanOrEqual(1);
                expect(p.y).toBeGreaterThanOrEqual(0);
                expect(p.y).toBeLessThanOrEqual(1);
              }
            }
          }
          if (ink.open !== null) expect(strokesFor(ink, ink.open).length).toBeGreaterThanOrEqual(1);
        }
      }),
      RUNS,
    );
  });

  // Property 10 (clicker-logic 5.7): a finite point is clamped, not moved when already inside
  it('clamps finite coordinates and keeps in-range ones exact', () => {
    fc.assert(
      fc.property(fc.double({ noNaN: true, noDefaultInfinity: true }), fc.double({ noNaN: true, noDefaultInfinity: true }), (x, y) => {
        const p = strokesFor(beginStroke(createInk(1), 0, x, y), 0)[0]?.points[0];
        expect(p).toEqual({ x: Math.min(Math.max(x, 0), 1) + 0, y: Math.min(Math.max(y, 0), 1) + 0 });
      }),
      RUNS,
    );
  });

  // Property 11 (clicker-logic 5.10): clearing a slide only touches that slide
  it('clearSlide empties that slide and leaves the others as they were', () => {
    fc.assert(
      fc.property(pagesArb, opsArb, fc.nat(), (pages, ops, raw) => {
        const ink = run(pages, ops);
        const slide = raw % pages;
        const after = clearSlide(ink, slide);
        expect(strokesFor(after, slide)).toEqual([]);
        for (let t = 0; t < pages; t++) {
          if (t !== slide) expect(strokesFor(after, t)).toBe(strokesFor(ink, t));
        }
        if (ink.open === slide) expect(after.open).toBeNull();
        else expect(after.open).toBe(ink.open);
      }),
      RUNS,
    );
  });

  // Property 11 (clicker-logic 5.5, 5.11): endStroke keeps every stroke, clearAll removes every stroke
  it('endStroke keeps all strokes and clearAllInk removes them all', () => {
    fc.assert(
      fc.property(pagesArb, opsArb, (pages, ops) => {
        const ink = run(pages, ops);
        const ended = endStroke(ink);
        expect(ended.open).toBeNull();
        expect(ended.strokes).toBe(ink.strokes);
        const cleared = clearAllInk(ink);
        expect(cleared.open).toBeNull();
        for (let s = 0; s < pages; s++) expect(strokesFor(cleared, s)).toEqual([]);
      }),
      RUNS,
    );
  });

  // Property 11 (clicker-logic 5.13): no operation modifies its input
  it('never mutates its input', () => {
    fc.assert(
      fc.property(pagesArb, opsArb, opArb, (pages, ops, op) => {
        const ink = deepFreeze(run(pages, ops));
        const snapshot = JSON.stringify(ink);
        apply(ink, op);
        expect(JSON.stringify(ink)).toBe(snapshot);
      }),
      RUNS,
    );
  });

  // Property 10 (clicker-logic 5.2, 5.3): each accepted point adds exactly one point
  it('every accepted begin or extend adds exactly one point', () => {
    fc.assert(
      fc.property(pagesArb, opsArb, (pages, ops) => {
        const count = (ink: InkState) =>
          Object.values(ink.strokes).reduce((n, list) => n + list.reduce((m, s) => m + s.points.length, 0), 0);
        let ink = createInk(pages);
        for (const op of ops) {
          const before = count(ink);
          const after = apply(ink, op);
          if (op.k === 'begin' || op.k === 'extend') {
            const accepted =
              Number.isInteger(op.slide) && op.slide >= 0 && op.slide < pages && Number.isFinite(op.x) && Number.isFinite(op.y);
            expect(count(after)).toBe(before + (accepted ? 1 : 0));
          } else if (op.k === 'end') {
            expect(count(after)).toBe(before);
          } else {
            expect(count(after)).toBeLessThanOrEqual(before);
          }
          ink = after;
        }
      }),
      RUNS,
    );
  });
});
