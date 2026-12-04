// Public types of Last Ride's game logic. Plain data only, so a state survives
// structuredClone and JSON.stringify. See .kiro/specs/last-ride-logic/design.md.

export interface GameInput {
  steer: number; // -1..1, + = right
  gas: boolean;
  brake: boolean;
}

export interface GameConfig {
  curveScale: number; // 0..1, default 1; 0 = straight road
}

export type ObstacleKind = 'pumpkin' | 'headstone' | 'ghost' | 'lantern';

export interface Obstacle {
  readonly id: number; // unique, increasing with z
  readonly kind: ObstacleKind;
  readonly z: number; // metres along the road
  readonly x: number; // lateral metres from the road centre
  readonly vx: number; // lateral drift in m/s (ghosts only, else 0)
  readonly spent: boolean; // hazard already hit
}

export type GameEvent =
  | { readonly type: 'hit'; readonly obstacle: ObstacleKind; readonly lives: number }
  | { readonly type: 'lantern'; readonly lanterns: number }
  | { readonly type: 'offroad' }
  | { readonly type: 'gameover'; readonly score: number };

export interface GameState {
  readonly seed: number; // normalised uint32
  readonly config: GameConfig;
  readonly time: number; // seconds
  readonly distance: number; // metres
  readonly x: number; // metres from the road centre
  readonly speed: number; // m/s
  readonly maxSpeed: number; // m/s at the current distance
  readonly curvature: number; // road curvature at the hearse
  readonly lives: number;
  readonly lanterns: number;
  readonly score: number;
  readonly invulnerable: number; // seconds remaining
  readonly offroad: boolean;
  readonly gameOver: boolean;
  readonly obstacles: readonly Obstacle[];
  readonly nextSpawnZ: number;
  readonly nextObstacleId: number;
  readonly rng: number; // generator state, uint32
  readonly events: readonly GameEvent[]; // what happened in the last step only
}
