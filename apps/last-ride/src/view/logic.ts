// THE ADAPTER. The only file in the view that imports the game logic (#6) and
// the race layer (#16). Everything else reads the view's own RideSnapshot.
//
// The race layer is not on origin/main yet, so the race comes from
// stand-in-race.ts for now. When #16 lands: import createRace and stepRace from
// '../race', map its RaceState in `snapshotOf` and `eventsOf`, delete the stand-in.

import {
  createGame,
  curvatureAt,
  step,
  LANE_COUNT,
  LANE_WIDTH,
  LIVES,
  ROAD_HALF_WIDTH,
  TOP_SPEED_CAP,
} from '../logic';
import type { GameEvent, GameState } from '../logic';
import { makeStandInRace } from './stand-in-race';
import type { StandInEvent, StandInRace } from './stand-in-race';
import { RIVAL_CHARACTERS, finite } from './ride';
import type { RideEvent, RideInput, RideSnapshot } from './ride';

type Race = StandInRace<GameState>;

const race = makeStandInRace<GameState>({ create: (seed) => createGame(seed), step });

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

function snapshotOf(state: Race): RideSnapshot {
  const g = state.game;
  return {
    seed: g.seed,
    time: finite(state.time),
    distance: finite(g.distance),
    x: finite(g.x),
    speed: finite(g.speed),
    maxSpeed: finite(g.maxSpeed, 1),
    steer: finite(state.steer),
    lives: finite(g.lives),
    lanterns: finite(g.lanterns),
    score: finite(g.score),
    invulnerable: finite(g.invulnerable),
    offroad: g.offroad,
    gameOver: g.gameOver,
    obstacles: g.obstacles,
    rivals: state.rivals.map((r, i) => ({
      id: r.id,
      character: RIVAL_CHARACTERS[i % RIVAL_CHARACTERS.length] ?? 'witch',
      z: finite(r.z),
      x: finite(r.x),
    })),
    position: state.position,
    racers: state.rivals.length + 1,
    lap: state.lap,
    laps: state.laps,
    lapLength: state.lapLength,
    countdown: state.countdown,
    drifting: state.drifting,
    driftDir: state.driftDir,
    boostCharge: state.boostCharge,
    boostTier: state.boostTier,
    boosting: state.boostLeft > 0,
    finished: state.finished,
    finishTime: state.finishTime,
    finishPlace: state.finishPlace,
  };
}

function gameEvent(e: GameEvent): RideEvent {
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

function eventsOf(state: Race, gameStepped: boolean): RideEvent[] {
  const fromRace: readonly StandInEvent[] = state.events;
  // The stand-in leaves the game untouched during the countdown and after the
  // end, so its events are only fresh when the game was stepped.
  const fromGame = gameStepped ? state.game.events.map(gameEvent) : [];
  return [...fromGame, ...fromRace];
}

function rideOf(state: Race, gameStepped: boolean): Ride {
  return { snapshot: snapshotOf(state), events: eventsOf(state, gameStepped), raw: state };
}

/** A new race on the grid, countdown not yet started. */
export function newRide(seed: number): Ride {
  return rideOf(race.createRace(seed), false);
}

/** Advance the race by `dt` seconds. Never throws for hostile input. */
export function stepRide(ride: Ride, input: RideInput, dt: number): Ride {
  const before = ride.raw as Race;
  const after = race.stepRace(before, { steer: input.steer, gas: input.gas, brake: input.brake, boost: input.boost }, dt);
  return rideOf(after, after.game !== before.game);
}
