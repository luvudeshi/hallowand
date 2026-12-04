# Last Ride race: requirements

The kart race layer of Last Ride (`apps/last-ride/src/race/`). It wraps the game logic of `last-ride-logic` (`apps/last-ride/src/logic/`) and adds seven rivals, race position, three laps, a countdown, drifting and a soul boost. It has no canvas, no DOM and no network, and it never edits a file of the wrapped game. The view (issue #7) builds a `RaceInput` from the phone, calls `stepRace` once per frame and draws the returned `RaceState`. Sources: `product.md` (Last Ride row), `tech.md` (testing rules), `structure.md` (pure logic is separate from the DOM), issue #16.

Units are metres and seconds, the same as the wrapped game. `x` is lateral position in metres from the road centre, positive to the right. `z` is metres along the road. The player's place along the road is `game.distance` and its lateral position is `game.x`.

## Glossary

- **Race**: the module `apps/last-ride/src/race`.
- **Game**: the wrapped module `apps/last-ride/src/logic` (`createGame`, `step`, `GameState`).
- **State**: a `RaceState` value. It holds the Game's state as `game`, plus everything the view needs to draw the race.
- **Input**: a `RaceInput`: the Game's `{ steer, gas, brake }` plus optional `drift` and `shake` flags.
- **Rival**: one of the seven other racers. **Racers**: the rivals plus the player.
- **Pace**: the factor by which the Race scales `dt` before it steps the Game. 1 is normal, above 1 is a boost, below 1 is the moment after a bump.
- **Charge**: the soul boost meter, 0..1. **Tier**: 0 below one third, 1 from one third, 2 from two thirds, 3 at 1.
- **Ended**: the race phase is `finished` or `dnf` (did not finish).

All numeric constants named below (for example `CHARGE_SECONDS`) are defined in `design.md`.

## 1. Creating and stepping a race

**User story:** As the view author, I want a race I can create from a seed and advance with plain data, so that I can replay, test and draw it.

1.1 WHEN `createRace(seed, config?)` is called THE Race SHALL return a state whose `game` equals `createGame(seed, { curveScale })`, with `phase = 'countdown'`, `time = 0`, `lap = 1`, `charge = 0`, no drift, no boost, `finished = false`, `dnf = false`, and the player in last place behind the starting grid.

1.2 WHEN `createRace` is given any seed, and any config values including `NaN`, `±Infinity` and negative numbers, THE Race SHALL return a valid state. Config defaults SHALL be `laps = 3`, `lapLength = DEFAULT_LAP_LENGTH`, `rivals = 7`, `countdown = 3`, `curveScale = 1`, `autoDrift = true`, `rivalPace = 1`, and out-of-range values SHALL be clamped to the ranges in `design.md`.

1.3 THE `stepRace` function SHALL return a new state and SHALL NOT modify the state or input it was given.

1.4 WHEN two races are created with the same seed and config and are stepped with the same sequence of inputs and `dt` values THE Race SHALL produce deeply equal states after every step.

1.5 IF `dt` is not a finite number or is not above 0 THEN THE Race SHALL change nothing except that `events` is empty. IF `dt` exceeds `MAX_DT` THEN THE Race SHALL use `MAX_DT`. IF `steer` is outside −1..1 or not a finite number THEN THE Race SHALL clamp it, treating `NaN` as 0. `gas`, `brake`, `drift` and `shake` count as set only when exactly `true`.

1.6 THE state SHALL hold only numbers, booleans, strings, `null` and arrays and plain objects of them, so it survives `structuredClone` and `JSON.stringify`.

## 2. Countdown

**User story:** As a player, I want a three, two, one, go before the race, so that I can get ready.

2.1 WHILE `phase` is `countdown` THE Race SHALL NOT step the Game and SHALL NOT move any rival.

2.2 WHILE `phase` is `countdown` THE `countdown` field SHALL fall by `dt` each step, and `count` SHALL be the whole number to show: `ceil(countdown)`.

2.3 THE state returned by `createRace` SHALL carry one `countdown` event with the first number, and WHEN `count` falls to a lower number above 0 THE Race SHALL emit a `countdown` event with that number.

2.4 WHEN `countdown` reaches 0 THE Race SHALL set `phase` to `racing`, set `countdown` and `count` to 0 and emit one `go` event. The race clock `time` SHALL start from 0 at that moment.

2.5 WHERE the config sets `countdown` to 0 THE state returned by `createRace` SHALL already be `racing` and SHALL carry one `go` event.

## 3. Wrapping the game

**User story:** As the author of the wrapped game, I want the race built on top of my code without changing it, so that both can be tested on their own.

3.1 THE `game` field SHALL be the result of `createGame` or of `step` applied to the previous `game`, except for the four fields the Race owns for fair play (section 15): `lives`, `invulnerable`, `gameOver` and `obstacles`. THE Race SHALL NOT write any other field of it.

3.2 WHILE `phase` is `racing` THE Race SHALL step the Game with `dt × pace`. IF `dt × pace` is larger than the Game's `MAX_DT` THEN THE Race SHALL split it into equal sub-steps no larger than `MAX_DT`, so no time is lost to the Game's clamp.

3.3 THE Game's `lantern`, `offroad` and `hit` events from every sub-step SHALL be passed through, in order, in the Race's `events`. A `hit` SHALL carry the Race's candle count. THE `gameover` event SHALL come from the Race (9.1).

3.4 Across any `stepRace` call the Game's `lives` SHALL stay within 0..3 and SHALL change only by one down for each `hit` event and one up for each `candle` event. Its `score` SHALL NOT decrease and its `distance` SHALL NOT decrease.

3.5 THE state SHALL expose `pace` and `displaySpeed = game.speed × pace`, so the HUD can show the faster speed of a boost.

3.6 THE Race SHALL read the Game only through one adapter file, so a change to the Game's `step` signature is absorbed in one place.

## 4. Rivals: roster and grid

**User story:** As a player, I want seven spooky rivals to race, so that it feels like a kart race and not a lonely drive.

4.1 THE Race SHALL create `config.rivals` rivals (7 by default), each with a stable `id`, a `kind` from `witch`, `skeleton`, `pumpkin`, `vampire`, `mummy`, `scarecrow`, `reaper`, and a short invented `name`. No kind SHALL appear twice. `id`, `kind` and `name` SHALL NOT change during a race.

4.2 AT the start THE rivals SHALL stand on a grid ahead of the player, `GRID_GAP` metres apart from `GRID_FIRST` metres, each on a lane centre, in an order chosen from the seed. All SHALL have speed 0.

4.3 EACH rival SHALL get a pace profile from the seed: a base pace between `PACE_MIN` and `PACE_MAX` of the Game's top speed, and a slow wave of `±PACE_WAVE` along the road, so the pack changes order during a race.

## 5. Rivals: speed and rubber-banding

**User story:** As a player, I want the race to stay close, so that I always have someone to chase or to hold off, and I want a clean, fast drive to be able to win.

5.1 WHILE `phase` is `racing` EACH rival's speed SHALL move towards its target speed at no more than `RIVAL_ACCEL` upwards and `RIVAL_DECEL` downwards, and its `z` SHALL advance by the mean of the speed before and after, times `dt`. A rival's `z` SHALL never decrease and its speed SHALL never be negative.

5.2 THE target speed SHALL be the Game's top speed at the rival's `z`, times its pace profile, times `config.rivalPace`, times the rubber band.

5.3 WHILE a rival is more than `BAND_NEAR` metres ahead of the player THE rubber band SHALL slow it, by up to `BAND_SLOW` at `BAND_FAR` metres or more. WHILE it is more than `BAND_NEAR` metres behind THE rubber band SHALL speed it up, by up to `BAND_FAST` at `BAND_FAR` metres or more. Within `BAND_NEAR` metres the rubber band SHALL be exactly 1, so close racing is fair.

5.4 WHEN a rival's `z` reaches the race distance THE Race SHALL record its finish time, interpolated inside the step, and mark it `finished`.

## 6. Rivals: lanes

**User story:** As a player, I want rivals that keep to the road, move about a little and do not ram me from behind, so that they feel like racers and not like obstacles.

6.1 EACH rival SHALL steer towards a lane. The lane it would like SHALL come from the seed, its id and its `z`, changing every `LANE_HOLD` metres.

6.2 WHEN a hazard of the Game lies within `AVOID_AHEAD` metres ahead of a rival in a lane THE rival SHALL prefer another lane.

6.3 WHEN a rival is behind the player by less than `CLOSING_RANGE` metres and is faster than the player, OR is alongside the player within `ALONGSIDE` metres, THE rival SHALL prefer a lane the player is not in.

6.4 WHEN a slower rival is less than `RIVAL_GAP` metres ahead in a lane THE rival SHALL prefer another lane.

6.5 A rival's lateral speed SHALL be at most `RIVAL_LATERAL`, and on a bend its line SHALL lean to the outside by `CURVE_LEAN` times the curvature.

6.6 A rival SHALL never leave the road: `|x| + RIVAL_HALF_WIDTH ≤ ROAD_HALF_WIDTH` at all times, including after a bump.

## 7. Position

**User story:** As a player, I want to see my place in the race at every moment.

7.1 THE state SHALL expose `racers` (rivals plus one) and `position`, a whole number in 1..`racers`.

7.2 `position` SHALL equal 1 plus the number of rivals ahead. A rival is ahead when it has finished and the player has not, or both have finished and its finish time is lower, or neither has finished and its `z` is greater than `game.distance`. Ties go to the player.

7.3 EACH rival SHALL carry its own `place`, and the rivals' places together with `position` SHALL be the numbers 1..`racers`, each once.

7.4 WHEN the player passes a rival THE Race SHALL emit an `overtake` event with the rival's id and the new position, and WHEN a rival passes the player THE Race SHALL emit an `overtaken` event with the rival's id and the new position.

## 8. Laps and the finish

**User story:** As a player, I want three laps and a finish line, so that the race has a middle and an end.

8.1 THE race distance SHALL be `laps × lapLength` metres of the Game's endless road. THE state SHALL expose `lap`, `laps`, `lapLength`, `raceDistance` and `progress` (0..1).

8.2 `lap` SHALL equal `min(laps, floor(game.distance / lapLength) + 1)`. It SHALL never decrease and never pass `laps`.

8.3 WHEN `lap` rises THE Race SHALL emit a `lap` event with the new lap and the race clock.

8.4 WHEN `game.distance` reaches the race distance THE Race SHALL set `phase` to `finished` and `finished` to true, record `finishTime` (interpolated inside the step) and `finishPlace` (the position at that moment), and emit one `finish` event.

8.5 WHILE the race has ended THE `stepRace` function SHALL return a state equal to its argument except that `events` is empty. So the place and the time never change after the finish.

## 9. Did not finish

9.1 IF the last candle goes out (15.2) and the player has not reached the race distance THEN THE Race SHALL set `phase` to `dnf`, `dnf` to true and `game.gameOver` to true, leave `finishTime` and `finishPlace` as `null`, and emit one `gameover` event followed by one `dnf` event.

9.2 IF the player reaches the race distance in the same step in which the Game ends THEN THE Race SHALL count it as a finish.

## 10. Drift and charge

**User story:** As a player, I want hard cornering to charge a boost, so that driving with style is rewarded.

10.1 WHILE `phase` is `racing`, `gas` is held, `brake` is not, the Game's speed is at least `DRIFT_MIN_SPEED`, the kart is on the road and `|steer|` is at least the drift threshold, THE Race SHALL count the kart as drifting. The threshold SHALL be `DRIFT_STEER`, or `DRIFT_STEER_BUTTON` while the input's `drift` flag is set. WHERE `config.autoDrift` is false THE drift SHALL need the `drift` flag.

10.2 WHEN a drift starts THE Race SHALL emit a `drift-start` event with its direction. A drift SHALL end when a condition of 10.1 stops holding or the steering changes side, and THE Race SHALL then emit a `drift-end` event.

10.3 WHILE drifting and no boost is running THE charge SHALL rise by `dt / CHARGE_SECONDS`, up to 1. WHILE a boost is running THE drift SHALL add no charge.

10.4 WHEN the Game emits a `lantern` event THE charge SHALL rise by `LANTERN_CHARGE`, up to 1. One lantern SHALL be enough for tier 1.

10.5 THE charge SHALL always be within 0..1, and SHALL NOT rise in a step unless the kart is drifting at the end of that step or a lantern was collected in it.

10.6 THE state SHALL expose the charge's tier, and WHEN the tier rises THE Race SHALL emit a `charge` event with the new tier.

10.7 WHEN the Game emits a `hit` event THE Race SHALL end the drift, empty the charge and end any boost. Hitting something is the one way to lose a charge without spending it.

## 11. Soul boost

**User story:** As a player, I want to spend my charge as a burst of speed, by letting go of the drift or by shaking the phone.

11.1 WHEN a drift ends with the charge at tier 1 or more THE Race SHALL spend it. WHEN a drift ends below tier 1 THE Race SHALL keep the charge.

11.2 WHEN the input's `shake` flag is set and the charge is at tier 1 or more THE Race SHALL spend it, drifting or not. A shake below tier 1 SHALL do nothing.

11.3 Spending SHALL set the charge to 0, start a boost of the charge's tier lasting `BOOST_SECONDS[tier]` and emit a `boost` event with the tier and what caused it. IF a boost is already running THEN the higher tier and the longer remaining time SHALL be kept.

11.4 WHILE a boost is running THE pace SHALL be `BOOST_FACTOR[tier]`, and WHEN its time runs out THE Race SHALL emit a `boost-end` event and return the pace to normal.

11.5 THE boost SHALL work without any change to the Game: it is applied only by scaling the `dt` given to the Game's `step`.

11.6 Every boost tier SHALL raise the pace by a quarter or more, so the jump shows on the speed read-out.

11.7 A new race SHALL start with a charge of `START_CHARGE` (tier 1), so the first shake of a race boosts.

## 12. Bumps

**User story:** As a player, I want contact with a rival to be a shove, not a crash, so that racing close is safe.

12.1 WHEN the player's kart and a rival overlap, and that rival has not bumped in the last `BUMP_SECONDS`, THE Race SHALL emit a `bump` event with the rival's id and side, move the rival `BUMP_NUDGE` metres away from the player (kept on the road), and slow that rival to `BUMP_PACE` of its target speed for `BUMP_SECONDS`.

12.2 AFTER a bump THE player SHALL be pushed away from the rival by a steering bias of `BUMP_STEER` for `BUMP_PUSH_SECONDS`, and the pace SHALL be multiplied by `BUMP_PACE` for `BUMP_SECONDS`.

12.3 A bump SHALL NOT cost a life. THE Race SHALL apply it only through the input and the `dt` it gives the Game (see 3.1).

## 13. Events

**User story:** As the view author, I want to know exactly what happened this step, so that I can play sounds, show sparks and vibrate the phone.

13.1 THE `events` array of a state SHALL list only what happened in the step (or the creation) that produced it.

13.2 THE Race's own event types SHALL be `countdown`, `go`, `drift-start`, `drift-end`, `charge`, `boost`, `boost-end`, `bump`, `overtake`, `overtaken`, `lap`, `candle`, `finish` and `dnf`. THE Game's event types (`hit`, `lantern`, `offroad`, `gameover`) SHALL appear in the same array (see 3.3).

13.3 THE number of `lap` events in a step SHALL equal the rise of `lap`, a `finish` event SHALL appear in exactly the step in which `finished` becomes true, a `dnf` event in exactly the step in which `dnf` becomes true, and the position after a step SHALL equal the position before, minus the `overtake` events, plus the `overtaken` events.

## 14. Module boundaries

14.1 THE Race SHALL run in Node with no DOM, no canvas, no timers, no `Math.random`, no `Date` and no console output.

14.2 THE Race SHALL import nothing from `planchette`, `kit/`, `site/` or `apps/clicker/`, and SHALL import the Game only through `apps/last-ride/src/logic/index.ts`.

14.3 THE Race SHALL export its public API from `apps/last-ride/src/race/index.ts`.

14.4 THE Race is an original game. Rival names, kinds and rules SHALL NOT copy the names, characters or tracks of any existing game.

14.5 THE Race SHALL offer a scripted driver, `autopilot(state, style)`, that returns an input from a state alone, so that tests can drive whole races and the view can show a demo lap.

## 15. Fair play for a first race

**User story:** As someone playing once, for two minutes, I want to finish all three laps even if I only hold the gas and steer roughly, so that I see the whole game.

15.1 THE Race SHALL thin the hazards the Game places, at creation and as new ones appear. A hazard SHALL stay only when it is `CLEAR_START` metres or more from the start, `HAZARD_GAP` metres or more after the last hazard kept, and `HAZARD_LANE_GAP` metres or more after the last hazard kept in its lane. A ghost wanders, so it SHALL count for every lane. Lanterns SHALL always stay.

15.2 THE candles (`game.lives`) SHALL belong to the Race. A `hit` SHALL take one candle. THE race SHALL end early only when the last candle goes out (9.1).

15.3 AFTER a hit THE kart SHALL be safe for `SAFE_SECONDS`, so one cluster of hazards takes one candle.

15.4 WHEN the kart has driven `RELIGHT_METRES` since the last hit or relit candle, and WHEN it crosses a lap line, THE Race SHALL relight one candle, up to three, and emit a `candle` event with the new count and its source (`clean` or `lap`).

15.5 THE Race SHALL trim the steer it gives the Game so that steering alone never takes the kart off the road (the kerb). Steering back towards the centre SHALL NOT be trimmed. A steer held back by the kerb SHALL NOT count as a drift.

15.6 FOR any seed, a driver who only holds the gas and steers back to the middle of the road SHALL finish three laps of 550 m without running out of candles, and SHALL on average end mid-pack (3rd to 6th of 8), having passed two rivals or more by the end of lap 1.

## 16. Two players (#53, part 1)

**User story:** As two people at one screen, each with a phone as the wheel, I want to race each other and the rivals on the same road, so that we can see who wins.

16.1 THE Race SHALL offer a two-player race, `createDuel(seed, config)` and `stepDuel(state, inputs, dt)`, beside the one-player race. `createRace`, `stepRace`, `standings` and every other present export SHALL keep their signatures and their results.

16.2 THE two-player race SHALL have two human karts (seat 0 and seat 1) and up to `DUEL_RIVALS` (6) rivals, on one road from one seed. Both seats SHALL meet the same hazards in the same places (the same thinned spawn), and each seat's hits, lanterns and spent hazards SHALL be its own.

16.3 EACH seat SHALL have its own candles, safe time, drift, charge, boost, bump, lap, progress, place, finish time and events, with the same rules as the one-player race (Req 3, 8 to 13, 15).

16.4 WHEN `stepDuel` is given two inputs THE input at index 0 SHALL drive seat 0 and the input at index 1 SHALL drive seat 1. A missing or hostile input SHALL be cleaned like a one-player input.

16.5 THE two human karts SHALL NOT collide with each other. Rivals SHALL treat both humans alike: they make room for either human (6.3), bump either human (12.1), and set their rubber band (5.2) by the leading human still racing.

16.6 THE starting grid SHALL put both humans at 0 m: seat 0 in the centre lane, as in the one-player race, and seat 1 beside it in the right lane. Both lanes are clear for the first `CLEAR_START` metres (15.1). The rivals SHALL take the grid slots of a one-player race with the same number of rivals.

16.7 THE second human SHALL wear a roster racer (kind and id) that no rival in that race uses: the next racer in the seed's grid order. Seat 0 SHALL be named `Player 1` and seat 1 `Player 2`.

16.8 WHEN a seat finishes or loses its last candle THAT seat SHALL stop: its game, clock, finish time, finish place and events SHALL no longer change (its `position` follows the live order, so a dnf seat may be passed). THE other seat and the rivals SHALL race on. THE race SHALL be over WHEN both seats have stopped.

16.9 `seatView(state, seat)` SHALL return a one-player `RaceState` seen from that seat: that seat's kart is the player, the other human is one more `Rival` with the spare roster id and kind, its own name, its place and `seat` set. It SHALL share the seat's game and obstacles with the duel state and copy no road.

16.10 `duelStandings(state)` SHALL return one table of every kart (rivals and both humans) in place order, with no two places the same, each human row marked with its seat.

16.11 WHEN the two humans are level THE seat with the lower number SHALL be placed ahead. Against rivals each human keeps the one-player rule (7.2): ties go to the human.

16.12 FOR any seed, config and inputs, IF seat 1 stays idle (no gas) THEN seat 0's view SHALL match a one-player race with the same seed, the same config and the same number of rivals, step for step, until seat 0 stops, apart from the extra kart and the racer count.

## 17. Feel (#61)

**User story:** As someone playing for two minutes, I want the bends, the drifts and the boosts to pay off, and the karts to react when they touch, so that the race feels alive and not the same all the way round.

17.1 WHEN a bump happens (12.1) THE rival SHALL spin for `SPIN_SECONDS`: its `spin` field counts down from `SPIN_SECONDS` to 0, its target speed is trimmed to `SPIN_PACE` and it slows at `SPIN_DECEL`, it keeps its lane, and it cannot be bumped again until the spin is over. Afterwards it recovers with the usual rubber band. THE `bump` event SHALL still be emitted at that moment, and it marks the start of the spin.

17.2 THE player SHALL lose only a little in a bump: the trim on its pace SHALL ease from `BUMP_PACE` back to 1 over `BUMP_SECONDS`, and a bump SHALL never move the player backwards or off the road.

17.3 WHILE drifting, THE charge SHALL rise at `(STRAIGHT_CHARGE + BEND_CHARGE × into) / CHARGE_SECONDS` per second, where `into` (0..1) is how hard the road bends towards the side of the drift. A drift into a bend pays more than a drift on a straight or against the bend.

17.4 (Dropped for the Kiroween deadline, not built.) WHILE the kart is not drifting, a charge below tier 1 SHALL fade at `CHARGE_FADE` per second, so short taps of the steering do not add up to a boost. A charge of tier 1 or more SHALL be kept.

17.5 WHEN the kart picks up a lantern, THE Race SHALL start a small burst at once (a stronger or longer burst already running is kept) (tier 1, `LANTERN_KICK_SECONDS` long, a `boost` event with source `lantern`), as well as adding `LANTERN_CHARGE`.

17.6 THE burst SHALL ease out: over its last `BOOST_EASE_SECONDS` its factor SHALL fall smoothly from `BOOST_FACTOR[tier]` to 1, so a burst never ends with a sudden drop in speed.

17.7 (Dropped for the Kiroween deadline, not built: the demo shows the first 30 seconds, not a finishing order.) THE scripted driver `bold` SHALL drift into bends, so the tests have a good driver. Over many seeds a good driver SHALL finish near the top, a driver who taps the steering at random SHALL finish mid-field, and an idle kart SHALL come last.

17.8 THE player's row in `standings` SHALL be named `Kiro` (the player's character). In a two-player race the seats keep `Player 1` and `Player 2`.
