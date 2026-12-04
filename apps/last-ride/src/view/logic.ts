// THE ADAPTER. The only file in the view that imports the game logic (#6) and
// the race layer (#16). Everything else reads the view's own RideSnapshot, so a
// rename in either costs one edit here.

import { curvatureAt, LANE_COUNT, LANE_WIDTH, LIVES, ROAD_HALF_WIDTH, TOP_SPEED_CAP } from '../logic';
import type { GameEvent } from '../logic';
import { createRace, standings, stepRace } from '../race';
import type { RaceEvent, RaceState, RivalKind } from '../race';
import { finite } from './ride';
import type { RacerCharacter, RideEvent, RideInput, RideSnapshot, RideStanding } from './ride';

/** About a minute of racing: three laps of this many metres. */
export const LAP_LENGTH = 550;

/** One moment of a race: what to draw, what just happened, and the state to step next. */
export interface Ride {
  readonly snapshot: RideSnapshot;
  readonly events: readonly RideEvent[];
  readonly raw: unknown; // the race state; only this file looks inside
}

/** Numbers of the road the view needs for drawing. */
export const ROAD = {
  halfWidth: ROAD_HALF_WIDTH,
  laneWidth: LANE_WIDTH,
  lanes: LANE_COUNT,
  topSpeed: TOP_SPEED_CAP,
  lives: LIVES,
} as const;

/** The logic's own bend of the road at `distance` metres, for a seed. */
export function roadCurvature(seed: number, distance: number): number {
  return curvatureAt(seed, distance);
}

const CHARACTERS: Readonly<Record<RivalKind, RacerCharacter>> = {
  witch: 'witch',
  skeleton: 'skeleton',
  pumpkin: 'pumpkin-head',
  vampire: 'vampire',
  mummy: 'mummy',
  scarecrow: 'scarecrow',
  reaper: 'reaper',
};

function snapshotOf(state: RaceState, steer: number): RideSnapshot {
  const g = state.game;
  return {
    seed: g.seed,
    time: finite(state.time),
    distance: finite(g.distance),
    x: finite(g.x),
    speed: finite(state.displaySpeed),
    maxSpeed: finite(g.maxSpeed, 1),
    steer: finite(steer),
    lives: finite(g.lives),
    lanterns: finite(g.lanterns),
    score: finite(g.score),
    invulnerable: finite(g.invulnerable),
    offroad: g.offroad,
    gameOver: state.dnf || g.gameOver,
    obstacles: g.obstacles,
    rivals: state.rivals.map((r) => ({
      id: r.id,
      character: CHARACTERS[r.kind],
      name: r.name,
      z: finite(r.z),
      x: finite(r.x),
    })),
    position: state.position,
    racers: state.racers,
    lap: state.lap,
    laps: state.laps,
    lapLength: state.lapLength,
    countdown: finite(state.countdown),
    drifting: state.drift.active,
    driftDir: state.drift.direction,
    boostCharge: finite(state.boost.charge),
    boostTier: state.boost.tier,
    boosting: state.boost.active,
    finished: state.finished,
    finishTime: finite(state.finishTime ?? 0),
    finishPlace: state.finishPlace ?? state.position,
  };
}

function isGameEvent(e: RaceEvent): e is GameEvent {
  return e.type === 'hit' || e.type === 'lantern' || e.type === 'offroad' || e.type === 'gameover';
}

/** The race's event in the view's words, or null for one the view has no use for. */
function eventOf(e: RaceEvent): RideEvent | null {
  if (isGameEvent(e)) {
    switch (e.type) {
      case 'hit':
        return { type: 'hit' };
      case 'lantern':
        return { type: 'lantern', lanterns: e.lanterns };
      case 'offroad':
        return { type: 'offroad' };
      case 'gameover':
        return { type: 'gameover' };
    }
  }
  switch (e.type) {
    case 'countdown':
      return { type: 'countdown', count: e.count };
    case 'go':
      return { type: 'go' };
    case 'drift-start':
      return { type: 'drift-start' };
    case 'charge':
      return { type: 'charge', tier: e.tier };
    case 'boost':
      return { type: 'boost', tier: e.tier };
    case 'bump':
      return { type: 'bump' };
    case 'overtake':
      return { type: 'overtake' };
    case 'overtaken':
      return { type: 'overtaken' };
    case 'lap':
      return { type: 'lap', lap: e.lap };
    case 'finish':
      return { type: 'finish', place: e.place, time: e.time };
    case 'candle':
      return { type: 'candle', lives: e.lives, atLap: e.source === 'lap' };
    case 'drift-end':
    case 'boost-end':
    case 'dnf': // 'gameover' already says so
      return null;
  }
}

function rideOf(state: RaceState, steer: number): Ride {
  const events: RideEvent[] = [];
  for (const e of state.events) {
    const mapped = eventOf(e);
    if (mapped) events.push(mapped);
  }
  // The end screen waits for 'gameover'. If the race says 'dnf' without it, say it here.
  const lost = state.events.some((e) => e.type === 'dnf');
  if (lost && !events.some((e) => e.type === 'gameover')) events.push({ type: 'gameover' });
  return { snapshot: snapshotOf(state, steer), events, raw: state };
}

/** A new race on the grid, countdown not yet started. */
export function newRide(seed: number): Ride {
  return rideOf(createRace(seed, { lapLength: LAP_LENGTH }), 0);
}

/** Advance the race by `dt` seconds. Never throws for hostile input. */
export function stepRide(ride: Ride, input: RideInput, dt: number): Ride {
  const steer = Number.isFinite(input.steer) ? Math.max(-1, Math.min(1, input.steer)) : 0;
  const after = stepRace(ride.raw as RaceState, { steer, gas: input.gas, brake: input.brake, shake: input.boost }, dt);
  return rideOf(after, steer);
}

/** The results table in place order, the player's line marked. */
export function standingsOf(ride: Ride): RideStanding[] {
  return standings(ride.raw as RaceState).map((row) => ({
    place: row.place,
    name: row.name,
    player: row.racer === 'player',
    time: row.finishTime,
  }));
}
