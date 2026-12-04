// STAND-IN for the race layer of issue #16 (apps/last-ride/src/race/).
//
// This is NOT the real race. It exists only so the view can run and be looked
// at before #16 is on origin/main. It follows the issue text: seven rivals,
// place 1..8, three laps, a 3-2-1 countdown, drift, a three-tier boost, a
// finish. Its numbers are placeholders. Delete this file and point logic.ts at
// ../race the moment the real layer lands (task 11.3 in the spec).
//
// It never imports the game logic: logic.ts hands the game functions in.

import { hash2 } from './rand';

/** The parts of the #6 game state the stand-in reads. */
export interface GameLike {
  readonly distance: number;
  readonly x: number;
  readonly speed: number;
  readonly maxSpeed: number;
  readonly offroad: boolean;
  readonly gameOver: boolean;
  readonly events: readonly { readonly type: string }[];
}

export interface StandInInput {
  steer: number;
  gas: boolean;
  brake: boolean;
  boost: boolean;
}

export interface StandInRival {
  readonly id: number;
  readonly z: number;
  readonly x: number;
  readonly speed: number;
}

export type StandInEvent =
  | { readonly type: 'countdown'; readonly count: number }
  | { readonly type: 'go' }
  | { readonly type: 'overtake' }
  | { readonly type: 'overtaken' }
  | { readonly type: 'drift-start' }
  | { readonly type: 'boost'; readonly tier: number }
  | { readonly type: 'lap'; readonly lap: number }
  | { readonly type: 'finish'; readonly place: number; readonly time: number };

export interface StandInRace<G extends GameLike> {
  readonly game: G;
  readonly rivals: readonly StandInRival[];
  readonly position: number;
  readonly lap: number;
  readonly laps: number;
  readonly lapLength: number;
  readonly countdown: number;
  readonly time: number;
  readonly steer: number;
  readonly drifting: boolean;
  readonly driftDir: -1 | 0 | 1;
  readonly boostCharge: number;
  readonly boostTier: 0 | 1 | 2 | 3;
  readonly boostLeft: number;
  readonly finished: boolean;
  readonly finishTime: number;
  readonly finishPlace: number;
  readonly events: readonly StandInEvent[];
}

export const STAND_IN_RIVALS = 7;
const LAPS = 3;
const LAP_LENGTH = 800; // the real race's default
const COUNTDOWN = 3;
const LANES = [-3, 0, 3] as const;
const BOOST_PACE = 1.3;

function tierOf(charge: number): 0 | 1 | 2 | 3 {
  return charge >= 1 ? 3 : charge >= 0.66 ? 2 : charge >= 0.33 ? 1 : 0;
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function placeOf(distance: number, rivals: readonly StandInRival[]): number {
  let ahead = 0;
  for (const r of rivals) if (r.z > distance) ahead += 1;
  return 1 + ahead;
}

export function makeStandInRace<G extends GameLike>(game: {
  create(seed: number): G;
  step(state: G, input: { steer: number; gas: boolean; brake: boolean }, dt: number): G;
}): {
  createRace(seed: number): StandInRace<G>;
  stepRace(state: StandInRace<G>, input: StandInInput, dt: number): StandInRace<G>;
} {
  function createRace(seed: number): StandInRace<G> {
    const rivals: StandInRival[] = [];
    for (let i = 0; i < STAND_IN_RIVALS; i += 1) {
      rivals.push({ id: i, z: 6 + i * 5, x: i % 2 === 0 ? -3 : 3, speed: 0 });
    }
    return {
      game: game.create(seed),
      rivals,
      position: STAND_IN_RIVALS + 1,
      lap: 1,
      laps: LAPS,
      lapLength: LAP_LENGTH,
      countdown: COUNTDOWN,
      time: 0,
      steer: 0,
      drifting: false,
      driftDir: 0,
      boostCharge: 0,
      boostTier: 0,
      boostLeft: 0,
      finished: false,
      finishTime: 0,
      finishPlace: 0,
      events: [],
    };
  }

  function moveRival(r: StandInRival, state: StandInRace<G>, g: G, dt: number): StandInRival {
    const pace = 0.84 + 0.16 * hash2(r.id, 77);
    const gap = g.distance - r.z; // + = rival is behind the player
    const band = 1 + clamp(gap / 140, -0.16, 0.22);
    const target = g.maxSpeed * pace * band;
    const speed = r.speed + clamp(target - r.speed, -14 * dt, 9 * dt);
    const lane = LANES[Math.floor(hash2(r.id, Math.floor(state.time / 5) + 3) * 3) % 3] ?? 0;
    let aim: number = lane;
    // Keep out of the player's way when side by side.
    if (Math.abs(r.z - g.distance) < 7 && Math.abs(aim - g.x) < 2) aim = g.x > 0 ? aim - 3 : aim + 3;
    const x = r.x + clamp(clamp(aim, -3.4, 3.4) - r.x, -2.2 * dt, 2.2 * dt);
    return { id: r.id, z: r.z + speed * dt, x, speed };
  }

  function stepRace(state: StandInRace<G>, input: StandInInput, dt: number): StandInRace<G> {
    const h = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.1) : 0;
    if (state.finished || state.game.gameOver) return { ...state, events: [] };
    const events: StandInEvent[] = [];

    if (state.countdown > 0) {
      const next = state.countdown - h;
      if (state.countdown === COUNTDOWN) events.push({ type: 'countdown', count: COUNTDOWN });
      const count = Math.ceil(next);
      if (count < Math.ceil(state.countdown) && count >= 1) events.push({ type: 'countdown', count });
      if (next <= 0) events.push({ type: 'go' });
      return { ...state, countdown: Math.max(0, next), events };
    }

    const steer = Number.isFinite(input.steer) ? clamp(input.steer, -1, 1) : 0;
    const drifting = Math.abs(steer) >= 0.6 && input.gas && !input.brake && state.game.speed > 10 && !state.game.offroad;
    if (drifting && !state.drifting) events.push({ type: 'drift-start' });

    let charge = state.boostCharge;
    if (drifting) charge = Math.min(1, charge + h / 2.6);
    let boostLeft = Math.max(0, state.boostLeft - h);
    const tier = tierOf(charge);
    const released = state.drifting && !drifting;
    if ((input.boost || released) && tier >= 1 && boostLeft === 0) {
      boostLeft = 0.5 + 0.35 * tier;
      charge = 0;
      events.push({ type: 'boost', tier });
    }

    const g = game.step(state.game, { steer, gas: input.gas, brake: input.brake }, h * (boostLeft > 0 ? BOOST_PACE : 1));
    for (const e of g.events) if (e.type === 'lantern') charge = Math.min(1, charge + 0.12);

    const rivals = state.rivals.map((r) => moveRival(r, state, g, h));
    const position = placeOf(g.distance, rivals);
    if (position < state.position) events.push({ type: 'overtake' });
    if (position > state.position) events.push({ type: 'overtaken' });

    const time = state.time + h;
    const total = state.laps * state.lapLength;
    const finished = g.distance >= total;
    const lap = Math.min(state.laps, Math.floor(g.distance / state.lapLength) + 1);
    if (lap > state.lap) events.push({ type: 'lap', lap });
    if (finished) events.push({ type: 'finish', place: position, time });

    return {
      ...state,
      game: g,
      rivals,
      position,
      lap,
      time,
      steer,
      drifting,
      driftDir: drifting ? (steer > 0 ? 1 : -1) : 0,
      boostCharge: charge,
      boostTier: tierOf(charge),
      boostLeft,
      finished,
      finishTime: finished ? time : 0,
      finishPlace: finished ? position : 0,
      events,
    };
  }

  return { createRace, stepRace };
}
