# Last Ride view: tasks

- [x] 1. Foundations
  - [x] 1.1 `ride.ts`: the view's own types (`RideSnapshot`, `RideEvent`, `RideInput`). _Requirements: 12.1, 12.3_
  - [x] 1.2 `palette.ts`: token mirror, `mix`, `alpha`. _Requirements: 11.1_
  - [x] 1.3 Property test for Property 20 (colour maths). _Requirements: 11.1_
  - [x] 1.4 `viewport.ts`: `canvasSize`. Property test for Property 15 (canvas size). _Requirements: 9.1, 9.2, 9.3_
  - [x] 1.5 `loop.ts`: `advance`. Property test for Property 14 (fixed step). _Requirements: 8.1, 8.2_

- [x] 2. The adapter and the race stand-in
  - [x] 2.1 `stand-in-race.ts`: a small race layer with the signatures of issue #16, clearly marked as a stand-in. Deleted in 11.3. _Requirements: 12.4_
  - [x] 2.2 `logic.ts`: `newRide`, `stepRide`, `standingsOf`, `roadCurvature`, `ROAD`; the only file that imports `../logic` and `../race`. _Requirements: 12.1, 12.4, 8.4_
  - [x] 2.3 Example tests for the adapter: eight racers, a countdown, steps do not throw, events are passed on. _Requirements: 12.1, 8.4_

- [x] 3. Projection
  - [x] 3.1 `projection.ts`: `makeCamera`, `scaleAt`, `screenY`, `fogAt`, `projectRoad`, `centreAt`, `spriteBox`. _Requirements: 1.1, 1.2, 1.3, 1.4, 1.6, 2.4_
  - [x] 3.2 Property tests for Properties 1 to 5 (depth order, road strip shape, the camera follows, fog only thickens, sprite boxes). _Requirements: 1.1, 1.2, 1.3, 1.4, 1.6, 2.2, 2.3, 2.4_

- [x] 4. Roadside rule
  - [x] 4.1 `rand.ts` and `roadside.ts`: `sectionAt`, `sceneryAt`, `lapLineAhead`. _Requirements: 1.8, 1.9, 1.10, 1.11_
  - [x] 4.2 Property test for Property 6 (scenery rule). _Requirements: 1.8, 1.9_

- [x] 5. HUD maths
  - [x] 5.1 `hud.ts`: `ordinal`, `formatTime`, `formatSpeed`, `formatLap`, `formatCount`, `layoutHud`, `plaques`, `textWidth`, `fitPx`, `progressMarks`. _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 3.8, 3.9_
  - [x] 5.2 Property tests for Properties 7 to 10 (HUD stays on the canvas, HUD text size, HUD text fits, progress marks). _Requirements: 3.5, 3.6, 3.7, 3.8, 3.9, 11.3_
  - [x] 5.3 Example tests for the formats and the 1280 by 720 layout. _Requirements: 3.1, 3.2, 3.4_

- [x] 6. Input, screens, records and effects
  - [x] 6.1 `input.ts`: `commandFor`, `applyKey`, `easeSteer`, `reducePad`, `mergeInput`. _Requirements: 5.1, 5.2, 5.3, 5.4, 6.2, 6.3, 6.7, 6.9_
  - [x] 6.2 Property tests for Properties 11 to 13 (input range, key bookkeeping, a dropped pad lets go). _Requirements: 5.1, 5.2, 5.3, 6.7, 6.9_
  - [x] 6.3 `screens.ts`: `reduceScreen`. Property test for Property 17 (screens). _Requirements: 4.2, 4.3, 4.4, 4.9_
  - [x] 6.4 `records.ts`: `parseRecords`, `withFinish`, `withScore`. Property test for Property 16 (records). _Requirements: 4.7, 4.8_
  - [x] 6.5 `effects.ts`: `shakeOffset`, `sparkTint`, `ease`, `skyTraffic`, `parallax`. Property test for Property 18 (calm effects). _Requirements: 1.5, 2.7, 10.1, 10.2, 10.3_

- [x] 7. Sound
  - [x] 7.1 `audio/tones.ts`: `engineHz`, `engineLevel`, `chimeHz`. Property test for Property 19 (engine tone). _Requirements: 7.2_
  - [x] 7.2 `audio/synth.ts`: engine, chime, thud, ticks, whoosh, bells, tier notes and bump knock; nothing before the first input; silent if Web Audio is missing; the sound choice is remembered. _Requirements: 7.1, 7.2, 7.3, 7.4, 7.5, 7.6, 7.7, 7.8, 7.9, 7.10, 7.11, 7.12_

- [x] 8. Art, drawn in code
  - [x] 8.1 `art-racers.ts`: the coffin kart, the ghost driver and the seven rivals. _Requirements: 2.1, 2.2, 2.10_
  - [x] 8.2 `art-scenery.ts`: obstacles, lanterns, roadside pieces for the four sections, kerb jack-o'-lanterns, the bone arch and the floating candles. _Requirements: 1.8, 1.10, 1.11, 2.3, 2.5, 2.10_
  - [x] 8.3 `sprites.ts`: bitmap cache keyed by piece and pixel ratio. _Requirements: 8.5_

- [x] 9. The renderer
  - [x] 9.1 `draw-sky.ts`: sky, harvest moon, stars, bats, witch, three horizon layers with the mansion and the church, fog bands. _Requirements: 1.5, 1.7, 8.5, 10.1_
  - [x] 9.2 `draw-road.ts`: road strip, lanes, kerbs, headlight cone, lap line. _Requirements: 1.1, 1.4, 1.6, 1.7_
  - [x] 9.3 `draw-hud.ts`: plaques, place badge, lap, timer, boost meter, speed, candles, lanterns, progress strip, countdown, cobwebs. _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.8, 3.10, 3.11_
  - [x] 9.4 `renderer.ts` and `blend.ts`: one frame, far to near, with drift sparks, boost flame, speed lines, hit vignette and shake. _Requirements: 2.4, 2.6, 2.7, 2.8, 2.9, 8.3, 10.1, 10.2_

- [x] 10. The page
  - [x] 10.1 `index.html` and `last-ride.css`: canvas, panels, in-race bar, pairing layer, live region, focus ring; tokens only. _Requirements: 4.10, 4.12, 10.4, 11.1, 11.2, 11.4_
  - [x] 10.2 `overlays.ts`: title, pause, finish (with the results table) and game over screens with their copy. _Requirements: 4.1, 4.5, 4.6, 4.10, 11.4_
  - [x] 10.3 `readouts.ts` and `phone.ts`: `RIDE_LAYOUT`, `makePhone`, read-out patches. Property test for Property 21 (pad read-outs) and an example test of the layout. _Requirements: 6.1, 6.2, 6.3, 6.4, 6.5, 6.6, 6.8, 6.10, 6.11_
  - [x] 10.4 `app.ts` and `main.ts`: the loop, input, events to sound, vibration and live region, pause on blur, resize and pixel ratio, records in storage. _Requirements: 4.2, 4.3, 4.4, 4.7, 4.8, 5.4, 5.5, 5.6, 5.7, 5.8, 6.6, 6.7, 7.1, 8.1, 8.3, 8.4, 9.1_
  - [x] 10.5 Ride again: the `restart` action in `screens.ts`, key R in `input.ts`, buttons in the race, on pause and on both end screens. Property 17 covers it. _Requirements: 4.9, 4.11_
  - [x] 10.7 Polish round 1: the race layer now relights candles (its Req 15). The adapter passes the `candle` event on, the synth plays two soft rising notes for it, and the live region says "A candle relights." for one earned by clean driving. _Requirements: 7.1, 12.4_
  - [x] 10.6 Fit the real kit screen side (issue #4): skip key presses the ghost phone took, keep the pad on `closed`, `pad.recenter()` at go, ghost phone clear of the HUD, read-outs as "3rd of 8", "Lap 2 / 3", "142 km/h". _Requirements: 5.4, 5.9, 6.1, 6.5, 6.7, 6.12, 6.13_

- [ ] 11. Wrap up
  - [x] 11.1 `apps/last-ride/README.md`: what it is, how to run it, controls, how it uses the kit. _Requirements: 13.1_
  - [x] 11.2 `npx tsc --noEmit` and the view's test files pass. _Requirements: 12.3_
  - [x] 11.3 Replace `stand-in-race.ts` with the real race layer (issue #16): `createRace(seed, { lapLength: 550 })`, events from `RaceState.events`, `displaySpeed`, rival names, the results table. _Requirements: 12.4, 4.5_
  - [x] 11.4 Drawing smoke tests: the renderer draws every screen at three sizes and a whole race against a checking stand-in canvas. _Requirements: 1.1, 2.4, 8.5, 9.1, 10.1_
  - [ ] 11.5 Check by hand in the browser: three sizes, reduced motion, keyboard, ghost phone, real phone, sound, frame rate. Not done yet: nobody has seen this page in a browser. _Requirements: 8.6, 9.1, 10.1_

## Round 2 (issue #47)

- [x] 12. Pure logic for round 2
  - [x] 12.1 `hud-hints.ts`: `newHints`, `stepHints`, `hintCopy`: which card shows, on the race clock. Property 22 (a card shows at most once in a race, never two at once, never longer than 4 s). _Requirements: 17.1, 17.2, 17.3, 17.4, 17.5, 17.6, 17.8_
  - [x] 12.2 `hud-dial.ts`: `dialAngle`, `boostArcs`, `popScale`. Property 23 (dial angles stay inside the sweep and rise with speed; boost arcs are ordered, inside the sweep and fill with the charge). _Requirements: 16.1, 16.3, 16.4_
  - [x] 12.3 `hud-strip.ts`: `stripMarks`. Property 24 (one mark per racer, all inside the strip, order along the lap kept, the player last). _Requirements: 16.5_
  - [x] 12.4 `hud.ts`: the round 2 layout (dial, hint card, keep-clear boxes). Property 25 (at 1024 by 576, 1280 by 720, 1920 by 1080 and any size between: inside the screen, no overlap, centre block clear, hint card clear of the kart, text at or above the floor). _Requirements: 16.2, 16.6, 16.7, 17.7_
  - [x] 12.5 `hud-loader.ts`: `loaderView` (pure) and `setLoaderProgress`, `finishLoader`. Property 26 (the ring is clamped and never runs backwards). _Requirements: 14.2, 14.3, 14.5_
  - [x] 12.6 `screens.ts`: `resultLine` for first, podium, mid-pack and the back. Example tests for the copy rules. _Requirements: 19.2, 19.5_

- [x] 13. Drawing and pages for round 2
  - [x] 13.1 `draw-hud.ts`: place badge with pop, lap and time, candles, speed dial with the boost arc, racer strip, hint card. _Requirements: 16.1, 16.2, 16.3, 16.4, 16.5, 16.8, 16.9, 17.7_
  - [x] 13.2 `draw-hud.ts`: the countdown with disc, ring, candles and "Go". _Requirements: 18.1, 18.2, 18.3_
  - [x] 13.3 `index.html`, `last-ride.css`, `overlays.ts`: loader, title with one main button and the key strip, pause plaque with sound, results with the voice line. _Requirements: 14.1, 14.4, 15.1, 15.2, 15.3, 15.4, 15.5, 19.1, 19.2, 19.3, 19.4_
  - [x] 13.4 Button states and panel transitions in `last-ride.css`. _Requirements: 20.1, 20.2, 20.3_
  - [x] 13.5 The phone read-outs keep their ids and formats (example test stays green). _Requirements: 20.4_

- [ ] 14. Round 2 checks
  - [x] 14.1 `npx tsc --noEmit` and `npx vitest run tests/unit/last-ride tests/property/last-ride` pass. _Requirements: 12.3_
  - [ ] 14.2 Looked at in a browser at 1280 by 720 and 1920 by 1080: title, countdown, race with a full boost, a hint card, pause, results. _Requirements: 15.3, 16.7_
    - Seen so far: title, countdown and the drift hint card at 1280 by 720; race, pause, results and loader at both sizes. Results and loader were put up by hand, not by finishing a race.
    - Still to see: a full boost with its glow, the boost, brake and pass cards, title and countdown at 1920 by 1080, a real finish, candles out.

## Two players (issue #53, parts 2 and 3)

Numbered from 30 so they do not collide with other rounds of this spec.

- [x] 30. Pure logic for two players, in `apps/last-ride/src/view/duel/`
  - [x] 30.1 `adapter.ts`: `snapshotOfRace`, `eventsOfRace`, `seatSnapshot`, `seatEvents`, `duelTable`, `leaderLine`. Property T1 (the copy matches `view/logic.ts`) and Property T7 (one table of 8, each seat once). _Requirements: 23.2, 24.1, 24.2, 26.2_
  - [x] 30.2 `keys.ts`: `seatKeyFor`, `applySeatKey`. Property T2 (keys never mix). _Requirements: 22.3_
  - [x] 30.3 `layout.ts`: `splitHalves`. Property T3 (the halves fill the width). _Requirements: 23.1_
  - [x] 30.4 `hud.ts`: `layoutDuelHud`, `waitLines`. Property T4 (the compact HUD fits at 18 px or more). _Requirements: 23.3, 23.6_
  - [x] 30.5 `flow.ts`: `reduceFlow`, `canStart`. Property T5 (ready and start). _Requirements: 22.4, 22.5, 24.3, 24.4, 25.3_
  - [x] 30.6 `sounds.ts`: `duelSounds`. Property T6 (sounds once). _Requirements: 25.1_
  - [x] 30.7 `mode.ts`: `wantsTwoPlayers`, `onePlayerHref`. Example tests. _Requirements: 21.2, 21.3_

- [ ] 31. Screens for two
  - [ ] 31.1 `draw.ts` and `half.ts`: one half, a 3D world and a compact HUD, flash and shake on its own seat's hits, the wait plaque. _Requirements: 23.2, 23.3, 23.4, 23.6_
  - [ ] 31.2 `pairing.ts`: two columns, a `connect()` per seat with its own mount, keys per seat, "Ready". _Requirements: 22.1, 22.2, 22.4, 22.5, 22.6, 22.7_
  - [ ] 31.3 `start.ts` and `duel.css`: the loop, shared countdown, pause, results table, "Race again", "One player", one synth. _Requirements: 23.5, 24.1, 24.2, 24.4, 25.1, 25.2, 25.3_
  - [ ] 31.4 `view/app.ts`: one branch at start-up; `index.html`: the "Two players" link on the title. _Requirements: 21.1, 21.2, 26.1_

- [ ] 32. Checks for two
  - [ ] 32.1 `npx tsc --noEmit` and `npx vitest run tests/unit/last-ride tests/property/last-ride` pass. _Requirements: 26.3_
  - [ ] 32.2 Looked at in a browser at 1280 by 720: title, "Two players", pairing on the keys, countdown, both halves racing, one seat stopping, the table, "Race again", "One player", a phone tab for Player 1. _Requirements: 21, 22, 23, 24_
  - [ ] 32.3 Frame rate at 1280 by 720 while racing, with the WebGL renderer named. _Requirements: 25.4_
