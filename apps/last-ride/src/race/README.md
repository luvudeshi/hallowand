# Last Ride race layer

The kart race on top of the game logic in `../logic`: seven rivals, your place, three laps, a countdown, drifting and the soul boost. Pure TypeScript: no canvas, no DOM, no timers, no `Math.random`. It wraps `createGame` and `step` and never edits them. For a fair first race it owns four fields of the game state: the candles (`lives`), the safe time after a hit (`invulnerable`), `gameOver` and the thinned `obstacles`.

```ts
import { createRace, stepRace } from './race';

let race = createRace(seed);                    // same seed, same race
race = stepRace(race, { steer, gas, brake, shake }, dt); // dt in seconds, clamped to 0.1
for (const e of race.events) { /* sounds, sparks, haptics */ }
```

`stepRace` returns a new state and never changes the one you pass in.

## What to draw from `RaceState`

| Field | Meaning |
|---|---|
| `game` | The wrapped `GameState`: road, obstacles, lives, lanterns, score. The player is at `game.distance`, `game.x`. |
| `phase` | `'countdown'`, `'racing'`, `'finished'` or `'dnf'` (the last candle went out first). |
| `count` | The countdown number to show: 3, 2, 1, then 0 once racing. `countdown` is the seconds left. |
| `rivals` | Seven `Rival`s in id order. Draw each at `rival.z - game.distance` metres ahead, `rival.x` metres from the road centre. `kind` picks the character, `name` is its label, `place` its place, `vx` its sideways speed (for a lean). |
| `position`, `racers` | Your place, 1..8. |
| `lap`, `laps`, `lapLength`, `progress` | Lap 1..3, and 0..1 of the whole race. A lap gate sits at every multiple of `lapLength` metres. |
| `drift` | `active`, `direction` (-1 left, 1 right), `time`. Sparks while `active`. |
| `boost` | `charge` 0..1 and its `tier` 0..3 for the meter; `active`, `activeTier`, `remaining` for the burst. |
| `displaySpeed` | The speed to show, in m/s. In a burst it is higher than `game.speed`. |
| `time` | The race clock in seconds. `finishTime` and `finishPlace` are set at the line and never change. |
| `events` | What happened in this step. Read these, not `game.events`: a boosted step runs the game twice and only this list has everything. |

`standings(state)` gives the results table in place order.

## Input

`RaceInput` is the game's `{ steer, gas, brake }` plus two optional flags:

- `shake: true` for a step in which the phone was shaken: spends the charge at once.
- `drift: true` while a drift button is held: a steer of 0.45 counts as a drift instead of 0.6. Leave it out if there is no such button.

## Rules in short

- **Drift:** gas held, no brake, 12 m/s or more, on the road, steer of 0.6 or more. Holding it fills the charge in 2.4 s: tier 1 at 0.8 s, tier 2 at 1.6 s, tier 3 at 2.4 s. A lantern adds 0.34, which is tier 1 by itself, and every race starts with that much.
- **Soul boost:** letting go of the drift, or a shake, spends a charge of tier 1 or more: 30, 40 or 50 percent more pace for 1.5, 2.2 or 3 s. Below tier 1 the charge is kept for next time. A hit empties it.
- **Fair play** (`fair.ts`): no hazard in the first 150 m, 60 m or more between two hazards and 180 m or more between two in one lane (a ghost counts for every lane). A hit takes one candle and half the speed, then the kart is safe for 3 s. A candle relights after 100 clean metres and at each lap line, up to three. The kerb trims the steer so steering alone never takes the kart off the road.
- **Rivals** drive at 93 to 100 percent of your top speed. Far ahead they ease off, far behind they push (the rubber band), and within 20 m they race at their own pace. They move out of your lane when they close in, and never leave the road.
- **Bumps** shove you and the rival apart and cost a moment of pace. They never cost a life.
- **The end:** crossing the line after `laps × lapLength` metres, or `dnf` if the last candle goes out first. After that the state is frozen.

## Events

`countdown`, `go`, `drift-start`, `drift-end`, `charge` (a tier was reached), `boost` (with tier and `source`), `boost-end`, `bump`, `overtake`, `overtaken`, `lap`, `candle` (one relit, with the new count and `source`), `finish`, `dnf`, and the game's `hit`, `lantern`, `offroad`, `gameover`.

## Options

`createRace(seed, { laps, lapLength, rivals, countdown, curveScale, autoDrift, rivalPace })`. Defaults: 3 laps of 800 m (about 90 s), 7 rivals, a 3 s countdown. `rivalPace` scales the whole field (1.1 is harder, 0.9 easier). `lapLength: 400` halves the distance.

## Scripted driver

`autopilot(state, 'steady' | 'bold')` returns an input from a state alone. The tests use it to drive whole races; the view can use it for a demo lap behind the title screen.

## Two players

Two humans and up to six rivals on one road, for a split screen (#53). The one-player functions above do not change.

```ts
import { createDuel, stepDuel, seatView, duelStandings } from './race';

let duel = createDuel(seed);                          // same options as createRace; rivals at most 6
duel = stepDuel(duel, [inputSeat0, inputSeat1], dt);  // one RaceInput per human, in seat order
const left = seatView(duel, 0);                       // a one-player RaceState: draw it as today
const right = seatView(duel, 1);
for (const e of left.events) { /* seat 0's sounds and flashes */ }
if (duel.phase === 'over') show(duelStandings(duel)); // one table, humans marked by `seat`
```

- Each seat has its own candles, boost, drift, lap, place, finish and events (`duel.seats[n]`).
- Both seats meet the same hazards. Hits are each seat's own.
- The humans start side by side at 0 m (seat 0 centre, seat 1 right lane) and drive through each other. Rivals make room for, bump and band to both alike.
- In `seatView(duel, n)` the other human is one more `Rival`: the spare roster racer's `id` and `kind` (`duel.guest`), its own `name` (`Player 1` or `Player 2`) and `seat` set. Check `rival.seat !== undefined` to draw it as a human.
- A seat that finishes or loses its last candle stops; the other races on. `duel.phase` is `'over'` when both have stopped.

Every tunable number is in `constants.ts`. Spec: `.kiro/specs/last-ride-race/`. Tests: `tests/unit/last-ride-race*.test.ts`, `tests/property/last-ride-race*.property.test.ts`.
