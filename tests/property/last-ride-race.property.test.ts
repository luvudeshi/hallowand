import { describe, expect, it } from 'vitest';
import * as fc from 'fast-check';
import { MAX_DT, ROAD_HALF_WIDTH } from '../../apps/last-ride/src/logic';
import {
  BAND_FAST,
  BAND_NEAR,
  BAND_SLOW,
  BOOST_FACTOR,
  BOOST_SECONDS,
  BUMP_PACE,
  RIVAL_HALF_WIDTH,
  createRace,
  standings,
  stepRace,
  tierOf,
} from '../../apps/last-ride/src/race';
import type { RaceConfig, RaceInput, RaceState, Rival } from '../../apps/last-ride/src/race';
import { rubberBand, targetSpeed } from '../../apps/last-ride/src/race/rivals';
import { boostFactor } from '../../apps/last-ride/src/race/boost';
import { bumpTrim } from '../../apps/last-ride/src/race/race';

const RUNS = { numRuns: 200 };
const EPS = 1e-9;

// ---- generators -----------------------------------------------------------------------------

const seedArb = fc.integer({ min: 0, max: 2 ** 32 - 1 });

// Short races, so that many runs reach the line. Mostly a full field, mostly no countdown.
const configArb: fc.Arbitrary<Partial<RaceConfig>> = fc.record({
  laps: fc.integer({ min: 1, max: 3 }),
  lapLength: fc.constantFrom(50, 80, 150, 400),
  rivals: fc.constantFrom(7, 7, 7, 3, 1, 0),
  countdown: fc.constantFrom(0, 0, 0.25, 3),
  curveScale: fc.constantFrom(1, 1, 0),
  autoDrift: fc.constantFrom(true, true, false),
  rivalPace: fc.constantFrom(1, 1, 0.5, 1.5),
});

const steerArb = fc.oneof(
  { weight: 2, arbitrary: fc.constant(0) },
  { weight: 3, arbitrary: fc.constantFrom(-1, 1, -0.7, 0.7) }, // hard enough to drift
  { weight: 3, arbitrary: fc.double({ min: -1, max: 1, noNaN: true }) },
);
const inputArb: fc.Arbitrary<RaceInput> = fc.record({
  steer: steerArb,
  gas: fc.integer({ min: 0, max: 9 }).map((n) => n > 0), // mostly on
  brake: fc.integer({ min: 0, max: 14 }).map((n) => n === 0), // rarely on
  drift: fc.boolean(),
  shake: fc.integer({ min: 0, max: 5 }).map((n) => n === 0),
});
const dtArb = fc.double({ min: 0, max: MAX_DT, noNaN: true });

type Step = readonly [RaceInput, number];

/**
 * A run is a list of stretches: one input held for a number of steps. Holding an input is what
 * lets a drift last, a charge build and a boost fire, which single random steps would never do.
 */
function stepsArb(minStretches: number, maxStretches: number, maxHold: number): fc.Arbitrary<Step[]> {
  const stretch = fc.tuple(inputArb, dtArb, fc.integer({ min: 1, max: maxHold }));
  return fc
    .array(stretch, { minLength: minStretches, maxLength: maxStretches })
    .map((stretches) => stretches.flatMap(([input, dt, hold]) => Array.from({ length: hold }, (): Step => [input, dt])));
}
const runArb = stepsArb(1, 30, 20); // up to 600 steps
const longRunArb = stepsArb(25, 45, 30).map((steps) =>
  // Long, quick steps: these races reach the finish or run out of lives.
  steps.map(([input, dt]): Step => [input, 0.05 + dt / 2]),
);

/** Every state of a run: the start, then the result of each step. */
function trace(start: RaceState, steps: readonly Step[]): RaceState[] {
  const states = [start];
  let s = start;
  for (const [input, dt] of steps) {
    s = stepRace(s, input, dt);
    states.push(s);
  }
  return states;
}

function pairs(states: RaceState[]): Array<[RaceState, RaceState]> {
  const out: Array<[RaceState, RaceState]> = [];
  for (let i = 1; i < states.length; i += 1) out.push([states[i - 1] as RaceState, states[i] as RaceState]);
  return out;
}

const ended = (s: RaceState): boolean => s.phase === 'finished' || s.phase === 'dnf';
const count = (s: RaceState, type: string): number => s.events.filter((e) => e.type === type).length;

/** The rule of requirement 7.2, written out again here so the test does not lean on the code under test. */
function rivalsAhead(s: RaceState): number {
  return s.rivals.filter((r) => {
    if (r.finishTime !== null) return s.finishTime === null || r.finishTime < s.finishTime;
    return s.finishTime === null && r.z > s.game.distance;
  }).length;
}

function checkPosition(s: RaceState): void {
  expect(Number.isInteger(s.position)).toBe(true);
  expect(s.position).toBeGreaterThanOrEqual(1);
  expect(s.position).toBeLessThanOrEqual(s.racers);
  expect(s.racers).toBe(s.rivals.length + 1);
  expect(s.position).toBe(1 + rivalsAhead(s));
  if (s.finishTime === null && s.rivals.every((r) => !r.finished)) {
    expect(s.position).toBe(1 + s.rivals.filter((r) => r.z > s.game.distance).length);
  }
}

/** A plain check for the hot loops: `expect` is slow when called a million times. */
function ok(condition: boolean, message: string): void {
  if (!condition) throw new Error(message);
}

function checkRivalsOnRoad(s: RaceState): void {
  for (const r of s.rivals) {
    ok(Math.abs(r.x) + RIVAL_HALF_WIDTH <= ROAD_HALF_WIDTH + EPS, `rival ${r.id} left the road: x = ${r.x}`);
    ok(r.speed >= 0, `rival ${r.id} has speed ${r.speed}`);
  }
}

function checkCharge(s: RaceState): void {
  expect(s.boost.charge).toBeGreaterThanOrEqual(0);
  expect(s.boost.charge).toBeLessThanOrEqual(1);
  expect(s.boost.tier).toBe(tierOf(s.boost.charge));
}

/** Walk a state and fail on any number that is NaN or infinite. */
function expectFinite(value: unknown, path = 'state'): void {
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new Error(`${path} is ${value}`);
  } else if (Array.isArray(value)) {
    value.forEach((v, i) => expectFinite(v, `${path}[${i}]`));
  } else if (value !== null && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) expectFinite(v, `${path}.${k}`);
  }
}

// ---- the generators reach the interesting parts ----------------------------------------------

describe('race generators', () => {
  // The kerb keeps the kart on the road and three candles rarely all go out, so random play no
  // longer reaches 'offroad', 'gameover' or 'dnf'. tests/unit/last-ride-race.test.ts and the
  // last-ride-race-fair tests reach the end of a race by candles on purpose.
  it('produce drifts, boosts, bumps, passes, laps, hits, relit candles and finishes', () => {
    const seen = new Set<string>();
    const phases = new Set<string>();
    const sample = fc.sample(fc.tuple(seedArb, configArb, longRunArb), { seed: 2026, numRuns: 60 });
    for (const [seed, config, steps] of sample) {
      for (const s of trace(createRace(seed, config), steps)) {
        for (const e of s.events) seen.add(e.type);
        phases.add(s.phase);
      }
    }
    for (const type of [
      'countdown',
      'go',
      'drift-start',
      'drift-end',
      'charge',
      'boost',
      'boost-end',
      'bump',
      'overtake',
      'overtaken',
      'lap',
      'finish',
      'hit',
      'candle',
      'lantern',
    ]) {
      expect(seen, `no '${type}' event in the sample`).toContain(type);
    }
    expect([...phases].sort()).toEqual(['countdown', 'finished', 'racing']);
  });
});

// ---- properties -----------------------------------------------------------------------------

describe('last-ride-race properties', () => {
  // Property 1 (last-ride-race 1.4): same seed, config and inputs give the same race
  it('Property 1: determinism', () => {
    fc.assert(
      fc.property(seedArb, configArb, runArb, (seed, config, steps) => {
        const a = trace(createRace(seed, config), steps);
        const b = trace(createRace(seed, config), steps);
        expect(a).toEqual(b);
      }),
      RUNS,
    );
  }, 60000);

  // Property 2 (last-ride-race 1.3, 1.6): stepRace changes neither the state nor the input it is given
  it('Property 2: purity', () => {
    fc.assert(
      fc.property(seedArb, configArb, runArb, (seed, config, steps) => {
        let s = createRace(seed, config);
        for (const [input, dt] of steps) {
          const stateCopy = structuredClone(s);
          const inputCopy = { ...input };
          const next = stepRace(s, input, dt);
          expect(s).toEqual(stateCopy);
          expect(input).toEqual(inputCopy);
          s = next;
        }
        expect(JSON.parse(JSON.stringify(s))).toEqual(s);
      }),
      RUNS,
    );
  }, 60000);

  // Property 3 (last-ride-race 1.2, 1.5): hostile numbers never produce NaN or break an invariant
  it('Property 3: hostile values', () => {
    const wild = fc.oneof(fc.double(), fc.constantFrom(NaN, Infinity, -Infinity, -1, 0, 1e9, -1e9));
    const wildConfig = fc.record(
      { laps: wild, lapLength: wild, rivals: wild, countdown: wild, curveScale: wild, rivalPace: wild },
      { requiredKeys: [] },
    );
    const wildStep = fc.tuple(
      fc.record({ steer: wild, gas: fc.boolean(), brake: fc.boolean(), drift: fc.boolean(), shake: fc.boolean() }),
      fc.oneof(wild, dtArb),
    );
    fc.assert(
      fc.property(wild, wildConfig, fc.array(wildStep, { minLength: 1, maxLength: 120 }), (seed, config, steps) => {
        let s = createRace(seed, config);
        expectFinite(s);
        for (const [input, dt] of steps) {
          s = stepRace(s, input, dt);
          expectFinite(s);
          checkPosition(s);
          checkRivalsOnRoad(s);
          checkCharge(s);
        }
      }),
      RUNS,
    );
  }, 60000);

  // Property 4 (last-ride-race 7.1, 7.2): position is 1..racers and equals 1 + the rivals ahead
  it('Property 4: position', () => {
    fc.assert(
      fc.property(seedArb, configArb, longRunArb, (seed, config, steps) => {
        for (const s of trace(createRace(seed, config), steps)) checkPosition(s);
      }),
      RUNS,
    );
  }, 60000);

  // Property 5 (last-ride-race 4.1, 5.1, 6.6): rivals never leave the road, never go backwards, never change who they are
  it('Property 5: rivals stay on the road', () => {
    fc.assert(
      fc.property(seedArb, configArb, longRunArb, (seed, config, steps) => {
        const states = trace(createRace(seed, config), steps);
        const first = states[0] as RaceState;
        expect(new Set(first.rivals.map((r) => r.kind)).size).toBe(first.rivals.length);
        for (const [a, b] of pairs(states)) {
          checkRivalsOnRoad(b);
          ok(b.rivals.length === a.rivals.length, 'the number of rivals changed');
          b.rivals.forEach((r, i) => {
            const old = a.rivals[i] as Rival;
            ok(r.z >= old.z, `rival ${r.id} went backwards: ${old.z} to ${r.z}`);
            ok(r.id === old.id && r.kind === old.kind && r.name === old.name, `rival ${old.id} changed identity`);
          });
        }
      }),
      RUNS,
    );
  }, 60000);

  // Property 6 (last-ride-race 10.3 to 10.6): charge stays in 0..1 and only a drift or a lantern raises it
  it('Property 6: charge', () => {
    fc.assert(
      fc.property(seedArb, configArb, longRunArb, (seed, config, steps) => {
        for (const [a, b] of pairs(trace(createRace(seed, config), steps))) {
          checkCharge(b);
          if (b.boost.charge > a.boost.charge) {
            expect(b.drift.active || count(b, 'lantern') > 0).toBe(true);
          }
        }
      }),
      RUNS,
    );
  }, 60000);

  // Property 7 (last-ride-race 3.4, 12.3, 15.2 to 15.4): candles stay within 0..3 and change only
  // with a 'hit' or a 'candle' event; score and distance never fall
  it('Property 7: the wrapped game only moves forward', () => {
    fc.assert(
      fc.property(seedArb, configArb, longRunArb, (seed, config, steps) => {
        for (const [a, b] of pairs(trace(createRace(seed, config), steps))) {
          expect(b.game.lives).toBeLessThanOrEqual(3);
          expect(b.game.lives).toBeGreaterThanOrEqual(0);
          expect(b.game.score).toBeGreaterThanOrEqual(a.game.score);
          expect(b.game.distance).toBeGreaterThanOrEqual(a.game.distance);
          // A bump never costs a candle by itself: one goes out with each 'hit' and one comes
          // back with each 'candle'.
          expect(a.game.lives - b.game.lives).toBe(count(b, 'hit') - count(b, 'candle'));
        }
      }),
      RUNS,
    );
  }, 60000);

  // Property 8 (last-ride-race 8.1, 8.2): lap never decreases, never passes laps, and follows the distance
  it('Property 8: laps', () => {
    fc.assert(
      fc.property(seedArb, configArb, longRunArb, (seed, config, steps) => {
        for (const [a, b] of pairs(trace(createRace(seed, config), steps))) {
          expect(b.lap).toBeGreaterThanOrEqual(a.lap);
          expect(b.lap).toBeGreaterThanOrEqual(1);
          expect(b.lap).toBeLessThanOrEqual(b.laps);
          expect(b.lap).toBe(Math.min(b.laps, Math.floor(b.game.distance / b.lapLength) + 1));
          expect(b.raceDistance).toBe(b.laps * b.lapLength);
          expect(b.progress).toBeGreaterThanOrEqual(a.progress);
          expect(b.progress).toBeLessThanOrEqual(1);
        }
      }),
      RUNS,
    );
  }, 60000);

  // Property 9 (last-ride-race 8.4, 8.5, 9.1): after the end, the place and the time never change
  it('Property 9: the end is final', () => {
    fc.assert(
      fc.property(seedArb, configArb, longRunArb, (seed, config, steps) => {
        for (const [a, b] of pairs(trace(createRace(seed, config), steps))) {
          expect(b.finished).toBe(b.phase === 'finished');
          expect(b.dnf).toBe(b.phase === 'dnf');
          if (b.finished) {
            expect(b.finishPlace).toBe(b.position);
            expect(b.finishTime).not.toBeNull();
            expect(b.finishTime as number).toBeLessThanOrEqual(b.time + EPS);
            expect(b.game.distance).toBeGreaterThanOrEqual(b.raceDistance);
          } else {
            expect(b.finishPlace).toBeNull();
            expect(b.finishTime).toBeNull();
            expect(b.game.distance).toBeLessThan(b.raceDistance);
          }
          if (b.dnf) expect(b.game.gameOver).toBe(true);
          if (ended(a)) {
            expect(b.events).toEqual([]);
            expect({ ...b, events: [] }).toEqual({ ...a, events: [] });
          }
        }
      }),
      RUNS,
    );
  }, 60000);

  // Property 10 (last-ride-race 2.1, 2.2, 2.4): the countdown holds the game and the rivals still
  it('Property 10: the countdown holds everything', () => {
    const waitingConfig = configArb.map((c) => ({ ...c, countdown: 3 }));
    const slowSteps = fc.array(fc.tuple(inputArb, dtArb), { minLength: 1, maxLength: 120 });
    fc.assert(
      fc.property(seedArb, waitingConfig, slowSteps, (seed, config, steps) => {
        for (const [a, b] of pairs(trace(createRace(seed, config), steps))) {
          if (a.phase !== 'countdown') continue;
          expect(b.game).toBe(a.game);
          expect(b.rivals).toBe(a.rivals);
          expect(b.time).toBe(0);
          expect(b.count).toBe(Math.ceil(b.countdown));
          expect(b.countdown).toBeLessThanOrEqual(a.countdown);
          if (b.phase === 'racing') {
            expect(b.events).toEqual([{ type: 'go' }]);
            expect(b.countdown).toBe(0);
          } else {
            expect(b.phase).toBe('countdown');
            expect(b.countdown).toBeGreaterThan(0);
          }
        }
      }),
      RUNS,
    );
  }, 60000);

  // Property 11 (last-ride-race 3.2, 3.5, 11.4, 17.2, 17.6): pace is a boost factor times the bump trim.
  // Changed on purpose in #61: a burst eases out over its last BOOST_EASE_SECONDS and the bump's
  // trim eases back to 1, so the pace is no longer one of a few fixed values.
  it('Property 11: pace', () => {
    fc.assert(
      fc.property(seedArb, configArb, longRunArb, (seed, config, steps) => {
        const states = trace(createRace(seed, config), steps);
        pairs(states).forEach(([a, b], i) => {
          const dt = Math.min((steps[i] as Step)[1], MAX_DT);
          // After the race stops the state is frozen and keeps the pace of its last racing step.
          const trim = a.phase === 'racing' ? bumpTrim(a.bump.slow) : BUMP_PACE;
          expect(b.pace).toBeGreaterThanOrEqual(trim - EPS);
          expect(b.pace).toBeLessThanOrEqual(BOOST_FACTOR[3] + EPS);
          expect(bumpTrim(a.bump.slow)).toBeGreaterThanOrEqual(BUMP_PACE - EPS);
          expect(b.displaySpeed).toBeCloseTo(b.game.speed * b.pace, 9);
          expect(b.boost.remaining).toBeGreaterThanOrEqual(0);
          expect(b.boost.remaining).toBeLessThanOrEqual(BOOST_SECONDS[3]);
          expect(b.boost.active).toBe(b.boost.remaining > 0);
          expect(b.boost.active).toBe(b.boost.activeTier > 0);
          expect(b.boost.factor).toBeCloseTo(boostFactor(b.boost.activeTier, b.boost.remaining), 12);
          expect(b.boost.factor).toBeLessThanOrEqual(BOOST_FACTOR[b.boost.activeTier] + EPS);
          // The wrapped game's clock runs at the pace, and never faster.
          const gameTime = b.game.time - a.game.time;
          expect(gameTime).toBeLessThanOrEqual(dt * b.pace + EPS);
          if (a.phase === 'racing' && b.phase === 'racing') expect(gameTime).toBeCloseTo(dt * b.pace, 9);
          // The race clock runs at real time.
          if (a.phase === 'racing') expect(b.time - a.time).toBeCloseTo(dt, 12);
        });
      }),
      RUNS,
    );
  }, 60000);

  // Property 12 (last-ride-race 3.3, 7.4, 8.3, 13.1, 13.3): events match what changed
  it('Property 12: event bookkeeping', () => {
    fc.assert(
      fc.property(seedArb, configArb, longRunArb, (seed, config, steps) => {
        for (const [a, b] of pairs(trace(createRace(seed, config), steps))) {
          expect(count(b, 'lap')).toBe(b.lap - a.lap);
          expect(count(b, 'finish')).toBe(b.finished && !a.finished ? 1 : 0);
          expect(count(b, 'dnf')).toBe(b.dnf && !a.dnf ? 1 : 0);
          expect(count(b, 'go')).toBe(a.phase === 'countdown' && b.phase !== 'countdown' ? 1 : 0);
          expect(b.position).toBe(a.position - count(b, 'overtake') + count(b, 'overtaken'));
          expect(count(b, 'lantern')).toBe(b.game.lanterns - a.game.lanterns);
          expect(count(b, 'gameover')).toBe(b.game.gameOver && !a.game.gameOver ? 1 : 0);
          expect(count(b, 'drift-start')).toBeLessThanOrEqual(1);
          if (b.drift.active && !a.drift.active) expect(count(b, 'drift-start')).toBe(1);
          if (a.drift.active && !b.drift.active) expect(count(b, 'drift-end')).toBe(1);
          if (a.boost.active && !b.boost.active) expect(count(b, 'boost-end')).toBe(1);
          for (const e of b.events) {
            if (e.type === 'finish') expect(e).toEqual({ type: 'finish', place: b.finishPlace, time: b.finishTime });
            if (e.type === 'overtake' || e.type === 'overtaken') expect(e.position).toBe(b.position);
            if (e.type === 'lap') expect(e.lap).toBeLessThanOrEqual(b.lap);
          }
        }
      }),
      RUNS,
    );
  }, 60000);

  // Property 13 (last-ride-race 7.3): the places are 1..racers, each once, and standings() agrees
  it('Property 13: places', () => {
    fc.assert(
      fc.property(seedArb, configArb, longRunArb, (seed, config, steps) => {
        for (const s of trace(createRace(seed, config), steps)) {
          const places = [...s.rivals.map((r) => r.place), s.position].sort((x, y) => x - y);
          ok(places.length === s.racers, 'wrong number of places');
          places.forEach((place, i) => ok(place === i + 1, `places are ${places.join(',')}`));
          const table = standings(s);
          ok(table.length === s.racers, 'standings has the wrong length');
          table.forEach((row, i) => {
            ok(row.place === i + 1, 'standings is out of order');
            const place = row.racer === 'player' ? s.position : s.rivals.find((r) => r.id === row.racer)?.place;
            ok(row.place === place, `standings disagrees with the state for ${row.name}`);
          });
        }
      }),
      RUNS,
    );
  }, 60000);

  // Property 14 (last-ride-race 5.2, 5.3): the rubber band is bounded, flat near the player, and never rises with the gap
  it('Property 14: rubber band', () => {
    const gapArb = fc.double({ min: -1e6, max: 1e6, noNaN: true });
    fc.assert(
      fc.property(gapArb, gapArb, (g1, g2) => {
        const near = Math.min(g1, g2);
        const far = Math.max(g1, g2);
        for (const g of [near, far]) {
          expect(rubberBand(g)).toBeGreaterThanOrEqual(1 - BAND_SLOW - EPS);
          expect(rubberBand(g)).toBeLessThanOrEqual(1 + BAND_FAST + EPS);
          if (Math.abs(g) <= BAND_NEAR) expect(rubberBand(g)).toBe(1);
        }
        expect(rubberBand(far)).toBeLessThanOrEqual(rubberBand(near) + EPS);
      }),
      RUNS,
    );
    const rivalArb = fc.record({
      z: fc.double({ min: -100, max: 1e5, noNaN: true }),
      pace: fc.double({ min: 0.5, max: 1.5, noNaN: true }),
      wavePhase: fc.double({ min: 0, max: 7, noNaN: true }),
      waveLength: fc.double({ min: 100, max: 400, noNaN: true }),
      bump: fc.constantFrom(0, 0.3),
    });
    fc.assert(
      fc.property(rivalArb, gapArb, fc.constantFrom(0.5, 1, 1.5), (part, distance, rivalPace) => {
        const r: Rival = {
          id: 0,
          kind: 'witch',
          name: 'Granny Hex',
          x: 0,
          vx: 0,
          speed: 0,
          lane: 1,
          place: 1,
          finished: false,
          finishTime: null,
          ...part,
        };
        const v = targetSpeed(r, distance, rivalPace);
        expect(Number.isFinite(v)).toBe(true);
        expect(v).toBeGreaterThanOrEqual(0);
      }),
      RUNS,
    );
  }, 60000);
});
