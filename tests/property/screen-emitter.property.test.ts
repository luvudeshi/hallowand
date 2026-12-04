import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { createEmitter } from '../../kit/src/screen/emitter';
import { GIVE_UP_MS, retryTimes, retryWait } from '../../kit/src/screen/reconnect';

type Step =
  | { type: 'on'; slot: number }
  | { type: 'off'; slot: number }
  | { type: 'emit'; offInside: number | null }
  | { type: 'seal' };

const SLOTS = 5;

const step: fc.Arbitrary<Step> = fc.oneof(
  { weight: 4, arbitrary: fc.record({ type: fc.constant('on' as const), slot: fc.nat(SLOTS - 1) }) },
  { weight: 3, arbitrary: fc.record({ type: fc.constant('off' as const), slot: fc.nat(SLOTS - 1) }) },
  {
    weight: 5,
    arbitrary: fc.record({
      type: fc.constant('emit' as const),
      offInside: fc.option(fc.nat(SLOTS - 1), { nil: null }),
    }),
  },
  { weight: 1, arbitrary: fc.constant({ type: 'seal' as const }) },
);

describe('kit-screen emitter and retry properties', () => {
  // Property 10 (kit-screen 7.1, 7.9): a handler is called for an emit if and only if it was
  // subscribed before that emit began and is not unsubscribed by the time its turn comes.
  // After seal() no handler is called.
  it('Property 10: unsubscribe is exact', () => {
    fc.assert(
      fc.property(fc.array(step, { maxLength: 40 }), (steps) => {
        const emitter = createEmitter(() => {});
        // The model: which slots are subscribed, in subscription order.
        let model: number[] = [];
        let sealed = false;
        const offs = new Map<number, () => void>();
        let called: number[] = [];
        let offInside: number | null = null;

        for (const s of steps) {
          if (s.type === 'on') {
            if (offs.has(s.slot)) continue;
            const slot = s.slot;
            offs.set(
              slot,
              emitter.on('status', () => {
                called.push(slot);
                // The first handler of an emit may unsubscribe another one mid-emit.
                if (offInside !== null && called.length === 1) offs.get(offInside)?.();
              }),
            );
            if (!sealed) model.push(slot);
          } else if (s.type === 'off') {
            offs.get(s.slot)?.();
            offs.delete(s.slot);
            model = model.filter((slot) => slot !== s.slot);
          } else if (s.type === 'seal') {
            emitter.seal();
            sealed = true;
            model = [];
          } else {
            called = [];
            offInside = s.offInside;
            emitter.emit('status', 'connected');
            const first = model[0];
            const removed = first !== undefined && s.offInside !== first ? s.offInside : null;
            expect(called).toEqual(model.filter((slot) => slot !== removed));
            if (first !== undefined && s.offInside !== null) {
              // The unsubscribe that ran inside the emit holds from now on.
              const gone = s.offInside;
              model = model.filter((slot) => slot !== gone);
              offs.delete(gone);
            }
            offInside = null;
          }
        }
      }),
      { numRuns: 300 },
    );
  });

  // Property 14 (kit-screen 8.2, 8.3): the retry times start 1000, 3000, 7000, rise strictly,
  // stay below the give-up time, and each gap is the wait for that attempt.
  it('Property 14: the retry schedule', () => {
    const times = retryTimes();
    expect(times.slice(0, 3)).toEqual([1000, 3000, 7000]);
    fc.assert(
      fc.property(fc.nat(times.length - 1), fc.integer({ min: -5, max: 500 }), (index, attempt) => {
        const at = times[index] ?? Number.NaN;
        const before = index === 0 ? 0 : (times[index - 1] ?? Number.NaN);
        expect(at).toBeLessThan(GIVE_UP_MS);
        expect(at - before).toBe(retryWait(index));
        expect(at).toBeGreaterThan(before);
        // Any attempt number gives one of the three waits, and waits never get shorter.
        expect([1000, 2000, 4000]).toContain(retryWait(attempt));
        expect(retryWait(attempt + 1)).toBeGreaterThanOrEqual(retryWait(attempt));
      }),
      { numRuns: 200 },
    );
    // One more attempt would land on or after the give-up time.
    expect((times[times.length - 1] ?? 0) + retryWait(times.length)).toBeGreaterThanOrEqual(GIVE_UP_MS);
  });
});
