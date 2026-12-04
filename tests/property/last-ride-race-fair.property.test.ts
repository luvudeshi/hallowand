import { describe, expect, it } from 'vitest';
import * as fc from 'fast-check';
import { CLEAR_START, HAZARD_GAP, RELIGHT_METRES, createRace, stepRace } from '../../apps/last-ride/src/race';
import type { RaceInput, RaceState } from '../../apps/last-ride/src/race';
import { KERB_X } from '../../apps/last-ride/src/race/fair';

const RUNS = { numRuns: 200 };
const DT = 1 / 60;
const LAP = 550; // the lap the page uses
const seedArb = fc.integer({ min: 0, max: 0xffffffff });

const ended = (s: RaceState): boolean => s.phase === 'finished' || s.phase === 'dnf';

/** Holds the gas and steers back to the middle of the road. Never dodges, never boosts. */
function laneKeeper(s: RaceState): RaceInput {
  return { steer: Math.max(-1, Math.min(1, -s.game.x * 0.8)), gas: true, brake: false };
}

/** A plain check for the hot loops: `expect` is slow when called a million times. */
function ok(condition: boolean, message: string): void {
  if (!condition) throw new Error(message);
}

describe('last-ride-race fair play properties', () => {
  // Property 15 (last-ride-race 15.6): for any seed, a driver who only holds the gas and keeps
  // its lane finishes all three laps and never runs out of candles
  it('Property 15: holding the gas and keeping a lane finishes the race', () => {
    fc.assert(
      fc.property(seedArb, (seed) => {
        let s = createRace(seed, { lapLength: LAP });
        for (let i = 0; i < 60 * 400 && !ended(s); i += 1) {
          s = stepRace(s, laneKeeper(s), DT);
          ok(s.game.lives >= 1, `out of candles at ${s.game.distance} m`);
        }
        expect(s.phase).toBe('finished');
        expect(s.lap).toBe(3);
        expect(s.game.distance).toBeGreaterThanOrEqual(3 * LAP);
      }),
      RUNS,
    );
  }, 120000);

  // Property 16 (last-ride-race 15.1, 15.5): for any seed and any steering, the kart stays on
  // the road, and the hazards in sight are past the clear start and HAZARD_GAP apart
  it('Property 16: the kerb holds and the road is never crowded', () => {
    const steers = fc.array(fc.tuple(fc.constantFrom(-1, -0.7, 0, 0.3, 1), fc.integer({ min: 5, max: 90 }), fc.boolean()), {
      minLength: 4,
      maxLength: 30,
    });
    fc.assert(
      fc.property(seedArb, steers, (seed, stretches) => {
        let s = createRace(seed, { lapLength: LAP, countdown: 0 });
        for (const [steer, hold, shake] of stretches) {
          for (let i = 0; i < hold && !ended(s); i += 1) {
            s = stepRace(s, { steer, gas: true, brake: false, shake: shake && i === 0 }, DT);
            ok(!s.game.offroad, `off the road at x = ${s.game.x}`);
            ok(Math.abs(s.game.x) <= KERB_X + 1e-9, `past the kerb at x = ${s.game.x}`);
            ok(!s.events.some((e) => e.type === 'offroad'), 'an offroad event');
          }
          const zs = s.game.obstacles.filter((o) => o.kind !== 'lantern').map((o) => o.z);
          for (let i = 0; i < zs.length; i += 1) {
            ok((zs[i] as number) >= CLEAR_START, `a hazard at ${zs[i]} m`);
            if (i > 0) ok((zs[i] as number) - (zs[i - 1] as number) >= HAZARD_GAP, `hazards at ${zs[i - 1]} and ${zs[i]} m`);
          }
        }
      }),
      RUNS,
    );
  }, 120000);

  // Property 17 (last-ride-race 9.1, 9.2, 15.2): with one candle left, a hazard dead ahead ends
  // the race once, as 'gameover' then 'dnf', and the state is final
  it('Property 17: the last candle ends the race, once', () => {
    fc.assert(
      // The hazard comes before a clean stretch could relight a second candle.
      fc.property(seedArb, fc.constantFrom(-3, 0, 3), fc.integer({ min: 20, max: RELIGHT_METRES - 5 }), (seed, x, z) => {
        const start = createRace(seed, { lapLength: LAP, countdown: 0, rivals: 0, curveScale: 0 });
        const wall = { id: -1, kind: 'pumpkin' as const, z, x, vx: 0, spent: false };
        let s: RaceState = { ...start, game: { ...start.game, x, lives: 1, obstacles: [wall] } };
        const types: string[] = [];
        for (let i = 0; i < 60 * 30 && !ended(s); i += 1) {
          s = stepRace(s, { steer: 0, gas: true, brake: false }, DT);
          types.push(...s.events.map((e) => e.type));
        }
        expect(s.phase).toBe('dnf');
        expect(s.game.lives).toBe(0);
        expect(s.game.gameOver).toBe(true);
        expect(types.filter((t) => t === 'hit')).toHaveLength(1);
        expect(types.slice(-2)).toEqual(['gameover', 'dnf']);
        expect(stepRace(s, { steer: 0, gas: true, brake: false }, DT)).toEqual({ ...s, events: [] });
      }),
      RUNS,
    );
  }, 60000);
});
