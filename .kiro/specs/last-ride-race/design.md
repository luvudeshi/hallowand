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
3. **Drift and spending**, from the game state before the step: start, hold or end the drift; add drift charge; spend on release or shake (Req 10, 11).
4. **Pace.** `pace = BOOST_FACTOR[active tier] × (bump slow ? BUMP_PACE : 1)`.
5. **Wrapped game.** Call `step` with the steer (plus any bump push) and `dt × pace`, in `ceil(dt × pace / MAX_DT)` equal sub-steps. Stop early if the game ends or the line is crossed. Collect every sub-step's events (Req 3).
6. **After the game step.** Each `lantern` event adds charge. A `hit` empties the charge and ends drift and boost (Req 10.4, 10.7). Run down the boost and bump timers by the real `dt`.
7. **Rivals.** Move each rival by the real `dt`: lane choice, lateral move, speed, `z`, finish time (Req 5, 6).
8. **Bumps.** For each rival overlapping the player: nudge it, start its slow timer, start the player's push and slow timers (Req 12).
9. **Standings.** Finish or dnf for the player; places and position; `overtake` / `overtaken` by comparing who was ahead before and after; `lap` (Req 7, 8, 9).

Event order in one step: `countdown` / `go`; `drift-end`, `boost`, `drift-start`, `charge` (from drift time); the game's events, each `lantern` followed by any `charge` it caused and each `hit` by the `drift-end` and `boost-end` it caused; `boost-end` (time ran out); `bump`; `overtake` / `overtaken`; `lap`; `finish` or `dnf`.

### Why these choices

- **Boost by scaled `dt`.** `GameInput` has no boost field and issue #16 may not edit the game. Stepping the game with `dt × 1.15` moves the kart 15 percent further in the same real time, which is what a boost should look like. The trade-off: everything inside the game runs faster for the length of the boost, not only the kart. Steering is 15 to 38 percent quicker, acceleration is quicker, ghosts drift faster, the invulnerability timer runs down faster, and `game.time` runs ahead of the race clock (use `RaceState.time` for the HUD). The kart's `game.speed` does not show the boost either, so the state exposes `displaySpeed = game.speed × pace`. For bursts of 0.8 to 1.8 seconds this reads as "everything rushes past", which suits a boost. The same trick, with a factor below 1, gives the moment of lost pace after a bump.
- **Sub-steps.** The game clamps `dt` to `MAX_DT = 0.1`. A boosted `dt` can reach 0.138, so it is split in two. `game.events` then holds only the last sub-step's events; the view must read `RaceState.events`, which has them all.
- **The player's bump is a steering bias**, not a write to `game.x`, so `game` stays a pure product of `step` (Req 3.1) and every property of the wrapped game still holds for it.
- **Drift is plain hard steering**, not a mode that changes how the kart handles. The wrapped game gets the true steer, so dodging is never made worse by an accidental drift. Because steering at the threshold moves the kart 4.2 m/s sideways, a long drift only fits where the road's bend pushes back, which is where a drift belongs. On a straight, one lane change at the threshold gives 0.7 s of drift, a little under tier 1, and a sweep across the whole road reaches tier 2.
- **Charge is kept below tier 1.** A drift that ends early keeps its charge, so two lane changes or a lantern can finish the job. Only a hit loses charge.
- **No drift charge during a burst.** While a boost is running, drifting adds nothing (lanterns still do). Without this rule, weaving non-stop would chain bursts with no gap. With it, the best a non-stop weaver can average is about 8 percent at tier 1 and 16 percent at tier 3.
- **Laps are stretches of the endless road.** The road does not loop; a lap is `lapLength` metres of it. The view may draw a gate at each multiple of `lapLength`.
- **Rivals pass through obstacles.** They steer round hazards for looks (Req 6.2) but nothing happens if one is touched. The pumpkins are on their side.
- **Rubber band with a dead zone.** Within 20 m of the player the rivals drive their own pace, so a pass is earned. Far ahead they ease off, far behind they push, so the pack stays in view.
- **Rival pace against the player.** The player's top speed is the game's `maxSpeed` (pace 1.0). Rival base paces run from 0.93 to 1.0, with a wave of 2 percent on top. Measured with the scripted driver over seeds 1 to 20 at 60 steps a second: the `steady` driver (dodges, does not drift on purpose) finished second or third in 19 races and won one, about 30 m behind the winner; the `bold` driver (drifts through lane changes, takes lanterns, shakes at tier 1) won all 20, by 12 to 38 m. So boosting decides the win, and a hit or a trip onto the shoulder costs places. `config.rivalPace` moves the whole field if the owner wants it harder or easier.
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
| `LANTERN_CHARGE` | 0.15 | |
| `BOOST_FACTOR` | 1, 1.15, 1.25, 1.38 | pace by tier 0..3 |
| `BOOST_SECONDS` | 0, 0.8, 1.2, 1.8 s | length by tier 0..3 |
| `RIVAL_HALF_WIDTH` | 0.7 m | |
| `RIVAL_HALF_LENGTH` | 1.2 m | |
| `RIVAL_X_LIMIT` | 3.8 m | `ROAD_HALF_WIDTH − RIVAL_HALF_WIDTH` |
| `RIVAL_ACCEL` | 11 m/s² | |
| `RIVAL_DECEL` | 8 m/s² | |
| `RIVAL_LATERAL` | 4 m/s | |
| `RIVAL_STEER_GAIN` | 3 /s | lateral speed per metre off the line |
| `PACE_MIN`, `PACE_MAX` | 0.93, 1 | share of the game's top speed |
| `PACE_WAVE` | 0.02 | |
| `PACE_WAVE_MIN`, `PACE_WAVE_MAX` | 160, 320 m | wavelength |
| `BAND_NEAR`, `BAND_FAR` | 20, 160 m | |
| `BAND_SLOW`, `BAND_FAST` | 0.14, 0.12 | |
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

From the wrapped game, read through `wrapped.ts`: `MAX_DT`, `LANE_WIDTH`, `ROAD_HALF_WIDTH`, `HEARSE_HALF_WIDTH`, `HEARSE_HALF_LENGTH`, `maxSpeedAt`, `curvatureAt`, and for the scripted driver `LATERAL_SPEED`, `CURVE_PUSH`, `GHOST_LIMIT`.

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
- **Property 7: The wrapped game only moves forward.** For any step, `game.lives` does not rise, `game.score` does not fall and `game.distance` does not fall. *Validates 3.4, 12.3.*
- **Property 8: Laps.** For any reachable state, `1 ≤ lap ≤ laps`, `lap` is no lower than in the state before, and `lap = min(laps, floor(game.distance / lapLength) + 1)`. *Validates 8.1, 8.2.*
- **Property 9: The end is final.** For any ended state, any further step returns a state equal to it apart from empty `events`. So `finishPlace` and `finishTime` never change. A finished state has `finishPlace = position` and a `finishTime` no greater than `time`; a dnf state has both `null`. *Validates 8.4, 8.5, 9.1.*
- **Property 10: The countdown holds everything.** For any step that starts in `countdown`, the game and the rivals are unchanged, and `count = ceil(countdown)`. *Validates 2.1, 2.2, 2.4.*
- **Property 11: Pace.** For any step, `pace` is `BOOST_FACTOR[tier]` of a tier, times 1 or `BUMP_PACE`; `displaySpeed = game.speed × pace`; `boost.remaining` is within 0..`BOOST_SECONDS[3]`; and `game.time` rises by no more than `dt × pace`. *Validates 3.2, 3.5, 11.4.*
- **Property 12: Event bookkeeping.** For any step, the number of `lap` events equals the rise of `lap`; a `finish` event appears iff `finished` became true; a `dnf` event appears iff `dnf` became true; the position after equals the position before minus `overtake` events plus `overtaken` events; and the number of `lantern` events equals the rise of `game.lanterns`. *Validates 3.3, 7.4, 8.3, 13.1, 13.3.*
- **Property 13: Places.** For any reachable state, the rivals' `place` values together with `position` are the numbers 1..`racers`, each once, and `standings(state)` lists the same order. *Validates 7.3.*
- **Property 14: Rubber band.** For any gap, `rubberBand(gap)` is within `1 − BAND_SLOW`..`1 + BAND_FAST`, is exactly 1 within `BAND_NEAR`, never rises as the gap grows, and `targetSpeed` is never negative. *Validates 5.2, 5.3.*

Example tests (`tests/unit/last-ride-race*.test.ts`) cover: the created state and the grid (1.1, 4.2); config clamping (1.2); the countdown events one by one (2.3 to 2.5); a drift that charges through the three tiers and boosts on release (10, 11.1); a shake (11.2); a lantern's charge (10.4); a hit losing the charge (10.7); the sub-stepped boost (3.2); a bump (12); laps and the finish with a short race (8); a dnf (9.1); a rival finishing (5.4); a rival avoiding the player and a hazard (6.2, 6.3); and whole races driven by a scripted driver, to check that a drive with boosts can win, that a drive without them still finishes near the front, and that standing still comes last (5, user story).

## Error handling

Nothing throws. Bad values are repaired at the edge:

- `dt` that is `NaN`, infinite, 0 or negative: the step changes nothing but clears `events`. `dt` above `MAX_DT`: clamped.
- `steer` that is `NaN`: 0. Outside −1..1: clamped. Flags count only when exactly `true`.
- Config numbers that are `NaN` or infinite: the default. Out of range: clamped. `laps` and `rivals` are rounded down to whole numbers.
- A seed of any kind: normalised by the wrapped game; the Race uses `game.seed`.

## Testing strategy

- Unit tests with concrete numbers for each rule, in `tests/unit/last-ride-race.test.ts` (create, countdown, laps, finish, dnf, bumps), `last-ride-race-boost.test.ts` (drift, charge, boost) and `last-ride-race-rivals.test.ts` (roster, rubber band, lanes, whole-race drives).
- Property tests for Properties 1 to 14 in `tests/property/last-ride-race.property.test.ts`, 200 runs each, with a comment naming the property and the requirement. Runs are built from stretches of held input, so drifts last and boosts fire. One extra test samples the generators and fails if any event type or phase never shows up, so no property passes for lack of cases.
- No test touches the DOM, the network or a timer. Runs are plain loops over `stepRace`.
- Narrow command: `npx vitest run tests/unit/last-ride-race tests/property/last-ride-race`, plus `npx tsc --noEmit`.

## Assumptions about other issues

- **#6 (game logic)** is on `main`. The Race uses `createGame(seed, { curveScale })`, `step(state, input, dt)`, `maxSpeedAt`, `curvatureAt`, the constants above and the `GameState` fields `seed`, `distance`, `x`, `speed`, `offroad`, `gameOver`, `lanterns`, `obstacles`, `events`. All through `wrapped.ts`.
- **#7 (view)** reads `RaceState` and `RaceState.events` only, builds `RaceInput` from tilt, the gas and brake zones and the `shake` gesture, and never reads `game.events` (see "Sub-steps").
