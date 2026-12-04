import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { createDeck, goTo, next, prev, type Deck } from '../../apps/clicker/src/logic/deck';

const RUNS = { numRuns: 200 };

type Op = { k: 'next' } | { k: 'prev' } | { k: 'goTo'; n: number };

const opArb: fc.Arbitrary<Op> = fc.oneof(
  fc.constant<Op>({ k: 'next' }),
  fc.constant<Op>({ k: 'prev' }),
  fc.double({ noNaN: false }).map<Op>((n) => ({ k: 'goTo', n })),
  fc.integer({ min: -1000, max: 1000 }).map<Op>((n) => ({ k: 'goTo', n })),
);

function apply(d: Deck, op: Op): Deck {
  return op.k === 'next' ? next(d) : op.k === 'prev' ? prev(d) : goTo(d, op.n);
}

const deckArb = fc
  .tuple(fc.integer({ min: 1, max: 500 }), fc.nat())
  .map(([pages, i]) => goTo(createDeck(pages), i % pages));

describe('clicker deck properties', () => {
  // Property 1 (clicker-logic 1.1, 1.3-1.6, 1.8): the slide index stays in range
  it('keeps the index within [0, pageCount - 1] for any operation sequence', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 500 }), fc.array(opArb, { maxLength: 60 }), (pages, ops) => {
        let d = createDeck(pages);
        for (const op of ops) {
          d = apply(d, op);
          expect(Number.isInteger(d.index)).toBe(true);
          expect(d.index).toBeGreaterThanOrEqual(0);
          expect(d.index).toBeLessThanOrEqual(pages - 1);
          expect(d.pageCount).toBe(pages);
        }
      }),
      RUNS,
    );
  });

  // Property 2 (clicker-logic 1.3, 1.4, 1.5, 1.9): navigation does what it says
  it('goTo lands on in-range slides and is idempotent', () => {
    fc.assert(
      fc.property(deckArb, fc.nat(), (d, raw) => {
        const n = raw % d.pageCount;
        expect(goTo(d, n).index).toBe(n);
        const once = goTo(d, raw);
        expect(goTo(once, raw)).toBe(once);
      }),
      RUNS,
    );
  });

  // Property 2 (clicker-logic 1.3, 1.4): next and prev undo each other away from the ends
  it('prev undoes next and next undoes prev when not at an end', () => {
    fc.assert(
      fc.property(deckArb, (d) => {
        if (d.index < d.pageCount - 1) expect(prev(next(d))).toEqual(d);
        if (d.index > 0) expect(next(prev(d))).toEqual(d);
      }),
      RUNS,
    );
  });

  // Property 2 (clicker-logic 1.3, 1.4, 1.9): pressing past an end changes nothing and returns the same object
  it('returns the same object at the ends', () => {
    fc.assert(
      fc.property(deckArb, (d) => {
        const last = goTo(d, Infinity);
        const first = goTo(d, -Infinity);
        expect(next(last)).toBe(last);
        expect(prev(first)).toBe(first);
      }),
      RUNS,
    );
  });

  // Property 3 (clicker-logic 1.1, 1.2): any page count becomes a valid one
  it('sanitises any page count', () => {
    fc.assert(
      fc.property(fc.double({ noNaN: false }), (p) => {
        const d = createDeck(p);
        expect(Number.isInteger(d.pageCount)).toBe(true);
        expect(d.pageCount).toBeGreaterThanOrEqual(1);
        expect(d.index).toBe(0);
        if (Number.isFinite(p) && p >= 1) expect(d.pageCount).toBe(Math.floor(p));
      }),
      RUNS,
    );
  });

  // Property 2 (clicker-logic 1.7): deck functions do not change their input
  it('does not mutate its input', () => {
    fc.assert(
      fc.property(deckArb, opArb, (d, op) => {
        const copy = { ...d };
        Object.freeze(d);
        apply(d, op);
        expect(d).toEqual(copy);
      }),
      RUNS,
    );
  });
});
