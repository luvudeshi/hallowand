# Last Ride logic: requirements

The pure game model behind Last Ride (`apps/last-ride/src/logic/`). It has no canvas, no DOM and no network. The view (a later issue) turns phone `tilt` and `zone` events into `GameInput`, calls `step` once per frame, and draws the returned state. Sources: `product.md` (Last Ride row), `tech.md` (testing rules), `structure.md` (pure logic is separate from the DOM).

Units are metres and seconds. `x` is lateral position in metres from the road centre, positive to the right. `distance` is metres travelled along the road.

## Glossary

- **Game**: the module `apps/last-ride/src/logic`.
- **State**: a `GameState` value. Every field the view needs to draw a frame is in it.
- **Input**: `{ steer, gas, brake }` for one step.
- **Hazard**: a pumpkin, a fallen headstone or a ghost.
- **Slot**: one position along the road where the Game places exactly one obstacle.
- **Road edge**: `x = ±ROAD_HALF_WIDTH`. **Shoulder**: the strip of `SHOULDER_MARGIN` beyond it.

All numeric constants named below (for example `LATERAL_SPEED`) are defined in `design.md`.

## 1. Creating and stepping a game

**User story:** As the view author, I want a game I can create from a seed and advance with plain data, so that I can replay, test and share runs.

1.1 WHEN `createGame(seed)` is called THE Game SHALL return a state with `lives = 3`, `lanterns = 0`, `score = 0`, `distance = 0`, `speed = 0`, `x = 0` (the centre lane), `gameOver = false` and an empty `events` array.

1.2 WHEN `createGame` is given any number, including `NaN`, `±Infinity`, negative or fractional values, THE Game SHALL return a valid state, and THE Game SHALL map equal normalised seeds to equal worlds.

1.3 THE `step` function SHALL return a new state and SHALL NOT modify the state or input it was given.

1.4 WHEN two games are created with the same seed and config and are stepped with the same sequence of inputs and `dt` values THE Game SHALL produce deeply equal states after every step.

1.5 IF `steer` is outside −1..1 or not a finite number THEN THE Game SHALL clamp it to −1..1, treating `NaN` as 0. IF `dt` is not a finite number or is negative THEN THE Game SHALL treat it as 0. IF `dt` exceeds `MAX_DT` THEN THE Game SHALL use `MAX_DT`. `gas` and `brake` count as pressed only when exactly `true`.

1.6 WHERE the optional config sets `curveScale` THE Game SHALL scale the road's curvature by it, clamped to 0..1, with default 1.

## 2. The road

**User story:** As a player, I want an endless road that bends gently, so that driving stays interesting without being unfair.

2.1 THE road SHALL be `LANE_COUNT = 3` lanes of `LANE_WIDTH` metres each, centred on `x = 0`, so lane centres are at −3, 0 and 3 metres.

2.2 THE curvature at a given distance SHALL be a pure function of the seed, the distance and `curveScale`, in the range −`CURVE_MAX`..`CURVE_MAX`, positive meaning the road bends to the right.

2.3 THE curvature SHALL be 0 at distance 0 and SHALL ramp in over the first `CURVE_RAMP` metres, so a run always begins on a straight.

2.4 THE curvature SHALL change smoothly: it SHALL NOT change by more than `CURVE_MAX_SLOPE` per metre of distance.

2.5 WHERE `curveScale` is 0 THE road SHALL be straight, with curvature 0 at every distance.

## 3. Steering

**User story:** As a player, I want to steer by tilting the phone, so that the hearse follows my hands and the road's bends make me work a little.

3.1 WHEN `steer` is positive THE hearse SHALL move to the right at `steer × LATERAL_SPEED` metres per second, and WHEN it is negative to the left at the same rate.

3.2 WHILE the road bends THE Game SHALL push the hearse towards the outside of the bend by `curvature × speed² × CURVE_PUSH` metres per second (a right bend pushes left).

3.3 THE hearse's lateral position SHALL always stay within `±(ROAD_HALF_WIDTH + SHOULDER_MARGIN)`.

3.4 WHILE the road is straight and `steer` is 0 THE hearse's lateral position SHALL NOT change, whatever the other inputs and whatever is hit, so it stays in its lane.

## 4. Speed and distance

**User story:** As a player, I want gas, coasting and braking to feel different, and the game to get faster the longer I last.

4.1 WHEN `gas` is pressed and `brake` is not THE speed SHALL rise by `ACCEL` metres per second each second.

4.2 WHEN neither `gas` nor `brake` is pressed THE speed SHALL fall by `DRAG` metres per second each second (coasting).

4.3 WHEN `brake` is pressed THE speed SHALL fall by `BRAKE` metres per second each second, even if `gas` is also pressed.

4.4 THE speed SHALL always be within 0..`maxSpeed`, and `maxSpeed` SHALL be stored in the state.

4.5 THE top speed at distance `d` SHALL be `min(TOP_SPEED_CAP, TOP_SPEED_BASE + TOP_SPEED_GAIN × d)`, which never falls as `d` grows.

4.6 THE distance SHALL advance by the mean of the speed before and after the step, times `dt`, so it never decreases and never grows faster than `maxSpeed × dt`.

## 5. Leaving the road

**User story:** As a player, I want drifting off the road to hurt my pace, not end my run.

5.1 THE hearse SHALL count as off the road when `|x| + HEARSE_HALF_WIDTH > ROAD_HALF_WIDTH`, and the state SHALL expose this as `offroad`.

5.2 WHEN the hearse goes from on the road to off it THE Game SHALL emit one `offroad` event. It SHALL NOT emit another until the hearse has been back on the road.

5.3 WHILE off the road THE speed SHALL fall by `OFFROAD_DECEL` metres per second each second until it reaches `OFFROAD_MAX_SPEED`, and SHALL NOT rise above the larger of `OFFROAD_MAX_SPEED` and the speed it had before the step.

5.4 Being off the road SHALL NOT, on its own, cost a life or end the game.

## 6. Obstacles and lanterns

**User story:** As a player, I want pumpkins, headstones and ghosts to dodge and lanterns to collect, getting busier as I go.

6.1 THE Game SHALL keep the world populated up to `SPAWN_AHEAD` metres in front of the hearse, starting from `FIRST_SPAWN_Z`, so the road is never empty and nothing appears closer than `FIRST_SPAWN_Z` at the start.

6.2 EACH slot SHALL hold exactly one obstacle of kind `pumpkin`, `headstone`, `ghost` or `lantern`, chosen from the seeded random sequence by fixed weights. Pumpkins, headstones and lanterns sit on a lane centre. Ghosts start anywhere within `±GHOST_LIMIT`.

6.3 THE kinds and positions (`z`) of obstacles SHALL depend only on the seed and the slot's index, never on the inputs, the `dt` values or the hearse's movement.

6.4 THE expected gap between slots at road position `z` SHALL be `spacingAt(z) = max(MIN_SPACING, BASE_SPACING − z × SPACING_SHRINK)`, which never grows with `z`. The actual gap SHALL be `spacingAt(z)` times a seeded factor within `1 ± SPACING_JITTER`.

6.5 WHILE a ghost is ahead of the hearse by no more than `GHOST_ACTIVE_RANGE` metres THE ghost SHALL drift sideways at its own speed (`GHOST_MIN_SPEED`..`GHOST_MAX_SPEED`) and SHALL bounce back at `±GHOST_LIMIT`, so it never leaves the road.

6.6 THE obstacle list SHALL be ordered by `z` with unique ids, and THE Game SHALL remove obstacles that are more than `CULL_BEHIND` metres behind the hearse.

## 7. Collisions and lives

**User story:** As a player, I want three chances, a moment to recover after a crash and a reward for lanterns.

7.1 WHEN the hearse overlaps a hazard that has not been hit, AND the hearse is not invulnerable, AND the game is not over, THE Game SHALL subtract one life, set `invulnerable` to `INVULN_SECONDS`, multiply the speed by `HIT_SPEED_FACTOR`, mark the hazard as `spent` and emit a `hit` event.

7.2 WHILE `invulnerable` is above 0 THE hearse SHALL pass through hazards without losing a life, without a speed cut and without a `hit` event.

7.3 WHEN the hearse overlaps a lantern THE Game SHALL add one to `lanterns`, remove the lantern and emit a `lantern` event, whether or not the hearse is invulnerable.

7.4 THE overlap test SHALL cover the whole distance moved in the step, so that a large `dt` cannot skip over an obstacle, and SHALL use the lateral position at the end of the step.

7.5 A hazard SHALL cost at most one life, however many steps it overlaps the hearse.

7.6 THE number of lives SHALL never rise and SHALL never fall below 0.

7.7 WHEN lives reach 0 THE Game SHALL set `gameOver` to true and emit a `gameover` event in that same step. `gameOver` SHALL be true if and only if `lives` is 0.

## 8. Score

**User story:** As a player, I want a score that rewards both distance and lanterns, and never goes down.

8.1 THE score SHALL equal `floor(distance) + LANTERN_SCORE × lanterns`, with `LANTERN_SCORE = 50`.

8.2 THE score SHALL never decrease from one step to the next.

## 9. Game over

9.1 WHILE `gameOver` is true THE `step` function SHALL return a state equal to its argument except that `events` is empty, whatever the input and `dt`.

## 10. Events

**User story:** As the view author, I want to know exactly what happened this step, so that I can play sounds and vibrate the phone.

10.1 THE `events` array of a state SHALL list only what happened in the step that produced it, and SHALL be empty in a freshly created game.

10.2 THE event types SHALL be `hit`, `lantern`, `offroad` and `gameover`. In one step they SHALL appear in this order: `offroad`, then `hit` and `lantern` in order of obstacle position, then `gameover`.

10.3 THE number of `hit` events in a step SHALL equal the lives lost in it, the number of `lantern` events SHALL equal the lanterns gained, and a `gameover` event SHALL appear in exactly the step in which `gameOver` becomes true.

## 11. Module boundaries

11.1 THE Game SHALL run in Node with no DOM, no timers, no `Math.random`, no `Date`, and no console output.

11.2 THE Game SHALL import nothing from `planchette`, `kit/`, `site/` or `apps/clicker/`.

11.3 THE Game SHALL export its public API from `apps/last-ride/src/logic/index.ts`.
