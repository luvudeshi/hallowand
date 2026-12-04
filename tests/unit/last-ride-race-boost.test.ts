import { describe, expect, it } from 'vitest';
import { createGame, step } from '../../apps/last-ride/src/logic';
import type { GameState } from '../../apps/last-ride/src/logic';
import {
  BOOST_FACTOR,
  BOOST_SECONDS,
  CHARGE_SECONDS,
  DRIFT_MIN_SPEED,
  LANTERN_CHARGE,
  autopilot,
  createRace,
  stepRace,
  tierOf,
} from '../../apps/last-ride/src/race';
import type { BoostState, RaceEvent, RaceInput, RaceState } from '../../apps/last-ride/src/race';
import {
  NO_BOOST,
  NO_DRIFT,
  addCharge,
  spend,
  tickBoost,
  updateDrift,
  wantsDrift,
} from '../../apps/last-ride/src/race/boost';
import type { CleanInput } from '../../apps/last-ride/src/race/boost';

const charged = (charge: number): BoostState => ({ ...NO_BOOST, charge, tier: tierOf(charge) });

describe('tierOf', () => {
  // Req 10.6
  it('has tiers at one third, two thirds and full', () => {
    expect(tierOf(0)).toBe(0);
    expect(tierOf(0.33)).toBe(0);
    expect(tierOf(1 / 3)).toBe(1);
    expect(tierOf(0.66)).toBe(1);
    expect(tierOf(2 / 3)).toBe(2);
    expect(tierOf(0.99)).toBe(2);
    expect(tierOf(1)).toBe(3);
  });
});

describe('wantsDrift', () => {
  const fast: GameState = { ...createGame(1), speed: 20 };
  const hard: CleanInput = { steer: 0.7, gas: true, brake: false, drift: false, shake: false };

  // Req 10.1
  it('needs gas, speed, the road and a hard steer', () => {
    expect(wantsDrift(fast, hard, true)).toBe(1);
    expect(wantsDrift(fast, { ...hard, steer: -0.7 }, true)).toBe(-1);
    expect(wantsDrift(fast, { ...hard, gas: false }, true)).toBe(0);
    expect(wantsDrift(fast, { ...hard, brake: true }, true)).toBe(0);
    expect(wantsDrift(fast, { ...hard, steer: 0.5 }, true)).toBe(0);
    expect(wantsDrift({ ...fast, speed: DRIFT_MIN_SPEED - 0.1 }, hard, true)).toBe(0);
    expect(wantsDrift({ ...fast, speed: DRIFT_MIN_SPEED }, hard, true)).toBe(1);
    expect(wantsDrift({ ...fast, offroad: true }, hard, true)).toBe(0);
  });

  // Req 10.1
  it('lets the drift flag lower the steer needed, and requires it when autoDrift is off', () => {
    expect(wantsDrift(fast, { ...hard, steer: 0.5, drift: true }, true)).toBe(1);
    expect(wantsDrift(fast, { ...hard, steer: 0.4, drift: true }, true)).toBe(0);
    expect(wantsDrift(fast, hard, false)).toBe(0);
    expect(wantsDrift(fast, { ...hard, drift: true }, false)).toBe(1);
  });
});

describe('updateDrift', () => {
  /** Hold a drift to the right for `seconds`, in steps of 0.1. */
  function hold(seconds: number): { boost: BoostState; events: RaceEvent[] } {
    const events: RaceEvent[] = [];
    let state = updateDrift(NO_DRIFT, NO_BOOST, 1, false, 0.1, events);
    for (let i = 0; i < Math.round(seconds * 10); i += 1) {
      state = updateDrift(state.drift, state.boost, 1, false, 0.1, events);
    }
    return { boost: state.boost, events };
  }

  // Req 10.2
  it('starts a drift with an event and no charge yet', () => {
    const events: RaceEvent[] = [];
    const next = updateDrift(NO_DRIFT, NO_BOOST, -1, false, 0.1, events);
    expect(next.drift).toEqual({ active: true, direction: -1, time: 0 });
    expect(next.boost.charge).toBe(0);
    expect(events).toEqual([{ type: 'drift-start', direction: -1 }]);
  });

  // Req 10.3, 10.6
  it('charges through the three tiers in CHARGE_SECONDS', () => {
    expect(CHARGE_SECONDS).toBe(2.4);
    expect(hold(0.5).boost.tier).toBe(0);
    expect(hold(0.9).boost.tier).toBe(1);
    expect(hold(1.7).boost.tier).toBe(2);
    const full = hold(3);
    expect(full.boost.charge).toBe(1);
    expect(full.boost.tier).toBe(3);
    expect(full.events.filter((e) => e.type === 'charge')).toEqual([
      { type: 'charge', tier: 1 },
      { type: 'charge', tier: 2 },
      { type: 'charge', tier: 3 },
    ]);
  });

  // Req 11.1, 11.3
  it('spends the charge as a boost when the drift is let go', () => {
    const events: RaceEvent[] = [];
    const drifting = { active: true, direction: 1 as const, time: 2 };
    const next = updateDrift(drifting, charged(0.8), 0, false, 0.1, events);
    expect(events).toEqual([{ type: 'drift-end' }, { type: 'boost', tier: 2, source: 'drift' }]);
    expect(next.drift).toEqual(NO_DRIFT);
    expect(next.boost).toEqual({
      charge: 0,
      tier: 0,
      active: true,
      activeTier: 2,
      remaining: BOOST_SECONDS[2],
      factor: BOOST_FACTOR[2],
    });
  });

  // Req 11.1
  it('keeps a charge below tier 1 when the drift ends', () => {
    const events: RaceEvent[] = [];
    const drifting = { active: true, direction: 1 as const, time: 0.5 };
    const next = updateDrift(drifting, charged(0.2), 0, false, 0.1, events);
    expect(events).toEqual([{ type: 'drift-end' }]);
    expect(next.boost).toEqual(charged(0.2));
  });

  // Req 10.2
  it('ends the drift when the steering changes side', () => {
    const events: RaceEvent[] = [];
    const drifting = { active: true, direction: 1 as const, time: 0.5 };
    const next = updateDrift(drifting, charged(0.2), -1, false, 0.1, events);
    expect(next.drift.active).toBe(false);
    expect(events).toEqual([{ type: 'drift-end' }]);
  });

  // Req 11.2
  it('spends on a shake at tier 1 or more, and ignores a shake below it', () => {
    const events: RaceEvent[] = [];
    const next = updateDrift(NO_DRIFT, charged(1), 0, true, 0.1, events);
    expect(events).toEqual([{ type: 'boost', tier: 3, source: 'shake' }]);
    expect(next.boost.activeTier).toBe(3);
    expect(next.boost.remaining).toBe(BOOST_SECONDS[3]);
    expect(next.boost.charge).toBe(0);

    const none: RaceEvent[] = [];
    expect(updateDrift(NO_DRIFT, charged(0.3), 0, true, 0.1, none).boost).toEqual(charged(0.3));
    expect(none).toEqual([]);
  });

  // Req 11.2
  it('lets a shake spend in the middle of a drift, which carries on', () => {
    const events: RaceEvent[] = [];
    const drifting = { active: true, direction: 1 as const, time: 1 };
    const next = updateDrift(drifting, charged(0.5), 1, true, 0.1, events);
    expect(events).toEqual([{ type: 'boost', tier: 1, source: 'shake' }]);
    expect(next.drift.active).toBe(true);
    expect(next.boost.active).toBe(true);
    expect(next.boost.charge).toBe(0); // no drift charge while the burst runs
  });

  // Req 10.3
  it('adds no drift charge while a boost is running', () => {
    const events: RaceEvent[] = [];
    const burning: BoostState = { ...spend(charged(0.4)), charge: 0.1 };
    const drifting = { active: true, direction: 1 as const, time: 1 };
    const next = updateDrift(drifting, burning, 1, false, 0.1, events);
    expect(next.boost.charge).toBe(0.1);
    expect(next.drift.time).toBeCloseTo(1.1, 12);
  });
});

describe('spend, addCharge and tickBoost', () => {
  // Req 11.3
  it('keeps the higher tier and the longer time when a boost is already running', () => {
    const running: BoostState = { ...spend(charged(1)), charge: 0.4, tier: 1 };
    const again = spend(running);
    expect(again.activeTier).toBe(3);
    expect(again.factor).toBe(BOOST_FACTOR[3]);
    expect(again.remaining).toBe(BOOST_SECONDS[3]);
    expect(again.charge).toBe(0);
  });

  // Req 10.5
  it('never lets the charge pass 1', () => {
    const events: RaceEvent[] = [];
    expect(addCharge(charged(0.95), 0.5, events).charge).toBe(1);
    expect(events).toEqual([{ type: 'charge', tier: 3 }]);
  });

  // Req 11.4
  it('ends the boost when its time runs out', () => {
    const events: RaceEvent[] = [];
    let boost = spend(charged(0.4));
    expect(boost.remaining).toBe(BOOST_SECONDS[1]);
    const ticks = Math.round(BOOST_SECONDS[1] / 0.1);
    for (let i = 0; i < ticks - 1; i += 1) boost = tickBoost(boost, 0.1, events);
    expect(boost.active).toBe(true);
    expect(events).toEqual([]);
    boost = tickBoost(boost, 0.1, events);
    expect(boost).toEqual(NO_BOOST);
    expect(events).toEqual([{ type: 'boost-end' }]);
  });
});

describe('drift and boost through stepRace', () => {
  const DT = 0.05;
  const config = { countdown: 0, rivals: 0, curveScale: 0 };

  function run(s: RaceState, input: RaceInput, steps: number, events: RaceEvent[]): RaceState {
    let state = s;
    for (let i = 0; i < steps; i += 1) {
      state = stepRace(state, input, DT);
      events.push(...state.events);
    }
    return state;
  }

  // Req 10.1 to 10.3, 11.1, 11.4, 3.5
  it('drifts across the road, boosts on release and shows the faster speed', () => {
    const events: RaceEvent[] = [];
    // The kart ends up right of centre about 57 m down the road. Pick a seed whose first
    // obstacle (at 60 m) is not on that side, so nothing gets in the way of the numbers.
    const seed = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].find((n) => {
      const first = createGame(n, { curveScale: 0 }).obstacles[0];
      return first !== undefined && first.kind !== 'ghost' && first.x <= 0;
    });
    expect(seed).toBeDefined();
    // Start with an empty charge, so the numbers below are the drift's alone.
    let s: RaceState = { ...createRace(seed as number, config), boost: NO_BOOST };
    // Get up to speed while moving to the left side, without steering hard enough to drift.
    s = run(s, { steer: -0.5, gas: true, brake: false }, 18, events);
    s = run(s, { steer: 0, gas: true, brake: false }, 6, events);
    expect(s.game.speed).toBeGreaterThan(DRIFT_MIN_SPEED);
    expect(s.game.x).toBeCloseTo(-3.15, 9);
    expect(events).toEqual([]); // gentle steering is not a drift

    // Drift to the right: one step to start, then 24 steps (1.2 s) of charge.
    s = run(s, { steer: 0.6, gas: true, brake: false }, 25, events);
    expect(s.drift).toEqual({ active: true, direction: 1, time: expect.closeTo(1.2, 9) });
    expect(s.boost.charge).toBeCloseTo(1.2 / CHARGE_SECONDS, 9);
    expect(s.boost.tier).toBe(1);
    expect(s.game.offroad).toBe(false);
    expect(events).toEqual([
      { type: 'drift-start', direction: 1 },
      { type: 'charge', tier: 1 },
    ]);

    // Let go: the charge becomes a tier 1 burst.
    const gameBefore = s.game;
    s = run(s, { steer: 0, gas: true, brake: false }, 1, events);
    expect(s.events).toEqual([{ type: 'drift-end' }, { type: 'boost', tier: 1, source: 'drift' }]);
    expect(s.boost.active).toBe(true);
    expect(s.boost.charge).toBe(0);
    expect(s.pace).toBe(BOOST_FACTOR[1]);
    expect(s.displaySpeed).toBeCloseTo(s.game.speed * BOOST_FACTOR[1], 9);
    expect(s.displaySpeed).toBeGreaterThan(s.game.speed);
    // The boost is nothing but a scaled dt (Req 11.5).
    expect(s.game).toEqual(step(gameBefore, { steer: 0, gas: true, brake: false }, DT * BOOST_FACTOR[1]));

    // When its time is up the burst is over.
    s = run(s, { steer: 0, gas: true, brake: false }, Math.round(BOOST_SECONDS[1] / DT), events);
    expect(s.boost).toEqual({ charge: 0, tier: 0, active: false, activeTier: 0, remaining: 0, factor: 1 });
    expect(events.filter((e) => e.type === 'boost-end')).toHaveLength(1);
    s = run(s, { steer: 0, gas: true, brake: false }, 1, events);
    expect(s.pace).toBe(1);
    expect(events.filter((e) => e.type === 'hit')).toEqual([]);
  });

  // Req 3.2
  it('splits a boosted dt that is longer than the game allows into sub-steps', () => {
    const s: RaceState = {
      ...createRace(3, config),
      boost: { charge: 0, tier: 0, active: true, activeTier: 3, remaining: 1, factor: BOOST_FACTOR[3] },
    };
    const input = { steer: 0.2, gas: true, brake: false };
    const next = stepRace(s, input, 0.1);
    const half = (0.1 * BOOST_FACTOR[3]) / 2;
    expect(next.game).toEqual(step(step(s.game, input, half), input, half));
    expect(next.game.time).toBeCloseTo(0.1 * BOOST_FACTOR[3], 12);
    expect(next.time).toBeCloseTo(0.1, 12);
    expect(next.pace).toBe(BOOST_FACTOR[3]);
  });

  /** A driver that dodges but never drifts and never shakes, so only lanterns can charge it. */
  function gentle(s: RaceState): RaceInput {
    const a = autopilot(s, 'bold');
    return { steer: Math.max(-0.5, Math.min(0.5, a.steer)), gas: true, brake: false };
  }

  // Req 10.4, 10.5
  it('adds LANTERN_CHARGE for each lantern and nothing else without a drift', () => {
    let s = createRace(8, { countdown: 0, rivals: 0 });
    let lanterns = 0;
    let tierEvents = 0;
    for (let i = 0; i < 60 * 60 && lanterns < 3 && s.phase === 'racing'; i += 1) {
      const before = s.boost.charge;
      s = stepRace(s, gentle(s), 1 / 60);
      const got = s.events.filter((e) => e.type === 'lantern').length;
      const hit = s.events.some((e) => e.type === 'hit');
      lanterns += got;
      tierEvents += s.events.filter((e) => e.type === 'charge').length;
      if (!hit) expect(s.boost.charge).toBeCloseTo(Math.min(1, before + got * LANTERN_CHARGE), 12);
      expect(s.drift.active).toBe(false);
    }
    expect(lanterns).toBe(3);
    expect(s.game.lanterns).toBe(3);
    expect(tierEvents).toBeGreaterThanOrEqual(1);
  });

  // Req 10.7
  it('loses the charge and the boost on a hit', () => {
    let s = createRace(4, { countdown: 0, rivals: 0 });
    let sawHit = false;
    for (let i = 0; i < 60 * 120 && !sawHit && s.phase === 'racing'; i += 1) {
      // Keep the kart charged and boosting, so the hit has something to take.
      const loaded: RaceState = {
        ...s,
        boost: { charge: 0.5, tier: 1, active: true, activeTier: 1, remaining: 0.5, factor: BOOST_FACTOR[1] },
      };
      s = stepRace(loaded, { steer: 0, gas: true, brake: false }, 1 / 60);
      if (s.events.some((e) => e.type === 'hit')) {
        sawHit = true;
        expect(s.boost).toEqual(NO_BOOST);
        expect(s.drift).toEqual(NO_DRIFT);
        const types = s.events.map((e) => e.type);
        expect(types.indexOf('boost-end')).toBeGreaterThan(types.indexOf('hit'));
      }
    }
    expect(sawHit).toBe(true);
  });
});
