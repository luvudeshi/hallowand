import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { MAX_PIPS, MIN_PIPS, pipsOf, readoutRoles, splitHero, waitStep, zoneDress } from '../../kit/src/pad/dress';
import type { Link } from '../../kit/src/pad/reducer';
import { feelStep, freshFeel } from '../../kit/src/pad/feel';
import type { DisplaySpec, MotionFrame } from '../../kit/src/types';

// Properties of the look and feel pass. Spec: .kiro/specs/kit-pad/design.md (properties 16 to 18, and 20).

const RUNS = { numRuns: 300 };

const anyNumber = fc.oneof(
  fc.double(),
  fc.double({ min: -400, max: 400, noNaN: true }),
  fc.constantFrom(Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, 0, -0),
);

const frameArb: fc.Arbitrary<MotionFrame> = fc.record({
  seq: fc.nat(),
  t: fc.oneof(fc.nat(600000), anyNumber),
  alpha: anyNumber,
  beta: anyNumber,
  gamma: anyNumber,
  ax: anyNumber,
  ay: anyNumber,
  az: anyNumber,
  up: fc.tuple(anyNumber, anyNumber, anyNumber),
});

describe('pad feel properties', () => {
  // Property 16 (kit-pad 14.4): feel stays in bounds.
  it('Property 16: for any frames, steer and aim are finite and within -1..1, and jolts never fall', () => {
    fc.assert(
      fc.property(
        fc.array(frameArb, { maxLength: 60 }),
        fc.constantFrom('portrait' as const, 'landscape' as const),
        fc.constantFrom(1 as const, -1 as const),
        (frames, orientation, side) => {
          let state = freshFeel();
          let jolts = 0;
          for (const frame of frames) {
            const [next, feel] = feelStep(state, frame, { orientation }, side);
            for (const value of [feel.steer, feel.aimX, feel.aimY]) {
              expect(Number.isFinite(value)).toBe(true);
              expect(value).toBeGreaterThanOrEqual(-1);
              expect(value).toBeLessThanOrEqual(1);
            }
            expect(Number.isInteger(feel.jolts)).toBe(true);
            expect(feel.jolts).toBeGreaterThanOrEqual(jolts);
            expect(feel.jolts - jolts).toBeLessThanOrEqual(1);
            expect(next.feel).toEqual(feel);
            jolts = feel.jolts;
            state = next;
          }
        },
      ),
      RUNS,
    );
  });
});

describe('pad dress properties', () => {
  const wordArb = fc.oneof(
    fc.constantFrom('gas', 'brake', 'next', 'back', 'prev', 'spotlight', 'ink', 'recenter', 'recentre', 'fire', '__proto__', ''),
    fc.string({ maxLength: 10 }),
  );
  /** The same word in another case, with spaces and hyphens dropped in. */
  const dressedUp = (word: string, upper: boolean, gaps: number[]): string => {
    const chars = [...(upper ? word.toUpperCase() : word)];
    return chars.map((ch, i) => (gaps[i % Math.max(1, gaps.length)] === 1 ? `${ch} ` : gaps[i % Math.max(1, gaps.length)] === 2 ? `${ch}-` : ch)).join('');
  };

  // Property 17 (kit-pad 15.1): dress is total and ignores case, spaces and hyphens.
  it('Property 17: any zone gets a known glyph or none, a seal or a charm only for their glyphs, whatever the spelling', () => {
    fc.assert(
      fc.property(wordArb, wordArb, fc.boolean(), fc.array(fc.constantFrom(0, 1, 2), { minLength: 1, maxLength: 6 }), (id, label, upper, gaps) => {
        const dress = zoneDress({ id, label });
        expect([null, 'flame', 'tomb', 'next', 'back', 'eye', 'quill', 'planchette']).toContain(dress.glyph);
        expect(dress.shape === 'seal').toBe(dress.glyph === 'eye' || dress.glyph === 'quill');
        expect(dress.shape === 'charm').toBe(dress.glyph === 'planchette');
        if (dress.glyph === null) expect(dress).toEqual({ glyph: null, shape: 'slab', weight: 'plain' });
        // Only letters a to z count, so upper case (for ASCII words), spaces and hyphens change nothing.
        const ascii = /^[\x00-\x7f]*$/.test(id + label);
        if (ascii) {
          expect(zoneDress({ id: dressedUp(id, upper, gaps), label: dressedUp(label, upper, gaps) })).toEqual(dress);
        }
      }),
      RUNS,
    );
  });

  const displayArb: fc.Arbitrary<DisplaySpec> = fc.record(
    {
      id: fc.oneof(fc.constantFrom('place', 'status', 'notes', '__proto__', ''), fc.string({ maxLength: 6 })),
      kind: fc.constantFrom('text', 'number', 'meter', 'image', 'notes'),
      label: fc.oneof(fc.constantFrom('Status', 'Lap'), fc.string({ maxLength: 8 })),
    },
    { requiredKeys: ['id', 'kind'] },
  );

  // Property 18 (kit-pad 16.1, 16.2): hero and lanterns.
  it('Property 18: one role per read-out, at most one hero and only in first place; hero parts join back; lanterns stay small', () => {
    fc.assert(
      fc.property(fc.array(displayArb, { maxLength: 8 }), fc.string({ maxLength: 24 }), (display, text) => {
        const roles = readoutRoles(display);
        expect(roles).toHaveLength(display.length);
        roles.forEach((role, index) => {
          const kind = display[index]?.kind;
          if (role === 'hero') {
            expect(index).toBe(0);
            expect(kind === 'text' || kind === 'number').toBe(true);
          }
          if (kind === 'meter' || kind === 'image' || kind === 'notes') expect(role).toBe(kind);
        });
        expect(roles.filter((role) => role === 'hero').length).toBeLessThanOrEqual(1);

        const { head, tail } = splitHero(text);
        expect(head).not.toMatch(/\s/);
        expect(tail).toBe(tail.trim());
        expect([head, tail].filter((part) => part !== '').join(' ')).toBe(text.trim().replace(/\s+/, ' '));

        const pips = pipsOf(text);
        if (pips !== null) {
          expect(pips.total).toBeGreaterThanOrEqual(MIN_PIPS);
          expect(pips.total).toBeLessThanOrEqual(MAX_PIPS);
          expect(pips.lit).toBeGreaterThanOrEqual(0);
          expect(pips.lit).toBeLessThanOrEqual(pips.total);
        }
      }),
      RUNS,
    );
  });

  // Property 20 (kit-pad 17.2): wait step is total.
  it('Property 20: any link and any attempt count give one real step; heard only when open, again only on a retry', () => {
    const linkArb = fc.constantFrom<Link>('idle', 'joining', 'open', 'reconnecting', 'lost', 'ended', 'no-table');
    fc.assert(
      fc.property(linkArb, fc.oneof(fc.integer({ min: -3, max: 40 }), anyNumber), (link, attempts) => {
        const step = waitStep(link, attempts);
        expect(['knock', 'again', 'heard']).toContain(step);
        expect(step === 'heard').toBe(link === 'open');
        if (step === 'again') expect(attempts).toBeGreaterThanOrEqual(1);
        if (link !== 'open' && Number.isFinite(attempts) && attempts >= 1) expect(step).toBe('again');
      }),
      RUNS,
    );
  });

  it('Property 18 (counts): any "n / m" with m from 2 to 6 gives m lanterns', () => {
    fc.assert(
      fc.property(fc.nat(99), fc.integer({ min: MIN_PIPS, max: MAX_PIPS }), fc.constantFrom(' / ', '/', ' of '), (n, m, sep) => {
        expect(pipsOf(`Lap ${n}${sep}${m}`)).toEqual({ lit: Math.min(n, m), total: m });
      }),
      RUNS,
    );
  });
});
