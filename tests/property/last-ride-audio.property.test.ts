import { describe, expect, it } from 'vitest';
import * as fc from 'fast-check';
import {
  BARS,
  FINISH_PHRASE,
  GAMEOVER_PHRASE,
  LAST_LAP,
  LAYERS,
  LEVELS,
  LOOP_STEPS,
  MAX_HZ,
  MIN_HZ,
  MUSIC_CEILING,
  MUSIC_LEVEL,
  SECTION_BARS,
  START,
  STATES,
  STEPS_PER_BAR,
  STEP_SECONDS,
  barsDiffer,
  due,
  follow,
  hz,
  inScale,
  loopNotes,
  notesAt,
  worstCase,
} from '../../apps/last-ride/src/audio/score';
import type { Follow, Signal } from '../../apps/last-ride/src/audio/score';
import { WAIL_GAP, WAIL_RANGES, wailAllowed, wailShape } from '../../apps/last-ride/src/audio/wail';

const RUNS = { numRuns: 200 };
const MASTER_LEVEL = 0.7; // synth.ts

describe('Last Ride audio properties', () => {
  // Property 1: every note of the loop is in the scale and in 30..2000 Hz. Validates Req 1.2.
  it('P1: every loop note is in D minor and in a sane range', () => {
    fc.assert(
      fc.property(fc.integer({ min: -100_000, max: 100_000 }), (k) => {
        for (const n of notesAt(k)) {
          if (n.midi === null) {
            expect(n.layer).toBe('tick');
            continue;
          }
          expect(inScale(n.midi)).toBe(true);
          expect(hz(n.midi)).toBeGreaterThanOrEqual(MIN_HZ);
          expect(hz(n.midi)).toBeLessThanOrEqual(MAX_HZ);
          expect(n.velocity).toBeGreaterThan(0);
          expect(n.velocity).toBeLessThanOrEqual(1);
          expect(n.steps).toBeGreaterThanOrEqual(1);
        }
      }),
      RUNS,
    );
    // And the whole loop at once, plus the stingers' range.
    for (const n of loopNotes()) if (n.midi !== null) expect(inScale(n.midi)).toBe(true);
    for (const n of [...FINISH_PHRASE, ...GAMEOVER_PHRASE]) {
      expect(hz(n.midi)).toBeGreaterThanOrEqual(MIN_HZ);
      expect(hz(n.midi)).toBeLessThanOrEqual(MAX_HZ);
    }
  });

  // Property 2: the bars add up: 32 bars of 8 steps, lead notes end inside their bar, the two sections differ. Validates Req 1.1.
  it('P2: the bars add up and the sections differ', () => {
    expect(LOOP_STEPS).toBe(BARS * STEPS_PER_BAR);
    expect(BARS).toBeGreaterThanOrEqual(16);
    fc.assert(
      fc.property(fc.integer({ min: 0, max: BARS - 1 }), (bar) => {
        const notes = Array.from({ length: STEPS_PER_BAR }, (_, s) => notesAt(bar * STEPS_PER_BAR + s).map((n) => ({ s, n }))).flat();
        expect(notes.some(({ n }) => n.layer === 'organ')).toBe(true);
        for (const { s, n } of notes) {
          if (n.layer === 'lead' || n.layer === 'organ') expect(s + n.steps).toBeLessThanOrEqual(STEPS_PER_BAR);
        }
        expect(barsDiffer(bar % SECTION_BARS, (bar % SECTION_BARS) + SECTION_BARS)).toBe(true);
      }),
      RUNS,
    );
  });

  // Property 3: notesAt wraps at the loop point. Validates Req 3.2.
  it('P3: the loop point is seamless', () => {
    fc.assert(
      fc.property(fc.integer({ min: -10_000, max: 10_000 }), fc.integer({ min: -20, max: 20 }), (k, loops) => {
        expect(notesAt(k + loops * LOOP_STEPS)).toEqual(notesAt(k));
        expect(notesAt(k)).toEqual(notesAt(((k % LOOP_STEPS) + LOOP_STEPS) % LOOP_STEPS));
      }),
      RUNS,
    );
  });

  // Property 4: across any run of windows, steps come in order, once each, with no gaps except late ones. Validates Req 3.2, 3.3.
  it('P4: the look-ahead schedule has no gaps or doubles across windows', () => {
    const horizon = 0.3;
    fc.assert(
      fc.property(
        fc.double({ min: 0, max: 1000, noNaN: true }),
        fc.integer({ min: 0, max: 2000 }),
        fc.array(fc.double({ min: 0, max: 0.2, noNaN: true }), { minLength: 1, maxLength: 120 }),
        (origin, startStep, gaps) => {
          let now = origin + startStep * STEP_SECONDS;
          const first = due(startStep, origin, now, horizon);
          let next = first.next;
          const all: number[] = [...first.steps];
          for (const g of gaps) {
            now += g;
            const r = due(next, origin, now, horizon);
            all.push(...r.steps);
            next = r.next;
            // Everything up to the horizon is handed out.
            expect(origin + next * STEP_SECONDS).toBeGreaterThanOrEqual(now + horizon - 1e-9);
          }
          // Small window steps never skip: the run is every step from the start, once, in order.
          all.forEach((k, i) => expect(k).toBe(startStep + i));
        },
      ),
      RUNS,
    );
  });

  it('P4b: after a stall, only late steps are skipped and the rest stay in order', () => {
    fc.assert(
      fc.property(
        fc.double({ min: 0, max: 1000, noNaN: true }),
        fc.integer({ min: 0, max: 500 }),
        fc.double({ min: 0, max: 60, noNaN: true }),
        (origin, next, stall) => {
          const now = origin + next * STEP_SECONDS + stall;
          const r = due(next, origin, now, 0.3);
          for (let i = 1; i < r.steps.length; i += 1) expect(r.steps[i]).toBe((r.steps[i - 1] ?? 0) + 1);
          for (const k of r.steps) {
            expect(k).toBeGreaterThanOrEqual(next);
            expect(origin + k * STEP_SECONDS).toBeGreaterThanOrEqual(now - STEP_SECONDS / 2 - 1e-9);
            expect(origin + k * STEP_SECONDS).toBeLessThan(now + 0.3);
          }
          expect(r.next).toBeGreaterThanOrEqual(next);
        },
      ),
      RUNS,
    );
  });

  // Property 5: levels in 0..1, and the worst case under the ceiling, under the master level. Validates Req 4.1, 4.2.
  it('P5: levels stay in 0..1 and the worst-case sum stays under the limit', () => {
    fc.assert(
      fc.property(fc.constantFrom(...STATES), fc.constantFrom(...LAYERS), (state, layer) => {
        expect(LEVELS[state][layer]).toBeGreaterThanOrEqual(0);
        expect(LEVELS[state][layer]).toBeLessThanOrEqual(1);
        expect(worstCase(state)).toBeLessThanOrEqual(1);
        expect(worstCase(state) * MUSIC_LEVEL).toBeLessThanOrEqual(MUSIC_CEILING);
        expect(MUSIC_CEILING).toBeLessThan(MASTER_LEVEL);
        if (state === 'title') expect(LEVELS.title[layer] > 0).toBe(layer === 'drone' || layer === 'box' || layer === 'lead');
      }),
      RUNS,
    );
  });

  // Property 6: the wail's shape stays in range for any random source. Validates Req 5.1, 5.2.
  it('P6: the ghost wail stays in its ranges for any seed', () => {
    fc.assert(
      fc.property(fc.array(fc.double({ noNaN: false }), { minLength: 1, maxLength: 20 }), (values) => {
        let i = 0;
        const w = wailShape(() => values[i++ % values.length] ?? 0);
        const within = (v: number, [lo, hi]: readonly [number, number]): void => {
          expect(v).toBeGreaterThanOrEqual(lo);
          expect(v).toBeLessThanOrEqual(hi);
        };
        within(w.seconds, WAIL_RANGES.seconds);
        within(w.baseHz, WAIL_RANGES.baseHz);
        within(w.peakRatio, WAIL_RANGES.peakRatio);
        within(w.endRatio, WAIL_RANGES.endRatio);
        within(w.riseShare, WAIL_RANGES.riseShare);
        within(w.vibratoHz, WAIL_RANGES.vibratoHz);
        within(w.vibratoCents, WAIL_RANGES.vibratoCents);
        within(w.formants[0], WAIL_RANGES.formant1);
        within(w.formants[1], WAIL_RANGES.formant2);
        within(w.breath, WAIL_RANGES.breath);
        within(w.peak, WAIL_RANGES.peak);
        expect([2, 3]).toContain(w.detune.length);
        for (const d of w.detune) within(d, WAIL_RANGES.detune);
        expect(w.peakRatio).toBeGreaterThan(1);
        expect(w.endRatio).toBeLessThan(1);
        expect(w.baseHz * w.peakRatio * Math.pow(2, 84 / 1200)).toBeLessThan(MAX_HZ);
      }),
      RUNS,
    );
  });

  // Property 7: wails let through are at least the gap apart. Validates Req 5.3.
  it('P7: bumps in a row never stack wails closer than the gap', () => {
    fc.assert(
      fc.property(fc.array(fc.double({ min: 0, max: 1, noNaN: true }), { minLength: 1, maxLength: 60 }), (gaps) => {
        let t = 0;
        let last: number | null = null;
        const played: number[] = [];
        for (const g of gaps) {
          t += g;
          if (wailAllowed(last, t)) {
            played.push(t);
            last = t;
          }
        }
        expect(played.length).toBeGreaterThanOrEqual(1);
        for (let i = 1; i < played.length; i += 1) expect((played[i] ?? 0) - (played[i - 1] ?? 0)).toBeGreaterThanOrEqual(WAIL_GAP);
      }),
      RUNS,
    );
  });

  // Property 8: follow gives a valid state for any signals; last only after a lap of 3+, title after a countdown. Validates Req 2.1-2.8.
  it('P8: the music follows the race sensibly for any signals', () => {
    const signal: fc.Arbitrary<Signal | null> = fc.oneof(
      fc.constant(null),
      fc.constant<Signal>({ kind: 'wake' }),
      fc.boolean().map<Signal>((on) => ({ kind: 'engine', on })),
      fc.constantFrom('countdown', 'go', 'finish', 'gameover', 'hit', 'bump', 'boost').map<Signal>((type) => ({ kind: 'event', type })),
      fc.integer({ min: -2, max: 9 }).map<Signal>((lap) => ({ kind: 'event', type: 'lap', lap })),
    );
    fc.assert(
      fc.property(fc.array(fc.tuple(fc.double({ min: 0, max: 3, noNaN: true }), signal), { maxLength: 80 }), (steps) => {
        let f: Follow = START;
        let t = 0;
        let sawBigLap = false;
        for (const [dt, s] of steps) {
          t += dt;
          f = follow(f, s, t);
          if (s?.kind === 'event' && (s.type === 'countdown' || s.type === 'go' || s.type === 'finish' || s.type === 'gameover')) sawBigLap = false;
          if (s?.kind === 'event' && s.type === 'lap' && (s.lap ?? 0) >= LAST_LAP) sawBigLap = true;
          expect(STATES).toContain(f.state);
          if (f.state === 'last') expect(sawBigLap).toBe(true);
          if (s?.kind === 'event' && s.type === 'countdown') expect(f.state).toBe('title');
          if (s?.kind === 'event' && s.type === 'go') expect(f.state).toBe('race');
          if (s?.kind === 'event' && (s.type === 'finish' || s.type === 'gameover')) expect(f.state).toBe('end');
        }
      }),
      RUNS,
    );
  });
});
