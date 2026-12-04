// Drift, charge and the soul boost. Pure functions over small state objects.

import {
  BOOST_FACTOR,
  BEND_CHARGE,
  BOOST_EASE_SECONDS,
  BOOST_SECONDS,
  CHARGE_SECONDS,
  LANTERN_KICK_SECONDS,
  STRAIGHT_CHARGE,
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

/**
 * How fast a drift charges, as a share of 1 / CHARGE_SECONDS (#61). `into` is how hard the road
 * bends the way the kart drifts (1 into a full bend; 0 or less on a straight or against a bend).
 * A drift charges at STRAIGHT_CHARGE, and into a full bend at STRAIGHT_CHARGE + BEND_CHARGE.
 */
export function chargeGain(into: number): number {
  const t = Number.isFinite(into) ? Math.max(0, Math.min(1, into)) : 0;
  return STRAIGHT_CHARGE + BEND_CHARGE * t;
}

/** 0 at 0, 1 at 1, flat at both ends. */
function smooth(t: number): number {
  const u = Math.max(0, Math.min(1, t));
  return u * u * (3 - 2 * u);
}

/**
 * The speed factor of a burst of `tier` with `remaining` seconds left. Full strength until the
 * last BOOST_EASE_SECONDS, then it eases down to 1, so a burst never stops with a jolt (#61).
 */
export function boostFactor(tier: Tier, remaining: number): number {
  const full = BOOST_FACTOR[tier];
  if (tier === 0 || !(remaining > 0)) return BOOST_FACTOR[0];
  return 1 + (full - 1) * smooth(remaining / BOOST_EASE_SECONDS);
}

/** Turn the charge into a burst. Keeps the higher tier and the longer time if one is running. */
export function spend(boost: BoostState): BoostState {
  const activeTier = Math.max(boost.activeTier, boost.tier) as Tier;
  const remaining = Math.max(boost.remaining, BOOST_SECONDS[boost.tier]);
  return {
    charge: 0,
    tier: 0,
    active: true,
    activeTier,
    remaining,
    factor: boostFactor(activeTier, remaining),
  };
}

/**
 * A lantern's small burst (#61): tier 1 for LANTERN_KICK_SECONDS, on top of its charge.
 * Keeps a stronger or longer burst that is already running. Pushes a `boost` event.
 */
export function kick(boost: BoostState, events: RaceEvent[]): BoostState {
  const activeTier = Math.max(boost.activeTier, 1) as Tier;
  const remaining = Math.max(boost.remaining, LANTERN_KICK_SECONDS);
  events.push({ type: 'boost', tier: 1, source: 'lantern' });
  return { ...boost, active: true, activeTier, remaining, factor: boostFactor(activeTier, remaining) };
}

/** Run the burst's timer down by `dt`, easing out at the end. Pushes `boost-end` when it runs out. */
export function tickBoost(boost: BoostState, dt: number, events: RaceEvent[]): BoostState {
  if (!boost.active) return boost;
  const remaining = boost.remaining - dt;
  if (remaining > EPS) return { ...boost, remaining, factor: boostFactor(boost.activeTier, remaining) };
  events.push({ type: 'boost-end' });
  return { ...boost, active: false, activeTier: 0, remaining: 0, factor: BOOST_FACTOR[0] };
}

/**
 * The drift and spending part of a step, worked out before the game moves.
 * `want` is what `wantsDrift` says for this step.
 * - A held drift adds `dt / CHARGE_SECONDS` of charge, but not while a burst is running.
 *   `gain` scales that rate (the race passes `chargeGain`, #61).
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
  gain = 1,
): { drift: DriftState; boost: BoostState } {
  const bendGain = Number.isFinite(gain) ? Math.max(0, gain) : 1;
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
    if (!b.active) b = addCharge(b, (dt / CHARGE_SECONDS) * bendGain, events);
  } else if (!drift.active && want !== 0) {
    d = { active: true, direction: want, time: 0 };
    events.push({ type: 'drift-start', direction: want });
  }
  return { drift: d, boost: b };
}
