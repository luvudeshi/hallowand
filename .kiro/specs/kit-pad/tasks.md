# Tasks: kit-pad

Work in order. Tick a box in the same commit as the work. After each task run `npx tsc --noEmit` and the pad tests. Requirement numbers refer to `requirements.md`; property numbers to `design.md`.

## Pure pieces

- [x] 1. Add `copy.ts` (voice table lines word for word) and `query.ts` (`readQuery`) with example tests. _Requirements: 1.1, 1.2, 1.5, 1.6, 11.6_
  - [x] 1.1 Property 13: the URL reader is total. _Requirements: 1.6_
- [x] 2. Add `geometry.ts`: `nextSide`, `rotationFor`, `stageSize`, `toStage`, `toViewport`, `rotateInsets`, `contains`, with example tests for each rotation. _Requirements: 7.1 to 7.5_
  - [x] 2.1 Property 5: rotation choice. _Requirements: 7.1, 7.2, 7.3_
  - [x] 2.2 Property 6: coordinates turn exactly. _Requirements: 7.4, 7.5_
- [x] 3. Add `sample-layouts.ts` (Last Ride, Clicker) and `plan.ts`: `planLayout`, `hitTest`, with example tests at 390 × 844 and 844 × 390. _Requirements: 4.1 to 4.4, 4.7, 4.9, 4.10_
  - [x] 3.1 Property 1: at most one zone. _Requirements: 4.1, 4.5_
  - [x] 3.2 Property 2: no dead gaps. _Requirements: 4.3, 4.6_
  - [x] 3.3 Property 3: order is kept. _Requirements: 4.2, 4.4_
  - [x] 3.4 Property 4: reference layouts are thumb-sized. _Requirements: 4.8, 4.9, 4.10_
- [x] 4. Add `display.ts`: `keepValues`, `applyPatch`, `meterFraction`, `safeImageSrc`, `readoutText`, `displayLabel`, with example tests. _Requirements: 6.1 to 6.4, 6.6_
  - [x] 4.1 Property 11: read-outs stay in bounds. _Requirements: 6.2, 6.3, 6.4_

## Touch points with other issues

- [x] 5. Add `standin/zones.ts` (removed again in task 13) to the gestures spec's signatures, with example tests (tap, slow press, left the zone, cancel, hold, two fingers, unknown ids). _Requirements: 5.2_
  - [x] 5.1 Property 14: the zone helper keeps the promises the pad relies on. _Requirements: 5.2_
- [x] 6. Add `kit-adapter.ts` (`zoneKit`, sensors, `transportFactory`, `errorCode`) and `standin/sensors.ts` (removed again in task 13). Type-check only for the DOM half. _Requirements: 1.5, 2.2, 2.6, 12.2_

## The reducer

- [x] 7. Add `reducer.ts`: model, events, effects, `reduce`, `screenOf`, `safePattern`, `wantsStream`, `wantsSensors`, with an example test per row of the table in `design.md`. _Requirements: 1.3, 1.4, 2.5, 3.1 to 3.4, 5.1 to 5.7, 8.1 to 8.3, 9.1 to 9.6, 10.1 to 10.3_
  - [x] 7.1 Property 7: the reducer never throws. _Requirements: 9.1, 9.6_
  - [x] 7.2 Property 8: motion only when asked. _Requirements: 8.1, 8.2_
  - [x] 7.3 Property 9: hello first, once. _Requirements: 3.1, 3.2, 3.4_
  - [x] 7.4 Property 10: holds balance. _Requirements: 5.5, 5.6, 5.7_
  - [x] 7.5 Property 12: safe vibration. _Requirements: 9.3_

## The page

- [x] 8. Add `kit/styles/pad.css` (tokens only, themes, zones, read-outs, notices, safe areas, reduced motion) and `tests/unit/pad-css.test.ts` (no colour literals, tokens exist, contrast, only opacity and transform move). _Requirements: 5.8, 6.5, 11.1 to 11.5_
- [x] 9. Add `view.ts`: code screen, start button, wait, pad stage (strip, panel, zones, notices), lost and ended screens. _Requirements: 1.2, 2.1, 3.3, 5.4, 6.1, 6.5, 7.1, 10.1, 10.3, 10.4, 11.2, 11.3, 11.6_
- [x] 10. Rewrite `main.ts` and `kit/pad/index.html`: read the URL, load the adapter, run the reducer loop, run effects (join with delay, send, vibrate, sensors, wake lock with `visibilitychange`, hang up), pointer and resize listeners. _Requirements: 1.1, 1.5, 2.2, 2.3, 2.4, 2.6, 5.1, 5.3, 8.2, 8.4, 9.3, 9.7_
- [x] 11. Add `demo.ts`: the in-page stand-in screen for `?demo=last-ride` and `?demo=clicker`. _Requirements: 12.5_

## Wrap-up

- [x] 12. Check boundaries: pure modules import no DOM, other issues' code is reached only through `kit-adapter.ts`, no `any`, `@ts-ignore` or `console.log`; every property has a test with `numRuns ≥ 200`. _Requirements: 12.1 to 12.4_
- [x] 13. When #2 and #3 are on `main`: re-run the tests against the real zone helper, replace the `import.meta.glob` look-ups with plain imports, and delete `standin/`. Done early, before task 8, because both were merged while the reducer was being finished. _Requirements: 12.2_
- [ ] 14. Check on a real iPhone and a real Android phone (model noted in the pull request): the tap, the wake lock, both rotation directions, two thumbs at once, notes scrolling. _Requirements: 2.2 to 2.5, 5.1, 5.8, 6.5, 7.1_

## Polish round (after the first look in a browser at 390 × 844 and 844 × 390)

- [x] 15. Give the no-motion line a row of its own in the plan (`plan.notice`, `showsMotionNotice`), so it never covers a read-out or a zone. _Requirements: 2.5_
  - [x] 15.1 Property 15: the notice row covers nothing. _Requirements: 2.5, 4.1_
- [x] 16. Bring the Last Ride sample layout and `?demo=last-ride` up to the kart race: `tilt` and `shake`; `place`, `lap`, `speed`, `boost` (meter, "Soul boost"), `status`; a meter that glows when full; Gas fills the boost, a shake or a click on the meter empties it. _Requirements: 6.3, 12.5_
- [x] 17. Code screen: a clear edge on the input, a focus ring, bigger spaced letters. _Requirements: 1.2, 11.4_
- [x] 18. Calm decoration from tokens, drawn in code: candles on the tap screen, planchette watermark behind the read-outs, a cobweb in one corner, ember edge on Gas and bone edge on Brake. Still under reduced motion. _Requirements: 11.1, 11.5_
- [x] 19. Small labels (read-out labels, `hold` and `tap`) from 14 px to 16 px. _Requirements: 11.4_

## Look and feel pass (issue #38)

- [x] 20. Reducer: `needsTap` on `start`; with `false`, no tap screen, motion granted, wake lock, `hello` on open. `main.ts` passes `needsPermission()`. Example tests for both paths. _Requirements: 13.1 to 13.5_
  - [x] 20.1 Property test for **Property 19** (no tap, same hello). _Requirements: 13.1, 13.4_
- [x] 21. Add `dress.ts`: `zoneDress`, `readoutRoles`, `splitHero`, `pipsOf`, `GLYPH_PATHS`, with example tests. _Requirements: 15.1, 15.5, 16.1, 16.2, 16.4_
  - [x] 21.1 Property tests for **Property 17** and **Property 18**. _Requirements: 15.1, 16.1, 16.2_
- [x] 22. Add `feel.ts`: `feelStep`, `feelFromPointer`, with example tests (level phone rests, a right lean steers right, a shake counts once). _Requirements: 14.1 to 14.4, 14.6_
  - [x] 22.1 Property test for **Property 16** (feel stays in bounds). _Requirements: 14.4_
- [x] 23. Carve the racing pad: slab pedals with glyphs, the dashboard (hero, lanterns, rows, vial, calm line), the horizon with the planchette, the jolt. _Requirements: 14.1, 14.3, 14.5, 15.2 to 15.4, 16.1 to 16.4, 16.6_
- [x] 24. Carve the Clicker pad: leading Next, quiet Back, seals for Spotlight and Ink, the planchette charm, the cue card, the framed next slide, the wisp. _Requirements: 14.2, 15.1, 16.5_
- [x] 25. One world: stage background, the flame in the strip, the entrance, and the code, tap, wait, lost and ended screens. _Requirements: 13.2, 16.7 to 16.9_
- [x] 26. Extend `tests/unit/pad-css.test.ts`: 16 px floor, the new view-set properties, the cue card pair, the vial, decorations take no touches. _Requirements: 14.5, 16.5, 16.6_
- [x] 27. Look at `?demo=last-ride` at 844 × 390 and `?demo=clicker` at 390 × 844 in a browser, before and after. _Requirements: 13 to 16_

## Round 2 (issue #38)

- [x] 28. `waitStep` in `dress.ts` with the three status lines in `copy.ts`; example tests and **Property 20**. _Requirements: 17.2_
- [x] 29. The loader on the wait screen (ring, status line), and one entrance per full-screen card. _Requirements: 17.1, 17.3, 17.4_
- [x] 30. "It moves." plaque when the pad first appears, removed after 1.6 s. _Requirements: 18.1 to 18.3_
- [x] 31. The flame on the vial's fill. _Requirements: 19.1, 19.2_
- [x] 32. CSS tests for the ring, the plaque and the flame; look at every screen again at 844 x 390 and 390 x 844. Not looked at in a browser: the ended card and the reduced-motion version. _Requirements: 17 to 19_
