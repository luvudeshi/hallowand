// The one file of the race layer that imports the wrapped game (../logic).
// If the game's API changes, this is the only place to adapt.

import { MAX_DT, step } from '../logic';
import type { GameEvent, GameInput, GameState } from '../logic';

export {
  CURVE_MAX,
  CURVE_PUSH,
  GHOST_LIMIT,
  HEARSE_HALF_LENGTH,
  HEARSE_HALF_WIDTH,
  LIVES,
  LANE_WIDTH,
  LATERAL_SPEED,
  MAX_DT,
  ROAD_HALF_WIDTH,
  createGame,
  curvatureAt,
  maxSpeedAt,
} from '../logic';
export type { GameEvent, GameInput, GameState, Obstacle } from '../logic';

/**
 * Advance the wrapped game by `dt` seconds, which may be longer than the game's own MAX_DT
 * (a boost scales dt up). The time is split into equal sub-steps no longer than MAX_DT.
 * Stops early when the game ends or `stopAt` metres is reached. Returns every sub-step's events.
 */
export function stepGame(
  game: GameState,
  input: GameInput,
  dt: number,
  stopAt: number,
): { game: GameState; events: GameEvent[] } {
  const events: GameEvent[] = [];
  if (!(dt > 0)) return { game, events };
  const parts = Math.max(1, Math.ceil(dt / MAX_DT - 1e-9));
  const h = dt / parts;
  let g = game;
  for (let i = 0; i < parts; i += 1) {
    g = step(g, input, h);
    events.push(...g.events);
    if (g.gameOver || g.distance >= stopAt) break;
  }
  return { game: g, events };
}
