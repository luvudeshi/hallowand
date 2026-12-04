import {
  BASE_SPACING,
  FIRST_SPAWN_Z,
  GHOST_LIMIT,
  GHOST_MAX_SPEED,
  GHOST_MIN_SPEED,
  LANE_WIDTH,
  MIN_SPACING,
  SPACING_JITTER,
  SPACING_SHRINK,
} from './constants';
import { OBSTACLE_KINDS, OBSTACLE_SPECS } from './obstacles';
import { nextRandom, normaliseSeed } from './rng';
import type { Obstacle, ObstacleKind } from './types';

/** The part of a game state that spawning reads and writes. */
export interface World {
  readonly obstacles: readonly Obstacle[];
  readonly rng: number;
  readonly nextSpawnZ: number;
  readonly nextObstacleId: number;
}

/** Expected gap in metres between slots at road position `z`. Shrinks with distance, floors at MIN_SPACING. */
export function spacingAt(z: number): number {
  const d = z > 0 ? z : 0;
  return Math.max(MIN_SPACING, BASE_SPACING - d * SPACING_SHRINK);
}

function pickKind(u: number): ObstacleKind {
  let acc = 0;
  for (const kind of OBSTACLE_KINDS) {
    acc += OBSTACLE_SPECS[kind].weight;
    if (u < acc) return kind;
  }
  return 'lantern';
}

/**
 * Make the obstacle for one slot. Always draws four random numbers (kind, position,
 * speed, direction), so the sequence never depends on which kind came up.
 */
export function spawnObstacle(rng: number, id: number, z: number): { obstacle: Obstacle; rng: number } {
  const k = nextRandom(rng);
  const p = nextRandom(k.state);
  const s = nextRandom(p.state);
  const d = nextRandom(s.state);
  const kind = pickKind(k.value);
  let x: number;
  let vx = 0;
  if (kind === 'ghost') {
    x = (p.value * 2 - 1) * GHOST_LIMIT;
    vx = (GHOST_MIN_SPEED + s.value * (GHOST_MAX_SPEED - GHOST_MIN_SPEED)) * (d.value < 0.5 ? -1 : 1);
  } else {
    const lane = Math.min(2, Math.floor(p.value * 3));
    x = (lane - 1) * LANE_WIDTH;
  }
  return { obstacle: { id, kind, z, x, vx, spent: false }, rng: d.state };
}

/** The world of a new game: the generator seeded, nothing placed yet. */
export function emptyWorld(seed: number): World {
  return { obstacles: [], rng: (normaliseSeed(seed) ^ 0xa5a5a5a5) >>> 0, nextSpawnZ: FIRST_SPAWN_Z, nextObstacleId: 0 };
}

/** Place slots until the next one lies beyond `horizon` metres. */
export function extendWorld(world: World, horizon: number): World {
  if (world.nextSpawnZ > horizon) return world;
  const obstacles = [...world.obstacles];
  let { rng, nextSpawnZ, nextObstacleId } = world;
  while (nextSpawnZ <= horizon) {
    const made = spawnObstacle(rng, nextObstacleId, nextSpawnZ);
    obstacles.push(made.obstacle);
    const jitter = nextRandom(made.rng);
    rng = jitter.state;
    nextObstacleId += 1;
    nextSpawnZ += spacingAt(nextSpawnZ) * (1 - SPACING_JITTER + 2 * SPACING_JITTER * jitter.value);
  }
  return { obstacles, rng, nextSpawnZ, nextObstacleId };
}
