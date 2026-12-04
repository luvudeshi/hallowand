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
