// Drift, charge and the soul boost. Pure functions over small state objects.

import {
  BOOST_FACTOR,
  BOOST_SECONDS,
  CHARGE_SECONDS,
  DRIFT_MIN_SPEED,
  DRIFT_STEER,
  DRIFT_STEER_BUTTON,
} from './constants';
import type { BoostState, DriftState, RaceEvent, Tier } from './types';
import type { GameState } from './wrapped';

const EPS = 1e-9;

/** A step's input after clean-up: steer within -1..1, every flag a real boolean. */
export interface CleanInput {
  readonly steer: number;
  readonly gas: boolean;
  readonly brake: boolean;
  readonly drift: boolean;
  readonly shake: boolean;
}

export const NO_DRIFT: DriftState = { active: false, direction: 0, time: 0 };
export const NO_BOOST: BoostState = {
  charge: 0,
  tier: 0,
  active: false,
  activeTier: 0,
  remaining: 0,
  factor: BOOST_FACTOR[0],
};

/** Tier of a charge: 1 from one third, 2 from two thirds, 3 when full. */
export function tierOf(charge: number): Tier {
  if (charge >= 1) return 3;
  if (charge >= 2 / 3) return 2;
  if (charge >= 1 / 3) return 1;
  return 0;
}

/**
 * Which way the kart would drift right now: -1 left, 1 right, 0 not drifting.
 * A drift needs the gas held, no brake, speed, the road under the wheels and a hard steer.
 * The drift flag lowers the steer needed. With `autoDrift` off, the flag is required.
 */
export function wantsDrift(game: GameState, input: CleanInput, autoDrift: boolean): -1 | 0 | 1 {
  if (!input.gas || input.brake || game.offroad || game.speed < DRIFT_MIN_SPEED) return 0;
  const threshold = input.drift ? DRIFT_STEER_BUTTON : autoDrift ? DRIFT_STEER : Infinity;
  if (Math.abs(input.steer) < threshold) return 0;
  return input.steer > 0 ? 1 : -1;
}

/** Add to the charge (never past 1). Pushes a `charge` event when the tier rises. */
export function addCharge(boost: BoostState, amount: number, events: RaceEvent[]): BoostState {
  const charge = Math.max(0, Math.min(1, boost.charge + amount));
  const tier = tierOf(charge);
  if (tier > boost.tier && tier !== 0) events.push({ type: 'charge', tier });
  return { ...boost, charge, tier };
}

/** Turn the charge into a burst. Keeps the higher tier and the longer time if one is running. */
export function spend(boost: BoostState): BoostState {
  const activeTier = Math.max(boost.activeTier, boost.tier) as Tier;
  return {
    charge: 0,
    tier: 0,
    active: true,
    activeTier,
    remaining: Math.max(boost.remaining, BOOST_SECONDS[boost.tier]),
    factor: BOOST_FACTOR[activeTier],
  };
}

/** Run the burst's timer down by `dt`. Pushes `boost-end` when it runs out. */
export function tickBoost(boost: BoostState, dt: number, events: RaceEvent[]): BoostState {
  if (!boost.active) return boost;
  const remaining = boost.remaining - dt;
  if (remaining > EPS) return { ...boost, remaining };
  events.push({ type: 'boost-end' });
  return { ...boost, active: false, activeTier: 0, remaining: 0, factor: BOOST_FACTOR[0] };
}

/**
 * The drift and spending part of a step, worked out before the game moves.
 * `want` is what `wantsDrift` says for this step.
 * - A held drift adds `dt / CHARGE_SECONDS` of charge, but not while a burst is running.
 * - A drift that ends (or changes side) spends the charge if it reached tier 1; below that it is kept.
 * - A shake spends a tier 1+ charge at once, drifting or not.
 */
export function updateDrift(
  drift: DriftState,
  boost: BoostState,
  want: -1 | 0 | 1,
  shake: boolean,
  dt: number,
  events: RaceEvent[],
): { drift: DriftState; boost: BoostState } {
  let d = drift;
  let b = boost;
  const holding = drift.active && want === drift.direction;
  if (drift.active && !holding) {
    d = NO_DRIFT;
    events.push({ type: 'drift-end' });
    if (b.tier >= 1) {
      events.push({ type: 'boost', tier: b.tier as 1 | 2 | 3, source: 'drift' });
      b = spend(b);
    }
  }
  if (shake && b.tier >= 1) {
    events.push({ type: 'boost', tier: b.tier as 1 | 2 | 3, source: 'shake' });
    b = spend(b);
  }
  if (holding) {
    d = { ...drift, time: drift.time + dt };
    if (!b.active) b = addCharge(b, dt / CHARGE_SECONDS, events);
  } else if (!drift.active && want !== 0) {
    d = { active: true, direction: want, time: 0 };
    events.push({ type: 'drift-start', direction: want });
  }
  return { drift: d, boost: b };
}
