import { describe, expect, it } from 'vitest';
import * as fc from 'fast-check';
import {
  INVULN_SECONDS,
  MAX_DT,
  OFFROAD_MAX_SPEED,
  X_LIMIT,
} from '../../apps/last-ride/src/logic/constants';
import { createGame, scoreOf, step } from '../../apps/last-ride/src/logic/game';
import { laneIndexOf } from '../../apps/last-ride/src/logic/road';
import { maxSpeedAt, nextSpeed } from '../../apps/last-ride/src/logic/speed';
import type { GameInput, GameState, Obstacle } from '../../apps/last-ride/src/logic/types';

const RUNS = { numRuns: 200 };
const EPS = 1e-9;

// ---- generators -----------------------------------------------------------------------------

const seedArb = fc.integer({ min: 0, max: 2 ** 32 - 1 });
const steerArb = fc.oneof(
  { weight: 2, arbitrary: fc.constant(0) },
  { weight: 2, arbitrary: fc.constantFrom(-1, 1) },
  { weight: 4, arbitrary: fc.double({ min: -1, max: 1, noNaN: true }) },
);
const inputArb: fc.Arbitrary<GameInput> = fc.record({
  steer: steerArb,
  gas: fc.integer({ min: 0, max: 9 }).map((n) => n > 0), // mostly on
  brake: fc.integer({ min: 0, max: 11 }).map((n) => n === 0), // rarely on
});
const dtArb = fc.double({ min: 0, max: MAX_DT, noNaN: true });
// Long runs of fairly large steps, so the hearse really meets obstacles (see the coverage test below)
const runDtArb = fc.double({ min: 0.03, max: MAX_DT, noNaN: true });
const stepsArb = fc.array(fc.tuple(inputArb, runDtArb), { minLength: 300, maxLength: 800, size: 'max' });

/** Every state of a run: the start, then the result of each step. */
function trace(
  start: GameState,
  steps: ReadonlyArray<readonly [GameInput, number]>,
): GameState[] {
  const states = [start];
  let s = start;
  for (const [input, dt] of steps) {
    s = step(s, input, dt);
    states.push(s);
  }
  return states;
}

function pairs(states: GameState[]): Array<[GameState, GameState]> {
  const out: Array<[GameState, GameState]> = [];
  for (let i = 1; i < states.length; i++) out.push([states[i - 1]!, states[i]!]);
  return out;
}

function deepFreeze<T>(value: T): T {
  if (typeof value === 'object' && value !== null && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const v of Object.values(value)) deepFreeze(v);
  }
  return value;
}

function allFinite(value: unknown): boolean {
  if (typeof value === 'number') return Number.isFinite(value);
  if (Array.isArray(value)) return value.every(allFinite);
  if (typeof value === 'object' && value !== null) return Object.values(value).every(allFinite);
  return true;
}

const straight = (seed: number) => createGame(seed, { curveScale: 0 });

// ---- properties -----------------------------------------------------------------------------

// Long seeded runs: on a busy CI runner one property took over the 5 s default (#6).
describe('last-ride game properties', { timeout: 30_000 }, () => {
  // Property 1 (last-ride-logic 1.4): same seed + same inputs -> same state after every step
  it('is deterministic', () => {
    fc.assert(
      fc.property(seedArb, stepsArb, (seed, steps) => {
        expect(trace(createGame(seed), steps)).toEqual(trace(createGame(seed), steps));
      }),
      RUNS,
    );
  });

  // Property 2 (last-ride-logic 1.3): step never modifies its arguments
  it('does not mutate the state or the input it is given', () => {
    fc.assert(
      fc.property(seedArb, stepsArb, (seed, steps) => {
        let s = createGame(seed);
        for (const [input, dt] of steps) {
          const stateCopy = structuredClone(s);
          const inputCopy = { ...input };
          step(deepFreeze(s), Object.freeze(input), dt);
          expect(s).toEqual(stateCopy);
          expect(input).toEqual(inputCopy);
          s = step(s, input, dt);
        }
      }),
      RUNS,
    );
  });

  // Property 3 (last-ride-logic 1.5): any steer and dt, including NaN and Infinity, are survivable
  it('stays finite and in range for hostile steer and dt values', () => {
    const wild = fc.double();
    fc.assert(
      fc.property(
        seedArb,
        fc.array(fc.tuple(wild, wild, fc.boolean(), fc.boolean()), { minLength: 1, maxLength: 100 }),
        (seed, steps) => {
          let s = createGame(seed);
          for (const [steer, dt, gas, brake] of steps) {
            s = step(s, { steer, gas, brake }, dt);
            if (!allFinite(s)) return false;
            if (Math.abs(s.x) > X_LIMIT) return false;
            if (s.speed < 0 || s.speed > s.maxSpeed) return false;
            if (s.lives < 0 || s.lives > 3) return false;
          }
          return true;
        },
      ),
      RUNS,
    );
  });

  // Property 4 (last-ride-logic 3.3): lateral position never leaves road + shoulder
  it('keeps the hearse within the road bounds plus margin', () => {
    fc.assert(
      fc.property(seedArb, stepsArb, (seed, steps) => {
        return trace(createGame(seed), steps).every((s) => Math.abs(s.x) <= X_LIMIT);
      }),
      RUNS,
    );
  });

  // Property 5 (last-ride-logic 3.4): zero steer on a straight road keeps the hearse in its lane
  it('keeps the lane with zero steer on a straight road, whatever else happens', () => {
    const laneArb = fc.constantFrom(-3, 0, 3);
    const idleSteps = fc.array(
      fc.tuple(
        fc.record({ steer: fc.constant(0), gas: fc.boolean(), brake: fc.boolean() }),
        dtArb,
      ),
      { minLength: 300, maxLength: 800, size: 'max' },
    );
    fc.assert(
      fc.property(seedArb, laneArb, idleSteps, (seed, laneX, steps) => {
        const start = { ...straight(seed), x: laneX };
        const lane = laneIndexOf(laneX);
        return trace(start, steps).every((s) => s.x === laneX && laneIndexOf(s.x) === lane);
      }),
      RUNS,
    );
  });

  // Property 6 (last-ride-logic 3.1): on a straight road, steering right never moves left and vice versa
  it('moves in the direction of the steer on a straight road', () => {
    fc.assert(
      fc.property(seedArb, stepsArb, (seed, steps) => {
        const states = trace(straight(seed), steps);
        return pairs(states).every(([a, b], i) => {
          const steer = steps[i]![0].steer;
          return steer > 0 ? b.x >= a.x : steer < 0 ? b.x <= a.x : b.x === a.x;
        });
      }),
      RUNS,
    );
  });

  // Property 7 (last-ride-logic 4.4, 4.5): speed stays within 0..maxSpeed, and maxSpeed never falls
  it('keeps speed within 0..maxSpeed and maxSpeed non-decreasing in distance', () => {
    const dist = fc.double({ min: 0, max: 50000, noNaN: true });
    fc.assert(
      fc.property(seedArb, stepsArb, dist, dist, (seed, steps, d1, d2) => {
        const [lo, hi] = d1 <= d2 ? [d1, d2] : [d2, d1];
        if (maxSpeedAt(hi) < maxSpeedAt(lo)) return false;
        return trace(createGame(seed), steps).every(
          (s) => s.speed >= 0 && s.speed <= s.maxSpeed && s.maxSpeed === maxSpeedAt(s.distance),
        );
      }),
      RUNS,
    );
  });

  // Property 8 (last-ride-logic 4.3): braking never makes the hearse faster
  it('never speeds up while the brake is pressed', () => {
    fc.assert(
      fc.property(seedArb, stepsArb, (seed, steps) => {
        const states = trace(createGame(seed), steps);
        return pairs(states).every(([a, b], i) => !steps[i]![0].brake || b.speed <= a.speed + EPS);
      }),
      RUNS,
    );
    // and in isolation, from any speed, on or off the road
    fc.assert(
      fc.property(
        fc.double({ min: 0, max: 45, noNaN: true }),
        fc.boolean(),
        fc.boolean(),
        dtArb,
        (speed, gas, offroad, dt) => nextSpeed(speed, gas, true, offroad, 0, dt) <= speed + EPS,
      ),
      RUNS,
    );
  });

  // Property 9 (last-ride-logic 4.6): distance never decreases and never outruns maxSpeed
  it('advances distance monotonically, at most maxSpeed per second', () => {
    fc.assert(
      fc.property(seedArb, stepsArb, (seed, steps) => {
        const states = trace(createGame(seed), steps);
        return pairs(states).every(([a, b], i) => {
          const gained = b.distance - a.distance;
          return gained >= 0 && gained <= a.maxSpeed * steps[i]![1] + EPS;
        });
      }),
      RUNS,
    );
  });

  // Property 10 (last-ride-logic 7.6, 7.7): lives only fall, one at a time, never below 0
  it('never gains lives, never goes below 0, and gameOver means no lives', () => {
    fc.assert(
      fc.property(seedArb, stepsArb, (seed, steps) => {
        const states = trace(createGame(seed), steps);
        const fine = pairs(states).every(
          ([a, b]) => b.lives <= a.lives && b.lives >= 0 && a.lives - b.lives <= 1,
        );
        return fine && states.every((s) => s.gameOver === (s.lives === 0));
      }),
      RUNS,
    );
  });

  // Property 11 (last-ride-logic 8.1, 8.2): score never decreases and follows the formula
  it('never lowers the score, and score is metres plus 50 per lantern', () => {
    fc.assert(
      fc.property(seedArb, stepsArb, (seed, steps) => {
        const states = trace(createGame(seed), steps);
        return (
          pairs(states).every(([a, b]) => b.score >= a.score) &&
          states.every((s) => s.score === scoreOf(s.distance, s.lanterns))
        );
      }),
      RUNS,
    );
  });

  // Property 12 (last-ride-logic 9.1): once the game is over, nothing changes
  it('freezes the state after game over', () => {
    fc.assert(
      fc.property(seedArb, stepsArb, (seed, steps) => {
        const states = trace(createGame(seed), steps);
        for (const [a, b] of pairs(states)) {
          if (a.gameOver) expect(b).toEqual({ ...a, events: [] });
        }
      }),
      RUNS,
    );
  });

  // Property 13 (last-ride-logic 7.1, 7.2): a hit needs the invulnerability timer to be spent,
  // and starts it again
  it('loses a life only when not invulnerable, then becomes invulnerable', () => {
    fc.assert(
      fc.property(seedArb, stepsArb, (seed, steps) => {
        const states = trace(createGame(seed), steps);
        return pairs(states).every(([a, b], i) => {
          const h = steps[i]![1];
          const hits = b.events.filter((e) => e.type === 'hit').length;
          if (b.lives < a.lives) return a.invulnerable <= h && b.invulnerable === INVULN_SECONDS;
          return hits === 0 && (a.invulnerable <= h || b.lives === a.lives);
        });
      }),
      RUNS,
    );
  });

  // Property 14 (last-ride-logic 5.2, 10.1, 10.2, 10.3): events match what changed, in order
  it('reports exactly what changed, in the documented order', () => {
    const rank = { offroad: 0, hit: 1, lantern: 1, gameover: 2 } as const;
    fc.assert(
      fc.property(seedArb, stepsArb, (seed, steps) => {
        const states = trace(createGame(seed), steps);
        if (states[0]!.events.length !== 0) return false;
        return pairs(states).every(([a, b]) => {
          if (a.gameOver) return b.events.length === 0;
          const count = (t: string) => b.events.filter((e) => e.type === t).length;
          const ranks = b.events.map((e) => rank[e.type]);
          return (
            count('hit') === a.lives - b.lives &&
            count('lantern') === b.lanterns - a.lanterns &&
            count('offroad') === (b.offroad && !a.offroad ? 1 : 0) &&
            count('gameover') === (b.gameOver && !a.gameOver ? 1 : 0) &&
            ranks.every((r, i) => i === 0 || ranks[i - 1]! <= r)
          );
        });
      }),
      RUNS,
    );
  });

  // Property 15 (last-ride-logic 5.3, 5.4): off the road, speed never rises past the ceiling
  it('does not accelerate past the off-road ceiling while off the road', () => {
    // steer hard so runs spend time on the shoulder
    const edgy = fc.array(
      fc.tuple(
        fc.record({ steer: fc.constantFrom(-1, 1, 1, 0.5), gas: fc.constant(true), brake: fc.boolean() }),
        dtArb,
      ),
      { minLength: 300, maxLength: 800, size: 'max' },
    );
    fc.assert(
      fc.property(seedArb, edgy, (seed, steps) => {
        const states = trace(createGame(seed), steps);
        return pairs(states).every(
          ([a, b]) => !b.offroad || b.speed <= Math.max(OFFROAD_MAX_SPEED, a.speed) + EPS,
        );
      }),
      RUNS,
    );
  });

  // Property 21 (last-ride-logic 7.1, 7.3, 7.4): an obstacle anywhere in the stretch driven in one step is met
  it('does not skip an obstacle in the hearse path, however long the step', () => {
    fc.assert(
      fc.property(
        seedArb,
        fc.double({ min: 0, max: 45, noNaN: true }),
        dtArb,
        fc.double({ min: 0, max: 1, noNaN: true }),
        fc.constantFrom<Obstacle['kind']>('lantern', 'pumpkin', 'headstone', 'ghost'),
        fc.boolean(),
        fc.boolean(),
        (seed, speed, dt, along, kind, gas, invulnerable) => {
          const idle: GameInput = { steer: 0, gas, brake: false };
          const base = { ...straight(seed), speed, obstacles: [] as Obstacle[] };
          const reach = step(base, idle, dt).distance; // where the step ends
          const z = along * reach;
          const obstacle: Obstacle = { id: 99999, kind, z, x: 0, vx: 0, spent: false };
          const before = { ...base, obstacles: [obstacle], invulnerable: invulnerable ? 100 : 0 };
          const after = step(before, idle, dt);
          if (kind === 'lantern') return after.lanterns === 1 && !after.obstacles.some((o) => o.id === 99999);
          const plain = step(base, idle, dt); // the same step with nothing in the way
          return invulnerable
            ? after.lives === 3 && after.speed === plain.speed
            : after.lives === 2 && Math.abs(after.speed - plain.speed * 0.5) <= EPS;
        },
      ),
      RUNS,
    );
  });
});

// ---- guard against vacuous properties ---------------------------------------------------------

describe('last-ride game property generators', { timeout: 30_000 }, () => {
  it('reach hits, lanterns, offroad and game over', () => {
    const seen = { hit: 0, lantern: 0, offroad: 0, gameover: 0 };
    fc.assert(
      fc.property(seedArb, stepsArb, (seed, steps) => {
        for (const s of trace(createGame(seed), steps)) {
          for (const e of s.events) seen[e.type] += 1;
        }
      }),
      RUNS,
    );
    expect(seen.hit).toBeGreaterThan(0);
    expect(seen.lantern).toBeGreaterThan(0);
    expect(seen.offroad).toBeGreaterThan(0);
    expect(seen.gameover).toBeGreaterThan(0);
  });
});
