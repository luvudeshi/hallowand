// Public types of Last Ride's kart race layer. Plain data only, so a state survives
// structuredClone and JSON.stringify. See .kiro/specs/last-ride-race/design.md.
//
// Units are metres and seconds, the same as the wrapped game. `x` is lateral metres
// from the road centre (+ = right). `z` is metres along the road; the player is at
// `game.distance`, so a rival is `rival.z - game.distance` metres ahead of the player.

import type { GameEvent, GameInput, GameState } from './wrapped';

export type RivalKind = 'witch' | 'skeleton' | 'pumpkin' | 'vampire' | 'mummy' | 'scarecrow' | 'reaper';
export type RacePhase = 'countdown' | 'racing' | 'finished' | 'dnf';
export type Tier = 0 | 1 | 2 | 3;
/** -1 = left, 1 = right. */
export type Side = -1 | 1;
/** A human's seat in a two-player race: 0 drives with the first input, 1 with the second. */
export type Seat = 0 | 1;

export interface RaceConfig {
  laps: number; // 1..9, default 3
  lapLength: number; // metres, 50..20000, default 800
  rivals: number; // 0..7, default 7
  countdown: number; // seconds, 0..10, default 3
  curveScale: number; // 0..1, default 1; passed to the wrapped game
  autoDrift: boolean; // default true; false = a drift needs the drift flag
  rivalPace: number; // 0.5..1.5, default 1; scales every rival's speed
}

/** One step's input: the wrapped game's steer, gas and brake, plus two optional flags. */
export interface RaceInput extends GameInput {
  drift?: boolean; // drift button held: a gentler steer counts as a drift
  shake?: boolean; // the phone was shaken this step: spend the charge now
}

export interface Rival {
  readonly id: number; // 0..6, stable
  readonly kind: RivalKind;
  readonly name: string;
  readonly z: number; // metres along the road (compare with game.distance)
  readonly x: number; // lateral metres from the road centre
  readonly vx: number; // lateral speed in m/s, for drawing a lean
  readonly speed: number; // m/s
  readonly lane: 0 | 1 | 2; // the lane it is steering for
  readonly place: number; // 1..racers
  readonly pace: number; // base pace, share of the game's top speed
  readonly wavePhase: number; // radians
  readonly waveLength: number; // metres
  readonly bump: number; // seconds left of the slow after a bump
  readonly finished: boolean;
  readonly finishTime: number | null; // race clock when it crossed the line
  readonly seat?: Seat; // set only on the other human in a two-player seat view
  readonly spin?: number; // seconds left of a spin after a bump (#61); absent or 0 when not spinning
}

export interface DriftState {
  readonly active: boolean;
  readonly direction: -1 | 0 | 1; // side being steered to, 0 when not drifting
  readonly time: number; // seconds this drift has lasted
}

export interface BoostState {
  readonly charge: number; // 0..1
  readonly tier: Tier; // tier the charge has reached: 1 from 1/3, 2 from 2/3, 3 at 1
  readonly active: boolean; // a burst is running
  readonly activeTier: Tier; // its tier, 0 when none
  readonly remaining: number; // seconds left of the burst
  readonly factor: number; // BOOST_FACTOR[activeTier]: 1 when no burst
}

export interface BumpState {
  readonly slow: number; // seconds left at BUMP_PACE
  readonly push: -1 | 0 | 1; // side the player is being pushed to
  readonly pushTime: number; // seconds left of the push
}

/** Where the last hazards were kept, so the road never gets too crowded. */
export interface FieldState {
  readonly lastZ: number; // z of the last hazard kept
  readonly laneZ: readonly [number, number, number]; // the same, per lane
}

/** What the race itself reports. The wrapped game's events travel beside these. */
export type RaceOwnEvent =
  | { readonly type: 'countdown'; readonly count: number }
  | { readonly type: 'go' }
  | { readonly type: 'drift-start'; readonly direction: Side }
  | { readonly type: 'drift-end' }
  | { readonly type: 'charge'; readonly tier: 1 | 2 | 3 }
  | { readonly type: 'boost'; readonly tier: 1 | 2 | 3; readonly source: 'drift' | 'shake' | 'lantern' }
  | { readonly type: 'boost-end' }
  | { readonly type: 'bump'; readonly rival: number; readonly side: Side } // side the rival is on
  | { readonly type: 'overtake'; readonly rival: number; readonly position: number }
  | { readonly type: 'overtaken'; readonly rival: number; readonly position: number }
  | { readonly type: 'lap'; readonly lap: number; readonly time: number }
  | { readonly type: 'finish'; readonly place: number; readonly time: number }
  | { readonly type: 'candle'; readonly lives: number; readonly source: 'lap' | 'clean' } // one relit
  | { readonly type: 'dnf' };

/** Everything that can appear in `RaceState.events`: 'hit', 'lantern', 'offroad' and 'gameover' come from the game. */
export type RaceEvent = RaceOwnEvent | GameEvent;

export interface RaceState {
  readonly seed: number; // normalised uint32, same as game.seed
  readonly config: RaceConfig;
  // The wrapped game. The race owns four of its fields: `lives` (the candles), `invulnerable`,
  // `gameOver` and `obstacles` (thinned). Read `events` from the race, not from here.
  readonly game: GameState;
  readonly phase: RacePhase;
  readonly countdown: number; // seconds until go; 0 once racing
  readonly count: number; // number to show: 3, 2, 1; 0 once racing
  readonly time: number; // race clock in seconds since go
  readonly rivals: readonly Rival[]; // in id order
  readonly racers: number; // rivals + 1
  readonly position: number; // 1..racers
  readonly lap: number; // 1..laps
  readonly laps: number;
  readonly lapLength: number; // metres
  readonly raceDistance: number; // laps × lapLength
  readonly progress: number; // 0..1 of the race distance
  readonly finished: boolean;
  readonly dnf: boolean; // did not finish: the last candle went out first
  readonly finishTime: number | null;
  readonly finishPlace: number | null;
  readonly drift: DriftState;
  readonly boost: BoostState;
  readonly bump: BumpState;
  readonly field: FieldState;
  readonly clean: number; // metres driven since the last hit or relit candle
  readonly pace: number; // factor applied to dt in the last step (1 = normal)
  readonly displaySpeed: number; // game.speed × pace, m/s: the speed to show
  readonly events: readonly RaceEvent[]; // what happened in the last step only
}

/** One line of the results table. */
export interface Standing {
  readonly place: number; // 1..racers
  readonly racer: 'player' | number; // 'player' or a rival id
  readonly name: string; // rival name, or 'Kiro' for the player
  readonly finishTime: number | null;
}

// ---- Two players (#53). See "Two players" in the spec's design.md. ---------------------------

export type DuelPhase = 'countdown' | 'racing' | 'over';

/** One input per human, in seat order. */
export type DuelInputs = readonly [RaceInput, RaceInput];

/** One human's own part of a two-player race. Each field means what the RaceState field of the same name means. */
export interface DuelSeat {
  readonly seat: Seat;
  readonly name: string; // 'Player 1' or 'Player 2'
  readonly game: GameState; // this seat's own wrapped game: same road and hazards, own hits
  readonly phase: RacePhase; // this seat's phase
  readonly time: number; // race clock; stops when this seat stops
  readonly vx: number; // sideways speed in the last step, m/s (for a lean when drawn as a rival)
  readonly position: number; // 1..racers among every kart
  readonly lap: number;
  readonly progress: number;
  readonly finished: boolean;
  readonly dnf: boolean;
  readonly finishTime: number | null;
  readonly finishPlace: number | null;
  readonly drift: DriftState;
  readonly boost: BoostState;
  readonly bump: BumpState;
  readonly field: FieldState;
  readonly clean: number;
  readonly pace: number;
  readonly displaySpeed: number;
  readonly events: readonly RaceEvent[]; // this seat's events in the last step only
}

export interface DuelState {
  readonly seed: number;
  readonly config: RaceConfig; // rivals clamped to 0..DUEL_RIVALS
  readonly phase: DuelPhase; // 'over' once both seats have stopped
  readonly countdown: number;
  readonly count: number;
  readonly time: number; // race clock since go
  readonly rivals: readonly Rival[]; // the rivals only, in id order; places count every kart
  readonly racers: number; // rivals + 2
  readonly laps: number;
  readonly lapLength: number;
  readonly raceDistance: number;
  /** The roster racer no rival uses. In a seat view the other human wears its id and kind. */
  readonly guest: { readonly id: number; readonly kind: RivalKind };
  readonly seats: readonly [DuelSeat, DuelSeat];
}

/** One line of the two-player results table. Human rows have racer 'player' and their seat. */
export interface DuelStanding extends Standing {
  readonly seat: Seat | null; // null for a rival
}
