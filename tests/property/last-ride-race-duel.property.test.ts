// Properties 18 to 22 of .kiro/specs/last-ride-race/design.md ("Two players", #53).
import { describe, expect, it } from 'vitest';
import * as fc from 'fast-check';
import { MAX_DT, ROAD_HALF_WIDTH } from '../../apps/last-ride/src/logic';
import {
  DUEL_RIVALS,
  RIVAL_HALF_WIDTH,
  autopilot,
  createDuel,
  createRace,
  duelStandings,
  seatView,
  standings,
  stepDuel,
  stepRace,
  tierOf,
} from '../../apps/last-ride/src/race';
import type { DuelState, RaceConfig, RaceInput, RaceState, Seat } from '../../apps/last-ride/src/race';

const RUNS = { numRuns: 200 };
const SEATS: readonly Seat[] = [0, 1];
const IDLE: RaceInput = { steer: 0, gas: false, brake: false };

// ---- generators -----------------------------------------------------------------------------

const seedArb = fc.integer({ min: 0, max: 2 ** 32 - 1 });

const configArb: fc.Arbitrary<Partial<RaceConfig>> = fc.record({
  laps: fc.integer({ min: 1, max: 3 }),
  lapLength: fc.constantFrom(50, 80, 150, 400),
  rivals: fc.constantFrom(7, 6, 6, 6, 3, 1, 0),
  countdown: fc.constantFrom(0, 0, 0.25, 3),
  curveScale: fc.constantFrom(1, 1, 0),
  autoDrift: fc.constantFrom(true, true, false),
  rivalPace: fc.constantFrom(1, 1, 0.5, 1.5),
});

const steerArb = fc.oneof(
  { weight: 2, arbitrary: fc.constant(0) },
  { weight: 3, arbitrary: fc.constantFrom(-1, 1, -0.7, 0.7) },
  { weight: 3, arbitrary: fc.double({ min: -1, max: 1, noNaN: true }) },
);
const inputArb: fc.Arbitrary<RaceInput> = fc.record({
  steer: steerArb,
  gas: fc.integer({ min: 0, max: 9 }).map((n) => n > 0),
  brake: fc.integer({ min: 0, max: 14 }).map((n) => n === 0),
  drift: fc.boolean(),
  shake: fc.integer({ min: 0, max: 5 }).map((n) => n === 0),
});
const dtArb = fc.double({ min: 0, max: MAX_DT, noNaN: true });

type Step = readonly [RaceInput, RaceInput, number];

/** Stretches of held input for both seats, so drifts last and boosts fire. */
const runArb: fc.Arbitrary<Step[]> = fc
  .array(fc.tuple(inputArb, inputArb, dtArb, fc.integer({ min: 1, max: 20 })), { minLength: 1, maxLength: 30 })
  .map((stretches) => stretches.flatMap(([a, b, dt, hold]) => Array.from({ length: hold }, (): Step => [a, b, dt])));

function trace(start: DuelState, steps: readonly Step[]): DuelState[] {
  const states = [start];
  let s = start;
  for (const [a, b, dt] of steps) {
    s = stepDuel(s, [a, b], dt);
    states.push(s);
  }
  return states;
}

function ok(condition: boolean, message: string): void {
  if (!condition) throw new Error(message);
}

const stoppedPhase = (phase: string): boolean => phase === 'finished' || phase === 'dnf';

/** A seat view without the other human: what a one-player race with the same rivals would hold. */
function withoutGuest(view: RaceState): RaceState {
  const rivals = view.rivals.filter((r) => r.seat === undefined);
  return { ...view, rivals, racers: rivals.length + 1, config: { ...view.config, rivals: rivals.length } };
}

/** Requirement 7.2 and 16.11 written out again: who is ahead of the seat in its own view. */
function aheadOf(view: RaceState, seat: Seat): number {
  return view.rivals.filter((r) => {
    const human = r.seat !== undefined;
    if (r.finishTime !== null) {
      if (view.finishTime === null) return true;
      return r.finishTime < view.finishTime || (human && r.finishTime === view.finishTime && (r.seat as Seat) < seat);
    }
    if (view.finishTime !== null) return false;
    return r.z > view.game.distance || (human && r.z === view.game.distance && (r.seat as Seat) < seat);
  }).length;
}

function checkView(state: DuelState, seat: Seat): void {
  const v = seatView(state, seat);
  const me = state.seats[seat];
  ok(v.game === me.game, 'seat view copied the game');
  ok(v.racers === v.rivals.length + 1, `racers ${v.racers} for ${v.rivals.length} rivals`);
  ok(v.position === 1 + aheadOf(v, seat), `seat ${seat} position ${v.position}, ahead ${aheadOf(v, seat)}`);
  const places = [v.position, ...v.rivals.map((r) => r.place)].sort((a, b) => a - b);
  ok(
    places.every((p, i) => p === i + 1),
    `places ${places.join(',')}`,
  );
  const table = standings(v);
  ok(
    table.every((row, i) => row.place === i + 1),
    'standings out of order',
  );
  const kinds = new Set(v.rivals.map((r) => r.kind));
  ok(kinds.size === v.rivals.length, 'a kind appears twice');
  const guests = v.rivals.filter((r) => r.seat !== undefined);
  ok(guests.length === 1 && guests[0]?.seat !== seat, 'the other human is not there once');
  for (const r of v.rivals) {
    ok(Math.abs(r.x) + RIVAL_HALF_WIDTH <= ROAD_HALF_WIDTH + 1e-9, `kart ${r.id} off the road at ${r.x}`);
    ok(r.speed >= 0, `kart ${r.id} speed ${r.speed}`);
  }
  ok(v.boost.charge >= 0 && v.boost.charge <= 1 && v.boost.tier === tierOf(v.boost.charge), 'charge');
  ok(v.lap === Math.min(v.laps, Math.floor(v.game.distance / v.lapLength) + 1), `lap ${v.lap}`);
  ok(v.lap >= 1 && v.lap <= v.laps, `lap ${v.lap} of ${v.laps}`);
}

// ---- the generators reach the interesting parts ----------------------------------------------

describe('two-player generators', () => {
  it('produce bumps, passes of the other human, laps, hits, finishes and a finished race', () => {
    const seen = new Set<string>();
    const phases = new Set<string>();
    let humanPasses = 0;
    const long = runArb.map((steps) => steps.map(([a, b, dt]): Step => [a, b, 0.05 + dt / 2]));
    const sample = fc.sample(fc.tuple(seedArb, configArb, long), { seed: 2026, numRuns: 80 });
    for (const [seed, config, steps] of sample) {
      for (const s of trace(createDuel(seed, config), steps)) {
        phases.add(s.phase);
        for (const n of SEATS) {
          for (const e of s.seats[n].events) {
            seen.add(e.type);
            if ((e.type === 'overtake' || e.type === 'overtaken') && e.rival === s.guest.id) humanPasses += 1;
          }
          phases.add(s.seats[n].phase);
        }
      }
    }
    for (const type of ['countdown', 'go', 'drift-start', 'boost', 'bump', 'overtake', 'overtaken', 'lap', 'finish', 'hit', 'candle', 'lantern']) {
      expect(seen, `no '${type}' event in the sample`).toContain(type);
    }
    expect(humanPasses).toBeGreaterThan(0);
    expect(phases).toContain('over');
    expect(phases).toContain('finished');
  });
});

// ---- properties -----------------------------------------------------------------------------

describe('last-ride-race two-player properties', () => {
  // Property 18 (last-ride-race 16.1, 16.3, 16.5, 16.6, 16.12): with seat 1 idle, seat 0 gets the
  // one-player race with the same rivals, step for step, until seat 0 stops.
  it('Property 18: idle second seat', () => {
    fc.assert(
      fc.property(seedArb, configArb, runArb, (seed, config, steps) => {
        const rivals = Math.min(DUEL_RIVALS, Math.max(0, config.rivals ?? DUEL_RIVALS));
        let one = createRace(seed, { ...config, rivals });
        let duel = createDuel(seed, config);
        expect(withoutGuest(seatView(duel, 0))).toEqual(one);
        for (const [a, , dt] of steps) {
          one = stepRace(one, a, dt);
          duel = stepDuel(duel, [a, IDLE], dt);
          expect(withoutGuest(seatView(duel, 0))).toEqual(one);
          if (stoppedPhase(one.phase)) break;
        }
      }),
      RUNS,
    );
  }, 120000);

  // Property 19 (last-ride-race 16.3, 16.9, 16.11): both seat views are valid one-player states
  it('Property 19: seat views are one-player states', () => {
    fc.assert(
      fc.property(seedArb, configArb, runArb, (seed, config, steps) => {
        for (const s of trace(createDuel(seed, config), steps)) {
          checkView(s, 0);
          checkView(s, 1);
        }
      }),
      RUNS,
    );
  }, 120000);

  // Property 20 (last-ride-race 16.2, 16.3, 16.4, 16.5): each seat drives itself
  it('Property 20a: with no rivals, a seat does not depend on the other seat', () => {
    const own = (s: DuelState, n: Seat) => {
      const x = s.seats[n];
      return {
        game: x.game,
        phase: x.phase,
        lap: x.lap,
        drift: x.drift,
        boost: x.boost,
        bump: x.bump,
        clean: x.clean,
        finishTime: x.finishTime,
        events: x.events.filter((e) => e.type !== 'overtake' && e.type !== 'overtaken' && e.type !== 'finish'),
      };
    };
    fc.assert(
      fc.property(seedArb, configArb, runArb, fc.array(fc.tuple(inputArb, inputArb)), (seed, config, steps, swaps) => {
        let a = createDuel(seed, { ...config, rivals: 0 });
        let b = a;
        let c = a;
        steps.forEach(([i0, i1, dt], k) => {
          const pair = swaps[k % Math.max(1, swaps.length)];
          a = stepDuel(a, [i0, i1], dt);
          b = stepDuel(b, [i0, pair ? pair[0] : IDLE], dt); // seat 1 plays something else
          c = stepDuel(c, [pair ? pair[1] : IDLE, i1], dt); // seat 0 plays something else
          expect(own(b, 0)).toEqual(own(a, 0));
          expect(own(c, 1)).toEqual(own(a, 1));
        });
      }),
      RUNS,
    );
  }, 120000);

  it('Property 20b: candles and charge change only from the seat\'s own driving', () => {
    fc.assert(
      fc.property(seedArb, configArb, runArb, (seed, config, steps) => {
        const states = trace(createDuel(seed, config), steps);
        for (let i = 1; i < states.length; i += 1) {
          for (const n of SEATS) {
            const before = (states[i - 1] as DuelState).seats[n];
            const after = (states[i] as DuelState).seats[n];
            const hits = after.events.filter((e) => e.type === 'hit').length;
            const relit = after.events.filter((e) => e.type === 'candle').length;
            ok(after.game.lives === before.game.lives - hits + relit, `seat ${n} candles`);
            const lantern = after.events.some((e) => e.type === 'lantern');
            ok(after.boost.charge <= before.boost.charge + 1e-12 || after.drift.active || lantern, `seat ${n} charge`);
            if (stoppedPhase(before.phase)) ok(after.game === before.game && after.events.length === 0, `seat ${n} moved after it stopped`);
          }
        }
      }),
      RUNS,
    );
  }, 120000);

  // Property 21 (last-ride-race 16.8, 16.10): with the autopilot in both seats the race ends,
  // and one table lists every kart once
  it('Property 21: both can finish', () => {
    fc.assert(
      fc.property(seedArb, fc.constantFrom<'steady' | 'bold'>('steady', 'bold'), fc.constantFrom<'steady' | 'bold'>('steady', 'bold'), (seed, s0, s1) => {
        let d = createDuel(seed, { laps: 1, lapLength: 300, countdown: 0 });
        for (let i = 0; i < 30 * 120 && d.phase !== 'over'; i += 1) {
          d = stepDuel(d, [autopilot(seatView(d, 0), s0), autopilot(seatView(d, 1), s1)], 1 / 30);
        }
        expect(d.phase).toBe('over');
        expect(d.seats.every((s) => s.finished)).toBe(true);
        const table = duelStandings(d);
        expect(table).toHaveLength(8);
        expect(table.map((r) => r.place)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
        expect(table.filter((r) => r.seat !== null).map((r) => r.seat).sort()).toEqual([0, 1]);
        expect(new Set(table.map((r) => r.name)).size).toBe(8);
      }),
      RUNS,
    );
  }, 120000);

  // Property 22 (last-ride-race 16.1): determinism, and stepDuel and seatView leave their arguments alone
  it('Property 22: determinism and purity', () => {
    fc.assert(
      fc.property(seedArb, configArb, runArb, (seed, config, steps) => {
        expect(trace(createDuel(seed, config), steps)).toEqual(trace(createDuel(seed, config), steps));
        let s = createDuel(seed, config);
        for (const [a, b, dt] of steps) {
          const copy = structuredClone(s);
          const inputs = [{ ...a }, { ...b }];
          seatView(s, 0);
          seatView(s, 1);
          const next = stepDuel(s, [a, b], dt);
          expect(s).toEqual(copy);
          expect([a, b]).toEqual(inputs);
          s = next;
        }
      }),
      { numRuns: 200 },
    );
  }, 120000);
});
