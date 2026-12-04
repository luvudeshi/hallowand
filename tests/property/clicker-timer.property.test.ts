import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { formatClock, parseClock } from '../../apps/clicker/src/logic/clock';
import { createTimer, elapsedMs, pauseTimer, startTimer } from '../../apps/clicker/src/logic/timer';

const RUNS = { numRuns: 200 };

const stepsArb = fc.array(
  fc.record({ action: fc.constantFrom('start', 'pause'), dt: fc.integer({ min: 0, max: 100_000 }) }),
  { maxLength: 40 },
);

describe('clicker timer properties', () => {
  // Property 8 (clicker-logic 4.2, 4.3, 4.4, 4.6): elapsed time is the sum of the running intervals
  it('elapsed equals the sum of running intervals, never negative, never decreasing', () => {
    fc.assert(
      fc.property(stepsArb, fc.integer({ min: 0, max: 1_000_000 }), fc.integer({ min: 0, max: 1_000_000 }), (steps, t0, tail) => {
        // An independent model: a list of closed intervals plus the open start.
        let now = t0;
        let timer = createTimer();
        let modelTotal = 0;
        let modelStart: number | null = null;

        for (const { action, dt } of steps) {
          now += dt;
          if (action === 'start') {
            const before = timer;
            timer = startTimer(timer, now);
            if (modelStart === null) modelStart = now;
            else expect(timer).toBe(before);
          } else {
            const before = timer;
            timer = pauseTimer(timer, now);
            if (modelStart !== null) {
              modelTotal += now - modelStart;
              modelStart = null;
            } else {
              expect(timer).toBe(before);
            }
          }
          const expected = modelTotal + (modelStart === null ? 0 : now - modelStart);
          expect(elapsedMs(timer, now)).toBe(expected);
          expect(elapsedMs(timer, now)).toBeGreaterThanOrEqual(0);
        }

        // Later and later readings never go down.
        let last = elapsedMs(timer, now);
        for (let i = 1; i <= 5; i++) {
          const reading = elapsedMs(timer, now + i * tail);
          expect(reading).toBeGreaterThanOrEqual(last);
          last = reading;
        }
        // A reading from before the last change gives the banked time at least, and is never negative.
        expect(elapsedMs(timer, now - 10_000_000)).toBeGreaterThanOrEqual(0);
      }),
      RUNS,
    );
  });

  // Property 8 (clicker-logic 4.6): a `now` before the start adds nothing
  it('a reading before the start adds nothing', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 1e9 }), fc.integer({ min: 1, max: 1e9 }), (start, back) => {
        const t = startTimer(createTimer(), start);
        expect(elapsedMs(t, start - back)).toBe(0);
      }),
      RUNS,
    );
  });
});

describe('clicker clock properties', () => {
  // Property 9 (clicker-logic 4.8, 4.10): seconds -> mm:ss -> seconds round-trips
  it('parseClock(formatClock(s)) === s for whole seconds', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 10_000_000 }), (s) => {
        const text = formatClock(s);
        expect(text).toMatch(/^\d{2,}:[0-5]\d$/);
        expect(parseClock(text)).toBe(s);
      }),
      RUNS,
    );
  });

  // Property 9 (clicker-logic 4.8, 4.9): any number gives a well-formed clock
  it('formats any double as a well-formed clock', () => {
    fc.assert(
      fc.property(fc.double({ noNaN: false }), (s) => {
        const text = formatClock(s);
        expect(text).toMatch(/^\d{2,}:[0-5]\d$/);
        if (Number.isFinite(s) && s < 1e15) expect(text).toBe(formatClock(Math.floor(Math.max(0, s))));
        if (!Number.isFinite(s)) expect(text).toBe('00:00');
      }),
      RUNS,
    );
  });

  // Property 9 (clicker-logic 4.8): minutes are total minutes, and seconds are 00..59
  it('shows total minutes and two-digit seconds', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 10_000_000 }), (s) => {
        const [mm, ss] = formatClock(s).split(':');
        expect(Number(mm)).toBe(Math.floor(s / 60));
        expect(Number(ss)).toBe(s % 60);
      }),
      RUNS,
    );
  });

  // Property 9 (clicker-logic 4.11): text that is not mm:ss is rejected
  it('parseClock rejects other text', () => {
    fc.assert(
      fc.property(fc.string(), (text) => {
        fc.pre(!/^\d{2,}:[0-5]\d$/.test(text));
        expect(parseClock(text)).toBeNull();
      }),
      RUNS,
    );
  });
});
