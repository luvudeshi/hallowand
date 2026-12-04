// Public API of Last Ride's game logic. The view imports from here only.
export { createGame, scoreOf, step } from './game';
export { curvatureAt, laneIndexOf } from './road';
export { maxSpeedAt } from './speed';
export { spacingAt } from './spawn';
export { OBSTACLE_SPECS } from './obstacles';
export * from './constants';
export type {
  GameConfig,
  GameEvent,
  GameInput,
  GameState,
  Obstacle,
  ObstacleKind,
} from './types';
