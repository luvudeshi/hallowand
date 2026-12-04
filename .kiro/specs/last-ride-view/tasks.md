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

## First minute (issue #57)

- [x] 15. Steps and words
  - [x] 15.1 `setup.ts`: the setup layer as a pure reducer (`none`, `choose`, `howto`), and the how-to lines for phone, ghost phone and keyboard. Property 27 and example tests. _Requirements: 23.2, 23.3, 23.4, 25.1, 25.2, 25.3_
  - [x] 15.2 `phone.ts`: say which kind of pad connected, and let go of a pad on "Change controller". _Requirements: 23.1, 24.2_

- [x] 16. Pages
  - [x] 16.1 `index.html`, `last-ride.css`, `overlays.ts`: title with "Choose your controller" and the three steps; C and V under "All controls". _Requirements: 21.1, 21.2, 21.4_
  - [x] 16.2 One line over the kit's overlay that names the three choices, and the keyboard button right under the kit's own button, with keyboard focus on it. _Requirements: 22.1, 22.2, 22.3, 22.4_
  - [x] 16.3 The "How to drive" card with drawn icons, one main button and "Change controller". _Requirements: 23.1, 23.2, 23.5, 23.6, 23.7_
  - [x] 16.4 End screens: "Change controller", "Try Clicker next", "Home". _Requirements: 24.1, 24.2, 24.3_
  - [x] 16.5 `app.ts`: wire the layer, Enter and Gas; feed the loader around the 3D world's start. _Requirements: 21.3, 23.5, 25.3, 26.1, 26.2, 26.3_
  - [x] 16.6 `apps/last-ride/README.md`: the first minute, step by step.
  - [x] 16.7 Short lines: twelve words at most, three steps a screen; Kiro named once a screen; the steps put away while "All controls" is open. _Requirements: 27.1, 27.2, 27.3, 27.4, 27.5_

  - [x] 16.8 The how-to lines over the countdown, with no press: `#coach`, `setCoach`, `afterPairing`, and the race started by the choice. _Requirements: 28.1, 28.2, 28.3, 28.4, 28.5, 28.6_

- [x] 17. First minute checks
  - [x] 17.1 `npx tsc --noEmit` and the Last Ride view tests pass.
  - [x] 17.2 Walked by eye at 1280 by 720: a phone tab, the ghost phone, the keyboard. Presses from the title to the countdown: keyboard 2 (Enter twice), ghost phone 2, phone tab 1 on the game plus opening the phone page and one tap on it. The title was up 0.8 to 2.5 s after page load; "Go" came 3.0 s after the keyboard was chosen, and 4.3 to 4.4 s after the ghost phone was borrowed or the phone was tapped. _Requirements: 25.1_

## Final look pass (issue #70)

- [x] 18. HUD labels and hints
  - [x] 18.1 `draw-hud.ts`: "Lives" and "Lanterns" labels inside their plaques, 18 px; candles and lantern count moved beside them. _Requirements: 29.1, 29.2_
  - [x] 18.2 `draw-hud.ts`: brake glyph as a down chevron over a bar. _Requirements: 29.3_
  - [x] 18.3 `hud-hints.ts`: no card while boosting; drift text "Hold a hard turn". _Requirements: 29.4, 29.5_
  - [x] 18.4 Tests: no card while boosting (fails without the change), the new drift copy, labels drawn at 18 px inside their plaques. _Requirements: 29.1, 29.2, 29.4, 29.5_
  - [x] 18.5 Pictures at 1280x720: a race frame with the labels and a frame with the brake hint. _Requirements: 29.1, 29.3_

## Back to the kit (issue #85)

- [x] 19. One quiet line to the Workshop
  - [x] 19.1 `index.html`: `p.ride__kit` with an `a.ride__link` to `/kit/workshop/?start=wheel` at the end of `#title`'s column and of the `#finished` and `#over` cards. _Requirements: 30.1, 30.2, 30.4_
  - [x] 19.2 `last-ride.css`: `.ride__kit` at 16 px or more in `--bone-dim`, put away with the steps when the full list of controls is open. _Requirements: 30.3, 30.5_
  - [x] 19.3 Tests in `tests/unit/last-ride-view-kit.test.ts`: the three links (href and text), the line only inside the three panels and never in the bar, coach, how-to or pause panel, and the CSS sizes. _Requirements: 30.1 to 30.5_
  - [x] 19.4 Pictures before and after at 1280x720 and 1440x900: the title and the finished panel. _Requirements: 30.6_
- [ ] 20. First-look words (issue #100)
  - [ ] 20.1 `draw-hud.ts`: `boostWord()` says "Not ready" below tier 1; unit test in `tests/unit/last-ride-view-hud2.test.ts` and the fit check in `tests/property/last-ride-view-hud2.property.test.ts`. _Requirements: 31.1, 31.2_
  - [ ] 20.2 `setup.ts`: "gas" in lower case in the phone and ghost phone lines and in `goHint()`; tests in `tests/unit/last-ride-view-setup.test.ts`. _Requirements: 31.3_
  - [ ] 20.3 Pictures before and after at 1280 x 720: the HUD with an empty boost in a real keyboard race, and the how-to card for the phone and the ghost phone. _Requirements: 31.2, 31.3_
