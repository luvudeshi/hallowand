# Last Ride race: design

Requirements: `requirements.md`. All code lives in `apps/last-ride/src/race/` and runs in Node. It wraps `apps/last-ride/src/logic/` (spec: `.kiro/specs/last-ride-logic/`) and edits none of it.

## Overview

`createRace(seed, config?)` builds a `RaceState` around `createGame(seed)`. `stepRace(state, input, dt)` advances it: it counts down, then on each step works out the drift and the boost, steps the wrapped game with a scaled `dt`, moves the seven rivals, resolves bumps, and derives the place, the lap and the finish. The view draws everything from the returned `RaceState` and plays sounds from its `events`.

## Architecture

```
apps/last-ride/src/race/
├── types.ts       RaceState, Rival, RaceInput, RaceEvent, RaceConfig (public)
├── constants.ts   every tunable number of the race, with units
├── wrapped.ts     the one file that imports ../logic (adapter, Req 3.6)
├── rng.ts         seeded helpers: hash, generator, shuffle (no Math.random)
├── roster.ts      rival kinds, names, starting grid, pace profiles
├── boost.ts       drift detection, charge, tiers, spending, boost timer
├── fair.ts        fair play: thinning the hazards, the kerb (Req 15)
├── rivals.ts      rival speed, rubber band, lane choice, lateral movement
├── standings.ts   who is ahead, places, position
├── race.ts        createRace, stepRace
├── autopilot.ts   a scripted driver, for the tests and for a demo lap
├── index.ts       public API for the view
└── README.md
```

Dependencies point one way: `wrapped` ← `constants`, `types` ← `rng` ← `roster`, `boost`, `rivals`, `standings` ← `race`, `autopilot` ← `index`. Only `wrapped.ts` imports from `../logic`, and only from its `index.ts` (Req 3.6, 14.2).

### Data flow of one `stepRace(state, input, dt)`

1. Sanitise `dt` and the input (Req 1.5). If `dt` is 0 or the race has ended, return `{ ...state, events: [] }` (Req 8.5).
2. **Countdown.** Lower `countdown`; emit `countdown` or `go`; return without touching the game or the rivals (Req 2).
3. **Drift and spending**, from the game state before the step: start, hold or end the drift; add drift charge; spend on release or shake (Req 10, 11). The drift check uses the steer after the kerb (Req 15.5).
4. **Pace.** `pace = BOOST_FACTOR[active tier] × (bump slow ? BUMP_PACE : 1)`.
5. **Wrapped game.** Call `step` with the steer (plus any bump push, then trimmed by the kerb) and `dt × pace`, in `ceil(dt × pace / MAX_DT)` equal sub-steps. The game is lent `SPARE_LIVES` for the step, so it never ends the race by itself. Stop early if the line is crossed. Collect every sub-step's events (Req 3, 15.2, 15.5).
6. **After the game step.** Each `lantern` event adds charge. A `hit` takes a candle, starts the safe time, empties the charge and ends drift and boost (Req 10.4, 10.7, 15.2, 15.3). `RELIGHT_METRES` of clean road relight a candle (Req 15.4). Run down the boost and bump timers by the real `dt`.
7. **Rivals.** Move each rival by the real `dt`: lane choice, lateral move, speed, `z`, finish time (Req 5, 6).
8. **Bumps.** For each rival overlapping the player: nudge it, start its slow timer, start the player's push and slow timers (Req 12).
9. **Standings.** Finish or dnf for the player; a candle at each lap line; the game handed on with the real candles, the safe time and the thinned road; places and position; `overtake` / `overtaken` by comparing who was ahead before and after; `lap` (Req 7, 8, 9, 15).

Event order in one step: `countdown` / `go`; `drift-end`, `boost`, `drift-start`, `charge` (from drift time); the game's events, each `lantern` followed by any `charge` it caused and each `hit` by the `drift-end` and `boost-end` it caused; `boost-end` (time ran out); `bump`; `overtake` / `overtaken`; `lap`, each followed by the `candle` it relit; `finish`, or `gameover` then `dnf`. A `candle` for a clean stretch comes right after the game's events.

### Why these choices

- **Boost by scaled `dt`.** `GameInput` has no boost field and issue #16 may not edit the game. Stepping the game with `dt × 1.3` moves the kart 30 percent further in the same real time, which is what a boost should look like. The trade-off: everything inside the game runs faster for the length of the boost, not only the kart. Steering is 30 to 50 percent quicker, acceleration is quicker, ghosts drift faster, the invulnerability timer runs down faster, and `game.time` runs ahead of the race clock (use `RaceState.time` for the HUD). The kart's `game.speed` does not show the boost either, so the state exposes `displaySpeed = game.speed × pace`. For bursts of 1.5 to 3 seconds this reads as "everything rushes past", which suits a boost. The same trick, with a factor below 1, gives the moment of lost pace after a bump.
- **Sub-steps.** The game clamps `dt` to `MAX_DT = 0.1`. A boosted `dt` can reach 0.15, so it is split in two. `game.events` then holds only the last sub-step's events; the view must read `RaceState.events`, which has them all.
- **The player's bump is a steering bias**, not a write to `game.x`. Apart from the four fields of fair play (Req 3.1), `game` stays a product of `step`.
- **Drift is plain hard steering**, not a mode that changes how the kart handles. The wrapped game gets the true steer, so dodging is never made worse by an accidental drift. Because steering at the threshold moves the kart 4.2 m/s sideways, a long drift only fits where the road's bend pushes back, which is where a drift belongs. On a straight, one lane change at the threshold gives 0.7 s of drift, a little under tier 1, and a sweep across the whole road reaches tier 2.
- **Charge is kept below tier 1.** A drift that ends early keeps its charge, so two lane changes or a lantern can finish the job. Only a hit loses charge.
- **No drift charge during a burst.** While a boost is running, drifting adds nothing (lanterns still do). Without this rule, weaving non-stop would chain bursts with no gap. With it, a driver who taps full lock at random (seeds 1 to 300, 550 m laps) fires about 14 bursts a race and finishes about 10 percent sooner than one who never boosts.
- **Laps are stretches of the endless road.** The road does not loop; a lap is `lapLength` metres of it. The view may draw a gate at each multiple of `lapLength`.
- **Rivals pass through obstacles.** They steer round hazards for looks (Req 6.2) but nothing happens if one is touched. The pumpkins are on their side.
- **Rubber band with a dead zone.** Within 20 m of the player the rivals drive their own pace, so a pass is earned. Far ahead they ease off, far behind they push, so the pack stays in view.
- **Rival pace against the player.** The player's top speed is the game's `maxSpeed` (pace 1.0). Rival base paces run from 0.88 to 1.04, with a wave of 2 percent on top: the slow half of the field is there to be passed in lap 1, the quick ones are beaten only with boosts. Measured over seeds 1 to 300, three laps of 550 m, 60 steps a second: a driver who holds the gas and keeps the middle lane (never dodges, never boosts) finished all 300, 4th in 235 and 3rd to 5th in all, and was 5th on average at the end of lap 1; the same driver shaking at every chance averaged 3.4; a driver tapping full lock at random won 290 and lost every candle in 8. The `bold` scripted driver wins seeds 1 to 6 and the `steady` one ends in the first four (the unit tests). `config.rivalPace` moves the whole field if the owner wants it harder or easier.
- **Fair play is the race's job (Req 15).** The wrapped game is an endless runner: a slot every 48 m shrinking to 24 m, three in four of them hazards, three lives, 1.5 s of safety after a hit, and a shoulder that begins 0.6 m outside the outer lanes and brakes the kart to 8 m/s. Before these rules a driver who held the gas and kept the middle lane lost all three candles at about 520 m in 300 seeds of 300, and half a second of full lock from the middle lane put the kart on the shoulder. Issue #7 may not edit the game, so the race owns four of its fields. It lends the game `SPARE_LIVES` for each step and writes the real candle count back, so the game never ends the race. It drops hazards that are too early or too close (`fair.ts`, `thinField`). It sets a longer safe time after a hit. It relights candles. And it trims the steer at the kerb (`kerbSteer`), which also means `offroad` no longer happens through steering.
- **The race freezes when it ends.** Like the wrapped game after game over, an ended race returns itself. The place and time cannot change, and the property is easy to state.
- **No stored generator.** The grid and pace profiles are drawn once in `createRace`. Lane wishes come from a stateless hash of `(seed, rival id, road segment)`. So the state needs no rng field of its own.

## Constants (`constants.ts`)

| Name | Value | Meaning |
|---|---|---|
| `MAX_RIVALS` | 7 | |
| `DEFAULT_LAPS` | 3 | allowed 1..9 |
| `DEFAULT_LAP_LENGTH` | 800 m | allowed 50..20000 |
| `DEFAULT_COUNTDOWN` | 3 s | allowed 0..10 |
| `DRIFT_STEER` | 0.6 | steer that counts as a drift |
| `DRIFT_STEER_BUTTON` | 0.45 | the same while the `drift` flag is set |
| `DRIFT_MIN_SPEED` | 12 m/s | |
| `CHARGE_SECONDS` | 2.4 s | drift time for a full charge: tiers at 0.8, 1.6 and 2.4 s |
| `LANTERN_CHARGE` | 0.34 | one lantern is tier 1 |
| `START_CHARGE` | 0.34 | the charge a race starts with |
| `BOOST_FACTOR` | 1, 1.3, 1.4, 1.5 | pace by tier 0..3 |
| `BOOST_SECONDS` | 0, 1.5, 2.2, 3 s | length by tier 0..3 |
| `RIVAL_HALF_WIDTH` | 0.7 m | |
| `RIVAL_HALF_LENGTH` | 1.2 m | |
| `RIVAL_X_LIMIT` | 3.8 m | `ROAD_HALF_WIDTH − RIVAL_HALF_WIDTH` |
| `RIVAL_ACCEL` | 11 m/s² | |
| `RIVAL_DECEL` | 8 m/s² | |
| `RIVAL_LATERAL` | 4 m/s | |
| `RIVAL_STEER_GAIN` | 3 /s | lateral speed per metre off the line |
| `PACE_MIN`, `PACE_MAX` | 0.88, 1.04 | share of the game's top speed |
| `PACE_WAVE` | 0.02 | |
| `PACE_WAVE_MIN`, `PACE_WAVE_MAX` | 160, 320 m | wavelength |
| `BAND_NEAR`, `BAND_FAR` | 20, 160 m | |
| `BAND_SLOW`, `BAND_FAST` | 0.14, 0.2 | |
| `GRID_FIRST`, `GRID_GAP` | 6, 5 m | |
| `LANE_HOLD` | 90 m | |
| `AVOID_AHEAD` | 30 m | |
| `CLOSING_RANGE` | 25 m | |
| `ALONGSIDE` | 6 m | |
| `RIVAL_GAP` | 10 m | |
| `CURVE_LEAN` | 1 m | per unit of curvature |
| `BUMP_NUDGE` | 0.9 m | |
| `BUMP_STEER` | 0.6 | |
| `BUMP_PUSH_SECONDS` | 0.25 s | |
| `BUMP_PACE` | 0.9 | |
| `BUMP_SECONDS` | 0.5 s | |
| `CLEAR_START` | 150 m | no hazard before this |
| `HAZARD_GAP` | 60 m | least gap between two hazards |
| `HAZARD_LANE_GAP` | 180 m | least gap between two hazards in one lane |
| `SAFE_SECONDS` | 3 s | safe time after a hit |
| `RELIGHT_METRES` | 100 m | clean road that relights a candle |
| `SPARE_LIVES` | 8 | lent to the game for one step |
| `KERB_MARGIN` | 0.05 m | the kerb sits this far inside the road edge |

From the wrapped game, read through `wrapped.ts`: `LIVES`, `MAX_DT`, `LANE_WIDTH`, `ROAD_HALF_WIDTH`, `HEARSE_HALF_WIDTH`, `HEARSE_HALF_LENGTH`, `maxSpeedAt`, `curvatureAt`, and for the scripted driver `LATERAL_SPEED`, `CURVE_PUSH`, `GHOST_LIMIT`.

The roster (all names invented for this game):

| id | kind | name |
|---|---|---|
| 0 | `witch` | Granny Hex |
| 1 | `skeleton` | Rattle |
| 2 | `pumpkin` | Gourdon |
| 3 | `vampire` | Baron Dusk |
| 4 | `mummy` | Tatters |
| 5 | `scarecrow` | Old Thatch |
| 6 | `reaper` | Mr Toll |

## Components and interfaces

### Public types (`types.ts`)

```ts
import type { GameEvent, GameInput, GameState } from './wrapped';

export type RivalKind = 'witch' | 'skeleton' | 'pumpkin' | 'vampire' | 'mummy' | 'scarecrow' | 'reaper';
export type RacePhase = 'countdown' | 'racing' | 'finished' | 'dnf';
export type Tier = 0 | 1 | 2 | 3;
export type Side = -1 | 1;            // -1 = left, 1 = right

export interface RaceConfig {
  laps: number;        // 1..9, default 3
  lapLength: number;   // metres, 50..20000, default 800
  rivals: number;      // 0..7, default 7
  countdown: number;   // seconds, 0..10, default 3
  curveScale: number;  // 0..1, default 1; passed to the wrapped game
  autoDrift: boolean;  // default true; false = a drift needs the drift flag
  rivalPace: number;   // 0.5..1.5, default 1; scales every rival's speed
}

export interface RaceInput extends GameInput {
  drift?: boolean;     // drift button held: a gentler steer counts as a drift
  shake?: boolean;     // the phone was shaken this step: spend the charge now
}

export interface Rival {
  readonly id: number;            // 0..6, stable
  readonly kind: RivalKind;
  readonly name: string;
  readonly z: number;             // metres along the road (compare with game.distance)
  readonly x: number;             // lateral metres from the road centre
  readonly vx: number;            // lateral speed in m/s, for drawing a lean
  readonly speed: number;         // m/s
  readonly lane: 0 | 1 | 2;       // the lane it is steering for
  readonly place: number;         // 1..racers
  readonly pace: number;          // base pace, share of the game's top speed
  readonly wavePhase: number;     // radians
  readonly waveLength: number;    // metres
  readonly bump: number;          // seconds left of the slow after a bump
  readonly finished: boolean;
  readonly finishTime: number | null;
}

export interface DriftState {
  readonly active: boolean;
  readonly direction: -1 | 0 | 1; // side being steered to, 0 when not drifting
  readonly time: number;          // seconds this drift has lasted
}

export interface BoostState {
  readonly charge: number;        // 0..1
  readonly tier: Tier;            // tier the charge has reached
  readonly active: boolean;       // a burst is running
  readonly activeTier: Tier;      // its tier, 0 when none
  readonly remaining: number;     // seconds left of the burst
  readonly factor: number;        // BOOST_FACTOR[activeTier]
}

export interface BumpState {
  readonly slow: number;          // seconds left at BUMP_PACE
  readonly push: -1 | 0 | 1;      // side the player is being pushed to
  readonly pushTime: number;      // seconds left of the push
}

export type RaceOwnEvent =
  | { readonly type: 'countdown'; readonly count: number }
  | { readonly type: 'go' }
  | { readonly type: 'drift-start'; readonly direction: Side }
  | { readonly type: 'drift-end' }
  | { readonly type: 'charge'; readonly tier: 1 | 2 | 3 }
  | { readonly type: 'boost'; readonly tier: 1 | 2 | 3; readonly source: 'drift' | 'shake' }
  | { readonly type: 'boost-end' }
  | { readonly type: 'bump'; readonly rival: number; readonly side: Side }   // side the rival is on
  | { readonly type: 'overtake'; readonly rival: number; readonly position: number }
  | { readonly type: 'overtaken'; readonly rival: number; readonly position: number }
  | { readonly type: 'lap'; readonly lap: number; readonly time: number }
  | { readonly type: 'finish'; readonly place: number; readonly time: number }
  | { readonly type: 'dnf' };

export type RaceEvent = RaceOwnEvent | GameEvent;

export interface RaceState {
  readonly seed: number;             // normalised uint32, same as game.seed
  readonly config: RaceConfig;
  readonly game: GameState;          // the wrapped game, untouched
  readonly phase: RacePhase;
  readonly countdown: number;        // seconds until go; 0 once racing
  readonly count: number;            // number to show: 3, 2, 1; 0 once racing
  readonly time: number;             // race clock in seconds since go
  readonly rivals: readonly Rival[]; // in id order
  readonly racers: number;           // rivals + 1
  readonly position: number;         // 1..racers
  readonly lap: number;              // 1..laps
  readonly laps: number;
  readonly lapLength: number;        // metres
  readonly raceDistance: number;     // laps × lapLength
  readonly progress: number;         // 0..1 of the race distance
  readonly finished: boolean;
  readonly dnf: boolean;
  readonly finishTime: number | null;
  readonly finishPlace: number | null;
  readonly drift: DriftState;
  readonly boost: BoostState;
  readonly bump: BumpState;
  readonly pace: number;             // factor applied to dt in the last step
  readonly displaySpeed: number;     // game.speed × pace, m/s
  readonly events: readonly RaceEvent[];
}
```

### Public functions (`index.ts`)

```ts
export function createRace(seed: number, config?: Partial<RaceConfig>): RaceState;
export function stepRace(state: RaceState, input: RaceInput, dt: number): RaceState;
export function tierOf(charge: number): Tier;                       // boost.ts
export function standings(state: RaceState): readonly Standing[];   // standings.ts, for the results screen
export function autopilot(state: RaceState, style?: 'steady' | 'bold'): RaceInput; // autopilot.ts

export interface Standing {
  readonly place: number;            // 1..racers
  readonly racer: 'player' | number; // 'player' or a rival id
  readonly name: string;             // rival name, or 'You'
  readonly finishTime: number | null;
}
```

### Internal functions

```ts
// roster.ts
export function createRivals(seed: number, count: number): Rival[];

// boost.ts
export function wantsDrift(game: GameState, input: CleanInput, autoDrift: boolean): -1 | 0 | 1;
export function updateDrift(drift: DriftState, boost: BoostState, want: -1 | 0 | 1, shake: boolean, dt: number,
  events: RaceEvent[]): { drift: DriftState; boost: BoostState };
export function addCharge(boost: BoostState, amount: number, events: RaceEvent[]): BoostState;
export function spend(boost: BoostState): BoostState;
export function tickBoost(boost: BoostState, dt: number, events: RaceEvent[]): BoostState;

// rivals.ts
export function rubberBand(gap: number): number;                    // gap = rival z − player distance
export function targetSpeed(rival: Rival, playerDistance: number, rivalPace: number): number;
export function chooseLane(rival: Rival, all: readonly Rival[], game: GameState, playerSpeed: number, seed: number): 0 | 1 | 2;
export function stepRival(rival: Rival, all: readonly Rival[], ctx: RivalContext, dt: number): Rival;

// standings.ts
export function isAhead(rival: Rival, distance: number, playerFinishTime: number | null): boolean;
export function withPlaces(rivals: readonly Rival[], distance: number, playerFinishTime: number | null):
  { rivals: Rival[]; position: number };

// wrapped.ts
export function stepGame(game: GameState, input: GameInput, dt: number, stopAt: number):
  { game: GameState; events: GameEvent[] };
```

### Rival lane choice

Each lane gets a cost, and the rival steers for the cheapest (ties: its current lane, then the lower index):

| Term | Cost |
|---|---|
| not the lane the seed wishes for at this `z` | 1 |
| each lane away from its current lane | 0.4 |
| a hazard within `AVOID_AHEAD` ahead in the lane | 6 |
| a slower rival within `RIVAL_GAP` ahead in the lane | 3 |
| the player is in the lane, and the rival is closing from behind or alongside | 12 |

The line it steers for is the lane centre minus `curvature × CURVE_LEAN`, clamped to `±RIVAL_X_LIMIT`. Lateral speed is `clamp((line − x) × RIVAL_STEER_GAIN, ±RIVAL_LATERAL)`, and `x` is clamped to `±RIVAL_X_LIMIT` after every move and every bump (Req 6.6).

### Rubber band

With `gap = rival z − player distance` and `t = clamp((|gap| − BAND_NEAR) / (BAND_FAR − BAND_NEAR), 0, 1)`: the band is `1 − BAND_SLOW × t` when the rival is ahead and `1 + BAND_FAST × t` when it is behind.

## Data models

`RaceState`, `Rival` and the small state objects above are the whole model. They hold only numbers, booleans, strings, `null`, arrays and plain objects (Req 1.6). `game` is the wrapped `GameState` and follows its own spec.

## Correctness properties

Each property is a fast-check test with `numRuns: 200` or more, in `tests/property/last-ride-race*.property.test.ts`. Generators produce a seed, a config with short laps (so races reach the finish) and a run of up to about 1300 steps, each with `steer` in −1..1, random `gas`, `brake`, `drift` and `shake`, and `dt` in 0..0.1, unless the property says otherwise.

- **Property 1: Determinism.** For any seed, config and input sequence, two races built and stepped the same way are deeply equal after every step. *Validates 1.4.*
- **Property 2: Purity.** For any state, input and `dt`, `stepRace` leaves the state and the input it was given unchanged (compared with a deep clone taken before the call). *Validates 1.3.*
- **Property 3: Hostile values.** For any `steer`, `dt` and config numbers, including `NaN` and `±Infinity`, every number in the next state is finite and Properties 4, 5 and 6 still hold. *Validates 1.2, 1.5.*
- **Property 4: Position.** For any reachable state, `position` is a whole number in 1..`racers` and equals 1 plus the number of rivals ahead (as defined in 7.2). While nobody has finished that is 1 plus the number of rivals with `z > game.distance`. *Validates 7.1, 7.2.*
- **Property 5: Rivals stay on the road.** For any reachable state, every rival has `|x| + RIVAL_HALF_WIDTH ≤ ROAD_HALF_WIDTH`, a speed of 0 or more, and a `z` no lower than in the state before. Its `id`, `kind` and `name` never change, and no kind appears twice. *Validates 4.1, 5.1, 6.6.*
- **Property 6: Charge.** For any step, the charge is within 0..1 and `boost.tier = tierOf(charge)`. If the charge is higher after the step than before, then the kart is drifting after the step or the step's events hold a `lantern`. *Validates 10.3, 10.4, 10.5, 10.6.*
- **Property 7: The wrapped game only moves forward.** For any step, `game.lives` stays within 0..3 and falls by the number of `hit` events less the number of `candle` events, `game.score` does not fall and `game.distance` does not fall. *Validates 3.4, 12.3, 15.2, 15.4.*
- **Property 8: Laps.** For any reachable state, `1 ≤ lap ≤ laps`, `lap` is no lower than in the state before, and `lap = min(laps, floor(game.distance / lapLength) + 1)`. *Validates 8.1, 8.2.*
- **Property 9: The end is final.** For any ended state, any further step returns a state equal to it apart from empty `events`. So `finishPlace` and `finishTime` never change. A finished state has `finishPlace = position` and a `finishTime` no greater than `time`; a dnf state has both `null`. *Validates 8.4, 8.5, 9.1.*
- **Property 10: The countdown holds everything.** For any step that starts in `countdown`, the game and the rivals are unchanged, and `count = ceil(countdown)`. *Validates 2.1, 2.2, 2.4.*
- **Property 11: Pace.** For any step, `pace` is `BOOST_FACTOR[tier]` of a tier, times 1 or `BUMP_PACE`; `displaySpeed = game.speed × pace`; `boost.remaining` is within 0..`BOOST_SECONDS[3]`; and `game.time` rises by no more than `dt × pace`. *Validates 3.2, 3.5, 11.4.*
- **Property 12: Event bookkeeping.** For any step, the number of `lap` events equals the rise of `lap`; a `finish` event appears iff `finished` became true; a `dnf` event appears iff `dnf` became true; the position after equals the position before minus `overtake` events plus `overtaken` events; and the number of `lantern` events equals the rise of `game.lanterns`. *Validates 3.3, 7.4, 8.3, 13.1, 13.3.*
- **Property 13: Places.** For any reachable state, the rivals' `place` values together with `position` are the numbers 1..`racers`, each once, and `standings(state)` lists the same order. *Validates 7.3.*
- **Property 15: Holding the gas and keeping a lane finishes the race.** For any seed, a driver who holds the gas and steers back to the middle of the road finishes three laps of 550 m with a candle lit at every step. *Validates 15.6.* (In `last-ride-race-fair.property.test.ts`, as are 16 and 17.)
- **Property 16: The kerb holds and the road is never crowded.** For any seed and any run of held steers and shakes at 60 steps a second, the kart is never off the road or past the kerb, and the hazards in sight are past the clear start and `HAZARD_GAP` apart. *Validates 15.1, 15.5.*
- **Property 17: The last candle ends the race, once.** For any seed, with one candle left and a hazard dead ahead, the race ends with one `hit`, then `gameover`, then `dnf`, and the state is final. *Validates 9.1, 15.2.*
- **Property 14: Rubber band.** For any gap, `rubberBand(gap)` is within `1 − BAND_SLOW`..`1 + BAND_FAST`, is exactly 1 within `BAND_NEAR`, never rises as the gap grows, and `targetSpeed` is never negative. *Validates 5.2, 5.3.*

Example tests (`tests/unit/last-ride-race*.test.ts`) cover: the created state and the grid (1.1, 4.2); config clamping (1.2); the countdown events one by one (2.3 to 2.5); a drift that charges through the three tiers and boosts on release (10, 11.1); a shake (11.2); a lantern's charge (10.4); a hit losing the charge (10.7); the sub-stepped boost (3.2); a bump (12); laps and the finish with a short race (8); a dnf (9.1); a rival finishing (5.4); a rival avoiding the player and a hazard (6.2, 6.3); and whole races driven by a scripted driver, to check that a drive with boosts can win, that a drive without them still finishes near the front, and that standing still comes last (5, user story). `tests/unit/last-ride-race-fair.test.ts` covers fair play with 200 fixed seeds: the lane-keeping driver finishes mid-pack, a driver who steers at random rarely loses every candle, the first shake shows a clear jump in speed, the thinning rule, a hit, the safe time, both ways a candle relights, and the kerb (15, 11.6, 11.7).

## Error handling

Nothing throws. Bad values are repaired at the edge:

- `dt` that is `NaN`, infinite, 0 or negative: the step changes nothing but clears `events`. `dt` above `MAX_DT`: clamped.
- `steer` that is `NaN`: 0. Outside −1..1: clamped. Flags count only when exactly `true`.
- Config numbers that are `NaN` or infinite: the default. Out of range: clamped. `laps` and `rivals` are rounded down to whole numbers.
- A seed of any kind: normalised by the wrapped game; the Race uses `game.seed`.

## Testing strategy

- Unit tests with concrete numbers for each rule, in `tests/unit/last-ride-race.test.ts` (create, countdown, laps, finish, dnf, bumps), `last-ride-race-boost.test.ts` (drift, charge, boost) and `last-ride-race-rivals.test.ts` (roster, rubber band, lanes, whole-race drives).
- Property tests for Properties 1 to 14 in `tests/property/last-ride-race.property.test.ts`, 200 runs each, with a comment naming the property and the requirement. Runs are built from stretches of held input, so drifts last and boosts fire. One extra test samples the generators and fails if an event type or phase they should reach never shows up, so no property passes for lack of cases. Random play no longer reaches `offroad`, `gameover` or `dnf` (Req 15); Property 17 and the unit tests reach the end by candles on purpose.
- No test touches the DOM, the network or a timer. Runs are plain loops over `stepRace`.
- Narrow command: `npx vitest run tests/unit/last-ride-race tests/property/last-ride-race`, plus `npx tsc --noEmit`.

## Assumptions about other issues

- **#6 (game logic)** is on `main`. The Race uses `createGame(seed, { curveScale })`, `step(state, input, dt)`, `maxSpeedAt`, `curvatureAt`, the constants above and the `GameState` fields `seed`, `distance`, `x`, `speed`, `offroad`, `gameOver`, `lanterns`, `obstacles`, `events`. All through `wrapped.ts`.
- **#7 (view)** reads `RaceState` and `RaceState.events` only, builds `RaceInput` from tilt, the gas and brake zones and the `shake` gesture, and never reads `game.events` (see "Sub-steps").

## Two players (#53, part 1)

### Overview

A second entry point beside the one-player race, in `duel.ts`. The one-player functions keep their signatures and their results; the parts of `stepRacing` the duel also needs are pulled out into small helpers in `race.ts` (`driveKart`, `bumpKart`, `endOf`, `lapsOf`, `handOn`) and the one-player step calls them in the same order with the same arithmetic. A property checks that a two-player race whose seat 1 sits idle gives seat 0 the one-player race (Req 16.12).

### Choices

- **Two entry points, not a flag on `createRace`.** `createRace` keeps its return type, so no caller has to narrow a union. The duel has its own state, `DuelState`, and `seatView` turns it into the one-player shape for each half of the screen.
- **Each seat owns a full wrapped `GameState`.** Both are made from the same seed. The spawn depends only on the seed and on `z`, and the thinning depends only on what was spawned before, so both seats see the same hazards in the same places (16.2). Hits mark a hazard spent in that seat's game only. A ghost drifts only near the kart that sees it, so a ghost's `x` can differ between the two halves; this is drawing only, both seats meet the same ghost.
- **Humans pass through each other** (16.5). A human bump would make one human's race depend on the other's inputs, and it would break 16.12. Rivals still bump both.
- **Rivals treat both humans alike.** They make room for either human (lane cost 12 for each human in the way), bump either human, and band to the leading human still racing (by distance, ties to the lower seat). Banding to the leader keeps the field near whoever is ahead; with seat 1 idle the leader is seat 0, which is what makes 16.12 hold. When one rival touches both humans in one step, seat 0 is checked first; the rival then has bump time, so it bumps one human per step, as in the one-player race.
- **Grid.** Seat 0 starts where the one-player kart starts: 0 m, centre lane. Seat 1 starts at 0 m in the right lane (`x = LANE_WIDTH`). The rivals take the one-player grid slots (6 m ahead and more), so neither human has a rival alongside at the start, and the first `CLEAR_START` metres have no hazard in any lane.
- **The second human's racer.** `createRivals(seed, n)` deals the roster in a seeded grid order and takes the first `n`. The duel takes `n ≤ 6`, and `spareRacer(seed, n)` is racer number `n` in that order, so it is never a rival's. In `seatView`, whichever human is "the other" wears that racer's id and kind, with its own name (`Player 1` or `Player 2`) and `seat` set, so the present renderer draws a real character and a split screen view can tell it is a human. Each half shows its own kart as the player and the other human as that racer, so no character appears twice in one half.
- **Places.** `placeAll` orders every kart: finishers by time, then by distance. A human against a rival keeps the one-player rule (ties to the human); two humans level go to the lower seat (16.11).
- **A stopped seat is frozen** (16.8): its game, time, place at the line and events stop. Its `position` is still worked out from the live order, so the shared table stays complete; a finished seat's place cannot change, a dnf seat may be passed.

### Interfaces

```ts
// types.ts (all additive)
export type Seat = 0 | 1;
export type DuelPhase = 'countdown' | 'racing' | 'over';
export type DuelInputs = readonly [RaceInput, RaceInput];
export interface Rival { /* as before */ readonly seat?: Seat } // set only on the other human in seatView
export interface DuelSeat {
  readonly seat: Seat;
  readonly name: string;           // 'Player 1' | 'Player 2'
  readonly game: GameState;
  readonly phase: RacePhase;       // this seat's phase
  readonly time: number;           // race clock; stops when this seat stops
  readonly vx: number;             // sideways speed in the last step, m/s
  readonly position: number;       // 1..racers among every kart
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
  readonly events: readonly RaceEvent[]; // this seat's events in the last step
}
export interface DuelState {
  readonly seed: number;
  readonly config: RaceConfig;     // rivals clamped to 0..DUEL_RIVALS
  readonly phase: DuelPhase;
  readonly countdown: number;
  readonly count: number;
  readonly time: number;
  readonly rivals: readonly Rival[]; // rivals only, in id order, places among every kart
  readonly racers: number;         // rivals + 2
  readonly laps: number;
  readonly lapLength: number;
  readonly raceDistance: number;
  readonly guest: { readonly id: number; readonly kind: RivalKind }; // the spare roster racer
  readonly seats: readonly [DuelSeat, DuelSeat];
}
export interface DuelStanding extends Standing { readonly seat: Seat | null } // humans: racer 'player'

// duel.ts, exported from index.ts
export function createDuel(seed: number, config?: Partial<RaceConfig>): DuelState;
export function stepDuel(state: DuelState, inputs: DuelInputs, dt: number): DuelState;
export function seatView(state: DuelState, seat: Seat): RaceState;
export function duelStandings(state: DuelState): readonly DuelStanding[];

// constants.ts
export const DUEL_RIVALS = 6;
export const SEAT_NAMES: readonly [string, string] = ['Player 1', 'Player 2'];
export const SEAT_X: readonly [number, number] = [0, LANE_WIDTH];

// roster.ts
export function spareRacer(seed: number, count: number): number; // a roster id no rival uses

// rivals.ts: RivalContext gets `others?: readonly HumanAt[]`, the other humans still racing.
// chooseLane gets an optional last argument `others: readonly HumanAt[] = []`.
export interface HumanAt { readonly distance: number; readonly x: number; readonly speed: number }
```

### Data flow of one `stepDuel(state, inputs, dt)` while racing

1. Each seat still racing drives its own kart with its own input: drift, wrapped game, hits, lanterns, candles, boost timer (`driveKart`, the first half of the one-player step).
2. The rivals move once, with the leading seat still racing as "the player" and the other racing seat in `others`.
3. Each moved rival may bump a racing seat (seat 0 checked first).
4. Each racing seat: the line or the last candle, lap lines and their candles, the game handed on with thinned hazards (`endOf`, `lapsOf`, `handOn`).
5. Places for every kart (`placeAll`), then each racing seat's `overtake` and `overtaken` events against the rivals (in id order) and the other human (with the guest id), then its `lap`, `finish`, `gameover` and `dnf` events, in the one-player order.
6. The duel is `over` when both seats have stopped.

### `seatView(state, seat)`

Builds a `RaceState` from that seat's own fields and the shared ones. `game` is the seat's own object (no copy). `rivals` is the duel's rivals plus one `Rival` for the other human, in id order: `id` and `kind` of the guest racer, `name` of the other seat, `z = game.distance`, `x = game.x`, `vx`, `speed = displaySpeed`, `lane` from `x`, `place = position`, `bump = bump.slow`, `finished`, `finishTime`, `seat`, and neutral pace numbers. `racers = rivals + 2`, `config.rivals = rivals + 1`. `phase` is the seat's phase; `time` is the seat's clock. `countdown` and `count` are shared. `events` are the seat's own.

### Correctness properties (two players)

In `tests/property/last-ride-race-duel.property.test.ts`, 200 runs each.

- **Property 18: Idle second seat.** For any seed, config and inputs for seat 0, with seat 1 idle, `seatView(duel, 0)` without the other human and the racer count equals the one-player race with the same rivals, after every step until seat 0 stops. *Validates 16.1, 16.3, 16.5, 16.6, 16.12.*
- **Property 19: Seat views are one-player states.** For any seed, config and two input runs, both seat views keep Properties 4, 5 (on-road), 6, 8 and 13, with the tie rule of 16.11 between the humans, and share the seat's game object. *Validates 16.3, 16.9, 16.11.*
- **Property 20: Each seat drives itself.** For any seed and inputs with no rivals, seat 0's own state does not depend on seat 1's inputs, and the other way round. With rivals, a seat's candles fall only by its own `hit` events and its charge rises only from its own drift or `lantern`. *Validates 16.2, 16.3, 16.4, 16.5.*
- **Property 21: Both can finish.** For any seed, with the autopilot driving both seats, the duel ends `over`, both seats stop, and `duelStandings` lists every kart once with places 1..racers. *Validates 16.8, 16.10.*
- **Property 22: Determinism and purity.** For any seed, config and inputs, two duels stepped the same way are deeply equal, and `stepDuel` and `seatView` leave their arguments unchanged. *Validates 16.1.*
The one-player race is held to its old behaviour by the present unit and property tests, which stay as they are and must pass unedited, and by Property 18, which ties the duel to it.

## Feel (#61)

### Choices

- **Spin.** `Rival.spin?: number`, seconds left, optional so older states and readers still work. `bumpKart` sets `spin = SPIN_SECONDS` and `bump = SPIN_SECONDS` (so no second bump while it spins). `stepRival` keeps the lane while spinning, aims at `targetSpeed × SPIN_PACE` and slows at `SPIN_DECEL`. The duel uses the same helper, so a rival either human rams spins. No new event type: the view and the sound already know `bump`, and a new member of `RaceEvent` would break the view's exhaustive switch. The spin's start is the `bump` event.
- **Eased bump.** The trim is `1 − (1 − BUMP_PACE) × slow / BUMP_SECONDS`: `BUMP_PACE` just after the bump, 1 when the slow is over.
- **Drift the bends.** `into = clamp(curvature × direction / CURVE_MAX, 0, 1)`, from the road under the kart before the step. `updateDrift` takes it as a new last argument, default 0, so its old callers keep their numbers. On a straight the rate is the old one.
- **Fading part-charge.** In `driveKart`, after the drift: when not drifting and the charge is below 1/3, it falls by `CHARGE_FADE × dt`, not below 0. This is what stops a tapper's short drifts from adding up. The start charge and a lantern are tier 1 already, so they never fade.
- **Lantern kick.** `kick(boost)`: when no burst runs, a tier 1 burst of `LANTERN_KICK_SECONDS`. The charge is untouched.
- **Ease out.** `boostFactor(tier, remaining) = 1 + (BOOST_FACTOR[tier] − 1) × smooth(min(1, remaining / BOOST_EASE_SECONDS))`, with `smooth(t) = t²(3 − 2t)`. Full strength until the last `BOOST_EASE_SECONDS`.
- **The good driver.** `autopilot(state, 'bold')` steers into a bend hard enough to drift when the bend is strong and the lane it wants is free; the road's push keeps it in its lane.

### Properties (in `tests/property/last-ride-race-feel.property.test.ts`, 200 runs each)

- **Property 24: A rammed rival spins, slows and recovers.** For any seed and run, a rival's `spin` is within 0..`SPIN_SECONDS`, rises only in a step with a `bump` event for that rival (to exactly `SPIN_SECONDS`), never rises again before it is 0, and while it spins the rival keeps its lane and is never faster than in the step before. After the spin the rival is never stuck: within a few seconds its speed rises again. *Validates 17.1.*
- **Property 25: Ramming is safe for the player.** For any seed and run, in a step with a `bump` the player's `game.distance` does not fall, the kart stays on the road, and its pace trim is within `BUMP_PACE`..1. *Validates 17.2.*
- **Property 26: No contact, no spin.** For any seed and run with no `bump` event, no rival ever has a spin above 0 or a bump timer, so the spin rules never touch a race without contact. *Validates 17.1.*
- **Property 27: Charge rules.** For any step, a drift's charge gain is between the straight rate and `(1 + BEND_CHARGE)` times it, and while not drifting a charge below 1/3 never rises without a lantern and falls by `CHARGE_FADE × dt` (to no less than 0). *Validates 17.3, 17.4.*
- **Property 11** (changed on purpose): pace is `boostFactor(activeTier, remaining)` times the eased bump trim, and `boost.factor` equals that formula. The rest of Property 11 stays.

Driver numbers (`tests/unit/last-ride-race-feel.test.ts`, 60 seeds, three laps of 550 m): `bold` mean place 3 or better and two or more boosts a lap; the random tapper of the fair tests mean place 3 to 6; an idle kart last; the lane keeper still 3 to 6 (15.6).
