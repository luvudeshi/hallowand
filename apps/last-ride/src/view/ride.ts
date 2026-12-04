// The view's own picture of a race. Plain data, no DOM.
// Only logic.ts knows how to make these from the real race state, so a rename
// in the logic (#6) or the race layer (#16) costs one edit there.

export type RacerCharacter =
  | 'ghost'
  | 'witch'
  | 'skeleton'
  | 'pumpkin-head'
  | 'vampire'
  | 'mummy'
  | 'scarecrow'
  | 'reaper';

/** The seven rivals, in grid order. The player is always the ghost. */
export const RIVAL_CHARACTERS: readonly RacerCharacter[] = [
  'witch',
  'skeleton',
  'pumpkin-head',
  'vampire',
  'mummy',
  'scarecrow',
  'reaper',
];

export type ObstacleKind = 'pumpkin' | 'headstone' | 'ghost' | 'lantern';

export interface RideObstacle {
  readonly id: number;
  readonly kind: ObstacleKind;
  readonly z: number; // metres along the road
  readonly x: number; // metres from the road centre
  readonly spent: boolean;
}

export interface RideRival {
  readonly id: number;
  readonly character: RacerCharacter;
  readonly name: string;
  readonly z: number;
  readonly x: number;
}

/** One line of the results table. */
export interface RideStanding {
  readonly place: number;
  readonly name: string;
  readonly player: boolean;
  readonly time: number | null; // null while still out on the road
}

export interface RideSnapshot {
  readonly seed: number;
  readonly time: number; // race clock, seconds
  readonly distance: number; // metres driven
  readonly x: number; // metres from the road centre
  readonly speed: number; // m/s, the speed to show (higher in a boost)
  readonly maxSpeed: number; // m/s
  readonly steer: number; // -1..1, the last input, for the lean
  readonly lives: number;
  readonly lanterns: number;
  readonly score: number;
  readonly invulnerable: number; // seconds left
  readonly offroad: boolean;
  readonly gameOver: boolean;
  readonly obstacles: readonly RideObstacle[];
  readonly rivals: readonly RideRival[];
  readonly position: number; // 1 = leading
  readonly racers: number;
  readonly lap: number; // 1-based
  readonly laps: number;
  readonly lapLength: number; // metres
  readonly countdown: number; // seconds until go, 0 once racing
  readonly drifting: boolean;
  readonly driftDir: -1 | 0 | 1;
  readonly boostCharge: number; // 0..1
  readonly boostTier: 0 | 1 | 2 | 3;
  readonly boosting: boolean; // a burst is active
  readonly finished: boolean;
  readonly finishTime: number; // seconds
  readonly finishPlace: number;
}

export type RideEvent =
  | { readonly type: 'hit' }
  | { readonly type: 'lantern'; readonly lanterns: number }
  | { readonly type: 'offroad' }
  | { readonly type: 'gameover' }
  | { readonly type: 'countdown'; readonly count: number }
  | { readonly type: 'go' }
  | { readonly type: 'overtake' }
  | { readonly type: 'overtaken' }
  | { readonly type: 'drift-start' }
  | { readonly type: 'charge'; readonly tier: number } // the boost meter reached a tier
  | { readonly type: 'bump' } // a rival's kart touched ours
  | { readonly type: 'boost'; readonly tier: number }
  | { readonly type: 'lap'; readonly lap: number }
  | { readonly type: 'candle'; readonly lives: number; readonly atLap: boolean } // one candle relit
  | { readonly type: 'finish'; readonly place: number; readonly time: number };

export interface RideInput {
  readonly steer: number; // -1..1, + = right
  readonly gas: boolean;
  readonly brake: boolean;
  readonly boost: boolean; // true for the step in which the boost is asked for
}

/** A finite number, or `fallback` for NaN and the infinities. */
export function finite(value: number, fallback = 0): number {
  return Number.isFinite(value) ? value : fallback;
}

export function clamp(value: number, min: number, max: number): number {
  if (Number.isNaN(value)) return min;
  return value < min ? min : value > max ? max : value;
}
