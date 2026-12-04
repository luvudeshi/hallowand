# Last Ride logic: design

Requirements: `requirements.md`. All code lives in `apps/last-ride/src/logic/` and runs in Node.

## Architecture

```
apps/last-ride/src/logic/
├── constants.ts   every tunable number, with units
├── types.ts       GameState, GameInput, GameConfig, Obstacle, GameEvent
├── rng.ts         normaliseSeed, hash01, nextRandom (seeded, pure)
├── road.ts        curvatureAt, laneIndexOf
├── speed.ts       maxSpeedAt, nextSpeed
├── obstacles.ts   OBSTACLE_SPECS, driftGhost, overlaps
├── spawn.ts       spacingAt, spawnObstacle, extendWorld
├── game.ts        createGame, step
└── index.ts       public API for the view
```

Dependencies point one way: `constants` ← `types` ← `rng` ← `road`, `speed`, `obstacles` ← `spawn` ← `game`. Nothing imports a DOM type, `planchette`, or another app (Req 11).

### Data flow of one `step(state, input, dt)`

1. If `state.gameOver`, return `{ ...state, events: [] }` (Req 9.1).
2. Sanitise `steer` and `dt` (Req 1.5).
3. Lower `invulnerable` by `dt`.
4. Move laterally: steering minus curve push, then clamp to the shoulder (Req 3).
5. Decide `offroad` from the new `x`; emit `offroad` on the transition (Req 5).
6. Update speed from the input, apply the off-road ceiling, clamp to `0..maxSpeedAt(distance)` (Req 4, 5.3).
7. Advance `distance` by the mean speed times `dt`.
8. Drift active ghosts, extend the world ahead (Req 6).
9. Walk the obstacles in `z` order: collect lanterns, resolve hazard hits (Req 7). Stop at game over.
10. Remove obstacles behind the hearse, recompute `curvature`, `maxSpeed` and `score`, return the new state with this step's `events`.

Randomness is used only to place obstacles. `GameState.rng` holds the generator's 32-bit state, so the obstacle sequence depends on the seed and nothing else (Req 6.3). The road bends come from `hash01(seed, i)`, a stateless hash, so `curvatureAt(seed, d)` can be called for any `d` without history.

### Why these choices

- **State in, state out.** The view can keep the previous state for interpolation, and tests can compare states with `toEqual`.
- **`events` live in the state**, replaced on every step, so the view needs no callbacks.
- **Hazards are marked `spent`, not removed**, so the view can draw a knocked-over pumpkin until it is culled, and a slow hearse cannot lose a second life to the same hazard (Req 7.5).
- **Swept overlap test.** Speed reaches 45 m/s and `dt` may reach 0.1 s, a 4.5 m move, which is more than a pumpkin's depth.
- **Ghosts only drift while near** (`GHOST_ACTIVE_RANGE`), so what the player meets does not depend on how long a ghost spent bouncing off screen.
- **One obstacle per slot** means at most one lane is ever blocked at a slot, so a clear path always exists. Slot spacing never goes below `MIN_SPACING`, enough for a one-lane change at top speed (`LANE_WIDTH / LATERAL_SPEED × TOP_SPEED_CAP ≈ 19 m`).
- **`config.curveScale`** exists so a test can make the road straight. It is stored in the state, so `step` keeps the `(state, input, dt)` signature the issue asks for.

## Constants (`constants.ts`)

| Name | Value | Meaning |
|---|---|---|
| `LANE_COUNT` | 3 | lanes |
| `LANE_WIDTH` | 3 m | |
| `ROAD_HALF_WIDTH` | 4.5 m | `LANE_COUNT × LANE_WIDTH / 2` |
| `SHOULDER_MARGIN` | 1.5 m | extra room the hearse may use beyond the edge |
| `X_LIMIT` | 6 m | `ROAD_HALF_WIDTH + SHOULDER_MARGIN` |
| `HEARSE_HALF_WIDTH` | 0.9 m | |
| `HEARSE_HALF_LENGTH` | 2 m | |
| `MAX_DT` | 0.1 s | |
| `LATERAL_SPEED` | 7 m/s | at `steer = ±1` |
| `CURVE_MAX` | 0.6 | largest \|curvature\| |
| `CURVE_WAVELENGTH` | 120 m | distance between noise lattice points |
| `CURVE_RAMP` | 100 m | straight start |
| `CURVE_PUSH` | 0.003 | m/s of drift per curvature × (m/s)² |
| `CURVE_MAX_SLOPE` | 0.025 per m | bound on the curvature's rate of change (Req 2.4) |
| `ACCEL` | 12 m/s² | |
| `DRAG` | 3 m/s² | |
| `BRAKE` | 26 m/s² | |
| `TOP_SPEED_BASE` | 22 m/s | |
| `TOP_SPEED_GAIN` | 0.005 (m/s)/m | |
| `TOP_SPEED_CAP` | 45 m/s | reached at 4600 m |
| `OFFROAD_MAX_SPEED` | 8 m/s | |
| `OFFROAD_DECEL` | 30 m/s² | |
| `LIVES` | 3 | |
| `INVULN_SECONDS` | 1.5 s | |
| `HIT_SPEED_FACTOR` | 0.5 | |
| `LANTERN_SCORE` | 50 | |
| `FIRST_SPAWN_Z` | 60 m | |
| `SPAWN_AHEAD` | 160 m | |
| `CULL_BEHIND` | 10 m | |
| `BASE_SPACING` | 48 m | |
| `SPACING_SHRINK` | 0.004 per m | `1/250` |
| `MIN_SPACING` | 24 m | reached at 6000 m |
| `SPACING_JITTER` | 0.25 | |
| `GHOST_LIMIT` | 4 m | |
| `GHOST_MIN_SPEED`, `GHOST_MAX_SPEED` | 1.5, 3 m/s | |
| `GHOST_ACTIVE_RANGE` | 70 m | |

Obstacle sizes and weights (`OBSTACLE_SPECS`):

| Kind | half width | half depth | weight | note |
|---|---|---|---|---|
| `pumpkin` | 0.7 | 0.7 | 0.35 | hazard |
| `headstone` | 0.8 | 0.5 | 0.25 | hazard |
| `ghost` | 0.8 | 0.6 | 0.15 | hazard, drifts |
| `lantern` | 1.0 | 1.0 | 0.25 | pickup, larger so it is forgiving |

## Interfaces (`types.ts`)

```ts
export interface GameInput {
  steer: number;      // -1..1, + = right
  gas: boolean;
  brake: boolean;
}

export interface GameConfig {
  curveScale: number; // 0..1, default 1; 0 = straight road
}

export type ObstacleKind = 'pumpkin' | 'headstone' | 'ghost' | 'lantern';

export interface Obstacle {
  readonly id: number;        // unique, increasing with z
  readonly kind: ObstacleKind;
  readonly z: number;         // metres along the road
  readonly x: number;         // lateral metres from the road centre
  readonly vx: number;        // lateral drift m/s (ghosts only, else 0)
  readonly spent: boolean;    // hazard already hit
}

export type GameEvent =
  | { readonly type: 'hit'; readonly obstacle: ObstacleKind; readonly lives: number }
  | { readonly type: 'lantern'; readonly lanterns: number }
  | { readonly type: 'offroad' }
  | { readonly type: 'gameover'; readonly score: number };

export interface GameState {
  readonly seed: number;            // normalised uint32
  readonly config: GameConfig;
  readonly time: number;            // s
  readonly distance: number;        // m
  readonly x: number;               // m
  readonly speed: number;           // m/s
  readonly maxSpeed: number;        // m/s at the current distance
  readonly curvature: number;       // road curvature at the hearse
  readonly lives: number;
  readonly lanterns: number;
  readonly score: number;
  readonly invulnerable: number;    // s remaining
  readonly offroad: boolean;
  readonly gameOver: boolean;
  readonly obstacles: readonly Obstacle[];
  readonly nextSpawnZ: number;
  readonly nextObstacleId: number;
  readonly rng: number;             // generator state, uint32
  readonly events: readonly GameEvent[];
}
```

Public functions:

```ts
export function createGame(seed: number, config?: Partial<GameConfig>): GameState;
export function step(state: GameState, input: GameInput, dt: number): GameState;

export function normaliseSeed(seed: number): number;                       // rng.ts
export function hash01(seed: number, index: number): number;               // [0, 1)
export function nextRandom(state: number): { value: number; state: number };

export function curvatureAt(seed: number, distance: number, curveScale?: number): number; // road.ts
export function laneIndexOf(x: number): 0 | 1 | 2;

export function maxSpeedAt(distance: number): number;                      // speed.ts
export function spacingAt(z: number): number;                              // spawn.ts
export function emptyWorld(seed: number): World;                           // spawn.ts
export function extendWorld(world: World, horizon: number): World;
export function scoreOf(distance: number, lanterns: number): number;       // game.ts
```

`GameState` and `Obstacle` hold only numbers, booleans, strings and arrays of them, so a state survives `structuredClone` and `JSON.stringify`.

## Correctness properties

Each property is a fast-check test with `numRuns: 200` or more. Generators produce input sequences of 1 to 300 steps, with `steer` in −1..1, random `gas` and `brake`, `dt` in 0..0.1 and a random integer seed, unless the property says otherwise.

- **Property 1: Determinism.** Two games from the same seed and config, given the same inputs, are deeply equal after every step. *Validates 1.4.*
- **Property 2: Purity.** Stepping does not change the state or input passed in (compared with a deep clone taken before the call). *Validates 1.3.*
- **Property 3: Hostile inputs.** For any `steer` and `dt`, including `NaN` and ±`Infinity`, the next state has only finite numbers and still satisfies Properties 4, 7 and 10. *Validates 1.5.*
- **Property 4: Road bounds.** After every step, `|x| ≤ ROAD_HALF_WIDTH + SHOULDER_MARGIN`. *Validates 3.3.*
- **Property 5: Straight road keeps the lane.** With `curveScale = 0` and `steer = 0`, `x` stays exactly 0 for any `gas`, `brake` and `dt`, and `laneIndexOf(x)` stays 1, even when obstacles are hit. *Validates 3.4.*
- **Property 6: Steering direction.** With `curveScale = 0`, a positive `steer` never lowers `x`, and a negative one never raises it. *Validates 3.1.*
- **Property 7: Speed range.** After every step, `0 ≤ speed ≤ maxSpeed`, and `maxSpeed = maxSpeedAt(distance)`. `maxSpeedAt` never decreases as distance grows. *Validates 4.4, 4.5.*
- **Property 8: Braking never speeds up.** When `brake` is pressed, `speed` after the step is no greater than before. *Validates 4.3.*
- **Property 9: Distance.** `distance` never decreases, and each step adds at most `maxSpeed × dt`. *Validates 4.6.*
- **Property 10: Lives.** `lives` never rises, never falls below 0, falls by at most 1 per step, and `gameOver` is true if and only if `lives = 0`. *Validates 7.6, 7.7.*
- **Property 11: Score.** `score` never decreases and always equals `scoreOf(distance, lanterns)`. *Validates 8.1, 8.2.*
- **Property 12: Game over is final.** After `gameOver`, any further step returns a state equal to the previous one apart from empty `events`. *Validates 9.1.*
- **Property 13: Invulnerability.** A step that loses a life starts with `invulnerable ≤ dt` (the timer drops by `dt` before collisions are checked) and ends with `invulnerable = INVULN_SECONDS`. A step that starts with `invulnerable > dt` loses no life, cuts no speed and emits no `hit`. *Validates 7.1, 7.2.*
- **Property 14: Event bookkeeping.** In every step, `hit` events equal lives lost, `lantern` events equal lanterns gained, an `offroad` event appears iff `offroad` went from false to true, a `gameover` event appears iff `gameOver` went from false to true, and events appear in the order `offroad`, `hit`/`lantern`, `gameover`. *Validates 5.2, 10.1, 10.2, 10.3.*
- **Property 15: Off-road ceiling.** When the step ends off the road, `speed ≤ max(OFFROAD_MAX_SPEED, speed before)`. *Validates 5.3, 5.4.*
- **Property 16: Road shape.** `curvatureAt` is deterministic, within ±`CURVE_MAX`, 0 at distance 0, 0 everywhere when `curveScale = 0`, and changes by at most `CURVE_MAX_SLOPE × |Δd|` between any two distances. *Validates 2.2, 2.3, 2.4, 2.5.*
- **Property 17: The world depends only on the seed.** For any run, every obstacle that ever appears has the same id, kind and `z` as the obstacle with that id in a world generated from the seed alone, and non-ghost obstacles have the same `x` too. *Validates 6.3.*
- **Property 18: Spacing.** `spacingAt` never grows with `z` and never falls below `MIN_SPACING`. Consecutive obstacle gaps lie within `spacingAt(z) × (1 ± SPACING_JITTER)`. *Validates 6.4.*
- **Property 19: Obstacle list shape.** After every step, obstacles are sorted by strictly increasing `z` with unique ids, none is more than `CULL_BEHIND` metres behind the hearse, `nextSpawnZ` is beyond `distance + SPAWN_AHEAD`, and every ghost has `|x| ≤ GHOST_LIMIT`. *Validates 6.1, 6.5, 6.6.*
- **Property 20: Seeds.** `normaliseSeed` returns an integer in 0..2³²−1 for any number, and `hash01` and `nextRandom` return values in [0, 1). `createGame` never throws. *Validates 1.2.*
- **Property 21: No skipped obstacles.** On a straight road with `steer = 0`, a lantern placed in the hearse's lane at any `z` between the hearse's start and end position of one step (any `dt` up to `MAX_DT`, any speed) is collected in that step, and a hazard placed there costs one life unless the hearse is invulnerable. *Validates 7.1, 7.3, 7.4.*

Example tests (`tests/unit/last-ride-*.test.ts`) cover the initial state (1.1), each constant-driven rule with concrete numbers (3.1, 3.2, 4.1 to 4.3, 5.1), one hit, one lantern, one game over, and the event order.
