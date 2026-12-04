import {
  CULL_BEHIND,
  CURVE_PUSH,
  GHOST_ACTIVE_RANGE,
  HEARSE_HALF_WIDTH,
  HIT_SPEED_FACTOR,
  INVULN_SECONDS,
  LANTERN_SCORE,
  LATERAL_SPEED,
  LIVES,
  MAX_DT,
  ROAD_HALF_WIDTH,
  SPAWN_AHEAD,
  X_LIMIT,
} from './constants';
import { driftGhost, overlaps } from './obstacles';
import { normaliseSeed } from './rng';
import { curvatureAt } from './road';
import { maxSpeedAt, nextSpeed } from './speed';
import { emptyWorld, extendWorld } from './spawn';
import type { GameConfig, GameEvent, GameInput, GameState, Obstacle } from './types';

/** Score: whole metres driven plus LANTERN_SCORE per lantern. */
export function scoreOf(distance: number, lanterns: number): number {
  return Math.floor(distance) + LANTERN_SCORE * lanterns;
}

function sanitiseScale(scale: number | undefined): number {
  if (scale === undefined || Number.isNaN(scale)) return 1;
  return Math.max(0, Math.min(1, scale));
}

function sanitiseSteer(steer: unknown): number {
  if (typeof steer !== 'number' || Number.isNaN(steer)) return 0;
  return Math.max(-1, Math.min(1, steer));
}

function sanitiseDt(dt: unknown): number {
  if (typeof dt !== 'number' || !Number.isFinite(dt) || dt <= 0) return 0;
  return Math.min(dt, MAX_DT);
}

/** A new run: three lives, centre lane, standing still, the road populated ahead. */
export function createGame(seed: number, config: Partial<GameConfig> = {}): GameState {
  const normalised = normaliseSeed(seed);
  const curveScale = sanitiseScale(config.curveScale);
  const world = extendWorld(emptyWorld(normalised), SPAWN_AHEAD);
  return {
    seed: normalised,
    config: { curveScale },
    time: 0,
    distance: 0,
    x: 0,
    speed: 0,
    maxSpeed: maxSpeedAt(0),
    curvature: curvatureAt(normalised, 0, curveScale),
    lives: LIVES,
    lanterns: 0,
    score: 0,
    invulnerable: 0,
    offroad: false,
    gameOver: false,
    obstacles: world.obstacles,
    nextSpawnZ: world.nextSpawnZ,
    nextObstacleId: world.nextObstacleId,
    rng: world.rng,
    events: [],
  };
}

/**
 * Advance the game by `dt` seconds. Pure: returns a new state, never touches its arguments.
 * Once the game is over the state no longer changes (only `events` is cleared).
 */
export function step(state: GameState, input: GameInput, dt: number): GameState {
  if (state.gameOver) return { ...state, events: [] };

  const steer = sanitiseSteer(input.steer);
  const h = sanitiseDt(dt);
  const events: GameEvent[] = [];

  // Sideways: steering, minus the push of the bend, kept on the road and its shoulder.
  const push = state.curvature * state.speed * state.speed * CURVE_PUSH;
  const x = Math.max(-X_LIMIT, Math.min(X_LIMIT, state.x + (steer * LATERAL_SPEED - push) * h));

  const offroad = Math.abs(x) + HEARSE_HALF_WIDTH > ROAD_HALF_WIDTH;
  if (offroad && !state.offroad) events.push({ type: 'offroad' });

  // Forwards.
  let speed = nextSpeed(state.speed, input.gas === true, input.brake === true, offroad, state.distance, h);
  const distance = state.distance + ((state.speed + speed) / 2) * h;

  // The world ahead.
  const near = (o: Obstacle): Obstacle => (o.z - distance <= GHOST_ACTIVE_RANGE ? driftGhost(o, h) : o);
  const world = extendWorld(
    { obstacles: state.obstacles.map(near), rng: state.rng, nextSpawnZ: state.nextSpawnZ, nextObstacleId: state.nextObstacleId },
    distance + SPAWN_AHEAD,
  );

  // Pickups and crashes, nearest first.
  let invulnerable = Math.max(0, state.invulnerable - h);
  let lives = state.lives;
  let lanterns = state.lanterns;
  let gameOver = false;
  const kept: Obstacle[] = [];
  for (const o of world.obstacles) {
    if (gameOver || o.spent || !overlaps(o, x, state.distance, distance)) {
      kept.push(o);
    } else if (o.kind === 'lantern') {
      lanterns += 1;
      events.push({ type: 'lantern', lanterns });
    } else if (invulnerable > 0) {
      kept.push(o);
    } else {
      lives -= 1;
      invulnerable = INVULN_SECONDS;
      speed *= HIT_SPEED_FACTOR;
      kept.push({ ...o, spent: true });
      events.push({ type: 'hit', obstacle: o.kind, lives });
      if (lives === 0) gameOver = true;
    }
  }

  const score = scoreOf(distance, lanterns);
  if (gameOver) events.push({ type: 'gameover', score });

  return {
    ...state,
    time: state.time + h,
    distance,
    x,
    speed,
    maxSpeed: maxSpeedAt(distance),
    curvature: curvatureAt(state.seed, distance, state.config.curveScale),
    lives,
    lanterns,
    score,
    invulnerable,
    offroad,
    gameOver,
    obstacles: kept.filter((o) => o.z >= distance - CULL_BEHIND),
    nextSpawnZ: world.nextSpawnZ,
    nextObstacleId: world.nextObstacleId,
    rng: world.rng,
    events,
  };
}
