import { describe, expect, it } from 'vitest';
import * as fc from 'fast-check';
import { MAX_DT, ROAD_HALF_WIDTH } from '../../apps/last-ride/src/logic';
import {
  BOOST_EASE_SECONDS,
  BOOST_FACTOR,
  SPIN_SECONDS,
  createRace,
  stepRace,
} from '../../apps/last-ride/src/race';
import type { RaceConfig, RaceInput, RaceState, Rival } from '../../apps/last-ride/src/race';
import { boostFactor } from '../../apps/last-ride/src/race/boost';
import { SPIN_PACE } from '../../apps/last-ride/src/race/constants';
import { stepRival, targetSpeed } from '../../apps/last-ride/src/race/rivals';
import type { RivalContext } from '../../apps/last-ride/src/race/rivals';

// Properties 24 to 27 of the race spec (#61, "Feel"): the spin, the bump never hurting the
// player's place on the road, the race without contact, and the eased burst.

const RUNS = { numRuns: 200 };
const EPS = 1e-9;

const seedArb = fc.integer({ min: 0, max: 2 ** 32 - 1 });
const configArb: fc.Arbitrary<Partial<RaceConfig>> = fc.record({
  laps: fc.integer({ min: 1, max: 3 }),
  lapLength: fc.constantFrom(50, 80, 150, 400),
  rivals: fc.constantFrom(7, 7, 7, 3, 1, 0),
  countdown: fc.constantFrom(0, 0, 0.25),
  curveScale: fc.constantFrom(1, 1, 0),
  autoDrift: fc.constantFrom(true, true, false),
  rivalPace: fc.constantFrom(1, 1, 0.5, 1.5),
});
const inputArb: fc.Arbitrary<RaceInput> = fc.record({
  steer: fc.oneof(fc.constant(0), fc.constantFrom(-1, 1, -0.7, 0.7), fc.double({ min: -1, max: 1, noNaN: true })),
  gas: fc.integer({ min: 0, max: 9 }).map((n) => n > 0),
  brake: fc.integer({ min: 0, max: 14 }).map((n) => n === 0),
  drift: fc.boolean(),
  shake: fc.integer({ min: 0, max: 5 }).map((n) => n === 0),
});
type Step = readonly [RaceInput, number];
const runArb: fc.Arbitrary<Step[]> = fc
  .array(fc.tuple(inputArb, fc.double({ min: 0, max: MAX_DT, noNaN: true }), fc.integer({ min: 1, max: 25 })), {
    minLength: 5,
    maxLength: 30,
  })
  .map((stretches) => stretches.flatMap(([input, dt, hold]) => Array.from({ length: hold }, (): Step => [input, 0.02 + dt])));

function trace(start: RaceState, steps: readonly Step[]): RaceState[] {
  const states = [start];
  let s = start;
  for (const [input, dt] of steps) {
    s = stepRace(s, input, dt);
    states.push(s);
  }
  return states;
}

function contextOf(s: RaceState): RivalContext {
  return {
    seed: s.seed,
    curveScale: s.config.curveScale,
    rivalPace: s.config.rivalPace,
    game: s.game,
    playerSpeed: s.game.speed,
    time: s.time,
    raceDistance: s.raceDistance,
  };
}

describe('last-ride-race feel properties (#61)', () => {
  // Property 24 (17.1): a spinning rival keeps its lane and line, its spin runs down by dt and
  // never past SPIN_SECONDS, and when it is faster than its spin target it slows.
  it('Property 24: a rammed rival slows, spins for a bounded time and recovers', () => {
    fc.assert(
      fc.property(
        seedArb,
        fc.integer({ min: 0, max: 6 }),
        fc.double({ min: 0, max: SPIN_SECONDS, noNaN: true }),
        fc.double({ min: 0, max: 40, noNaN: true }),
        fc.double({ min: 0, max: 600, noNaN: true }),
        fc.double({ min: 0.001, max: MAX_DT, noNaN: true }),
        (seed, index, spin, speed, z, dt) => {
          const race = createRace(seed, { countdown: 0 });
          const start = race.rivals[index];
          if (start === undefined) return;
          const rival: Rival = { ...start, z, speed, spin, bump: spin };
          const ctx = contextOf(race);
          const next = stepRival(rival, race.rivals, ctx, dt);
          expect(next.spin).toBeDefined();
          const left = next.spin ?? 0;
          expect(left).toBeGreaterThanOrEqual(0);
          expect(left).toBeLessThanOrEqual(SPIN_SECONDS);
          expect(left).toBeCloseTo(Math.max(0, spin - dt), 12);
          if (spin > 0) {
            expect(next.lane).toBe(rival.lane);
            expect(next.x).toBe(rival.x);
            const target = targetSpeed(rival, ctx.game.distance, ctx.rivalPace) * SPIN_PACE;
            if (speed > target + EPS) expect(next.speed).toBeLessThan(speed);
            expect(next.speed).toBeLessThanOrEqual(Math.max(speed, target) + EPS);
          }
          // Recovered: a spin that ran out stays out until the next bump.
          if (left === 0) {
            const after = stepRival(next, race.rivals, ctx, dt);
            expect(after.spin).toBe(0);
          }
        },
      ),
      RUNS,
    );
  });

  // Property 24, in a race: every bump starts a spin of SPIN_SECONDS on that rival, and a spin
  // only ever starts on a bump.
  it('Property 24: spins start exactly on bumps', () => {
    fc.assert(
      fc.property(seedArb, configArb, runArb, (seed, config, steps) => {
        const states = trace(createRace(seed, config), steps);
        for (let i = 1; i < states.length; i += 1) {
          const a = states[i - 1] as RaceState;
          const b = states[i] as RaceState;
          const bumped = new Set(b.events.flatMap((e) => (e.type === 'bump' ? [e.rival] : [])));
          for (const r of b.rivals) {
            const old = a.rivals.find((o) => o.id === r.id);
            const grew = (r.spin ?? 0) > (old?.spin ?? 0) + EPS;
            expect(grew).toBe(bumped.has(r.id));
            if (bumped.has(r.id)) expect(r.spin).toBe(SPIN_SECONDS);
          }
        }
      }),
      RUNS,
    );
  });

  // Property 25 (17.1, 12.3): ramming never moves the player backwards or off the road.
  it('Property 25: a bump never moves the player backwards or off the road', () => {
    fc.assert(
      fc.property(seedArb, configArb, runArb, (seed, config, steps) => {
        const states = trace(createRace(seed, config), steps);
        for (let i = 1; i < states.length; i += 1) {
          const a = states[i - 1] as RaceState;
          const b = states[i] as RaceState;
          if (!b.events.some((e) => e.type === 'bump')) continue;
          expect(b.game.distance).toBeGreaterThanOrEqual(a.game.distance);
          expect(Math.abs(b.game.x)).toBeLessThanOrEqual(ROAD_HALF_WIDTH);
          expect(b.game.offroad).toBe(false);
        }
      }),
      RUNS,
    );
  });

  // Property 26 (17.1): with no bump, no rival ever has a spin or a bump timer.
  it('Property 26: the race without contact has no spins', () => {
    fc.assert(
      fc.property(seedArb, configArb, runArb, (seed, config, steps) => {
        const states = trace(createRace(seed, config), steps);
        const bumps = states.some((s) => s.events.some((e) => e.type === 'bump'));
        if (bumps) return;
        for (const s of states) {
          for (const r of s.rivals) {
            expect(r.spin).toBeUndefined();
            expect(r.bump).toBe(0);
          }
        }
      }),
      RUNS,
    );
  });

  // Property 27 (17.6): a burst's factor is full until its last BOOST_EASE_SECONDS, then falls
  // to 1 without a jump: it never rises as time runs out and stays within 1..full.
  it('Property 27: a burst eases out', () => {
    fc.assert(
      fc.property(
        fc.constantFrom(1, 2, 3) as fc.Arbitrary<1 | 2 | 3>,
        fc.double({ min: 0, max: 4, noNaN: true }),
        fc.double({ min: 0, max: 0.1, noNaN: true }),
        (tier, remaining, less) => {
          const full = BOOST_FACTOR[tier];
          const now = boostFactor(tier, remaining);
          const later = boostFactor(tier, Math.max(0, remaining - less));
          expect(now).toBeGreaterThanOrEqual(1);
          expect(now).toBeLessThanOrEqual(full);
          expect(later).toBeLessThanOrEqual(now + EPS);
          if (remaining >= BOOST_EASE_SECONDS) expect(now).toBe(full);
          // No jump: over `less` seconds the factor moves at most its slope's bound (1.5 / ease).
          expect(now - later).toBeLessThanOrEqual(((full - 1) * 1.5 * less) / BOOST_EASE_SECONDS + EPS);
          expect(boostFactor(tier, 0)).toBe(1);
        },
      ),
      RUNS,
    );
  });
});
