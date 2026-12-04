# Tasks: clicker-view

Requirements: `requirements.md`. Design: `design.md`. After each task: tick it, run `npx tsc --noEmit` and the narrow tests (`npx vitest run tests/unit/clicker-view.test.ts tests/property/clicker-view.property.test.ts`), commit with a message ending in `(#9)`.

- [x] 1. Pure geometry in `apps/clicker/src/view/geometry.ts`: `clamp01`, `fitRect`, `unitToStage`, `stageUnitToSlideUnit`, `slideUnitToStage`, with unit tests. _Requirements: 2.1, 2.7, 3.1, 3.9, 5.3_
  - [x] 1.1 Property tests: Property 1 (the slide rectangle is inside the stage), Property 2 (ink points never leave the slide), Property 3 (slide and stage mappings agree). _Requirements: 2.7, 3.9, 5.3_
- [x] 2. Laser trail and presence in `view/trail.ts`: `pushTrail`, `pruneTrail`, `trailAlpha`, `trailSegments`, `laserOpacity`, `laserRadius`, with unit tests. _Requirements: 3.3, 3.4, 3.7, 3.8_
  - [x] 2.1 Property tests: Property 4 (the trail is bounded and fresh), Property 5 (the trail fades in order), Property 6 (laser size and presence stay in range). _Requirements: 3.3, 3.4, 3.7, 3.8_
- [x] 3. Spotlight maths in `view/spotlight.ts`: `spotlightRadius`, `stepSpotlightScale`, with unit tests. _Requirements: 4.3, 4.4_
  - [x] 3.1 Property test: Property 7 (the spotlight radius stays within bounds). _Requirements: 4.3, 4.4_
- [x] 4. Actions and holds in `view/actions.ts` and `view/holds.ts`: `keyAction`, `zoneAction`, `applyHold`, `isInking`, `isSpotlight`, `releasePadHolds`, with unit tests. _Requirements: 4.2, 5.1, 5.2, 5.7, 6.2, 6.3, 6.4, 6.8, 8.1, 8.2_
  - [x] 4.1 Property tests: Property 8 (ink never sticks), Property 9 (key and zone mapping are total and safe). _Requirements: 5.7, 6.4, 8.2_
- [x] 5. Pad layout and display text in `view/pad-layout.ts`: `CLICKER_LAYOUT`, `slideLabel`, `slidePatch`, with unit tests that pin the layout to issue #9. _Requirements: 6.1, 6.5_
  - [x] 5.1 Property test: Property 10 (the slide label is always `n / count` in range). _Requirements: 6.5_
- [x] 6. Chrome visibility, hint state and colour helpers in `view/presence.ts`, `view/hint.ts`, `view/color.ts`, with unit tests. _Requirements: 7.2, 7.3, 7.4, 10.1, 10.2, 11.1_
  - [x] 6.1 Property tests: Property 11 (chrome visibility), Property 12 (the hint shows at most until the first re-centre and never throws), Property 13 (colour strings are well formed). _Requirements: 7.3, 7.4, 10.1, 11.1_
- [x] 7. Deck adapter `view/adapter.ts` with the mirrored types of `clicker-logic`, the real-module lookup, and the stand-in in `view/stand-in/`. _Requirements: 1.2, 1.3, 1.9, 12.2, 12.3_
- [x] 8. Styles and tokens: `view/clicker.css`, `view/tokens.ts`, `view/dom.ts`, fonts and `tokens.css` imported in `main.ts`. _Requirements: 8.4, 10.4, 10.5, 11.1 to 11.4_
- [x] 9. Start screen `view/start-screen.ts`: drop area, file control, sample deck, privacy line, key list, opening and error states. _Requirements: 1.1 to 1.9_
- [x] 10. Slides `view/slides.ts`: two canvases, render queue, 240 ms cross-fade, reduced motion, resize. _Requirements: 2.1 to 2.6, 2.8_
- [x] 11. Overlay `view/overlay.ts`: ink, spotlight, laser trail and dot on one canvas, device pixel ratio aware, redraws only when something changed. _Requirements: 3.1 to 3.8, 4.1, 4.5, 5.4_
- [x] 12. Presenter view `view/presenter.ts`: stage, chrome, keyboard, mouse, fullscreen, notes panel, timer, hint, close deck. _Requirements: 2.3, 2.9, 4.2, 5.1 to 5.8, 7.1 to 7.3, 8.1 to 8.5, 9.1 to 9.4, 10.1 to 10.5_
- [x] 13. Phone wiring `view/phone.ts`: `connect()` with `CLICKER_LAYOUT`, zone and point events, display patches, status, a pairing layer that can be dismissed, and a failure path that never breaks the page. _Requirements: 6.1 to 6.11_
- [x] 14. Entry `apps/clicker/src/main.ts` and `apps/clicker/index.html`: boot the start screen, switch to the presenter and back. _Requirements: 1.2, 1.3, 2.9_
- [x] 15. `apps/clicker/README.md`: what it is, how to run it, controls, how it uses the kit. _Requirements: 12.5_
- [x] 16. Final check: `npx tsc --noEmit` and the narrow tests green; no `any` in exported types, no `@ts-ignore`, no `console.log`; every colour from tokens; only owned files changed. _Requirements: 11.1, 12.1 to 12.4_
- [x] 17. After issue #8 is on `main`: merge `main` (the branch is already pushed, so no rebase), replace the lookup in the adapter with plain imports, keep the `pdf` barrel behind a lazy `import()`, and delete `view/stand-in/`. _Requirements: 12.2, 12.3_
- [x] 18. After issue #4 is on `main`: check pairing, the virtual phone and the pairing layer by hand, and adjust `view/phone.ts` only if the overlay behaves differently from the assumptions in `design.md`. _Requirements: 6.1 to 6.10_
- [x] 19. Notes before the talk: previous and next slide steps inside the notes panel that keep the text area focused, a status line for a browser that will not store or save notes, and focus back on the stage when the panel closes. _Requirements: 9.5, 9.6_
- [x] 20. "Forget my notes": pure `forgetNotes` in `view/forget.ts` with unit tests, the control and its confirm step in the notes panel, the note on the pad cleared. _Requirements: 9.7, 9.8, 9.9_
  - [x] 20.1 Property test: Property 14 (forgetting removes the notes and nothing else). _Requirements: 9.7, 9.8_
- [x] 21. Read-through fixes: `failed` phone status with "No phone found", a thumbnail limit before `display`, device pixel ratio capped at 2, one redraw per real resize, focus on the stage after a click on the slide, a dropped file never leaves the page, room for `100:00` in the timer. _Requirements: 1.10, 2.2, 2.3, 6.5, 6.8, 8.3_
- [x] 22. Sample deck notes: start the sample deck with `sampleDeckNotes()` when nothing is saved for it, through the adapter, with a unit test for which notes win. _Requirements: 9.10_
- [x] 23. Polish after the first look in the browser: the hint and target only while a phone is connected, bottom right above the bar; the start screen fits 1280 x 720 (two-column key list, tighter spacing); a fade in progress is finished before the next slide is drawn; the trail as a will-o'-the-wisp with a solid dark outline on the dot; a larger default spotlight with a darker surround and a rim. _Requirements: 2.6, 3.3, 4.1, 4.3, 7.2, 7.3, 11.6_
- [x] 24. Start screen dressing in `view/decor.ts` and `clicker.css`: moon and bats behind the heading, cobweb, fog, candle; still under reduced motion; tests for `cobwebPath`, for keyframes that touch only transform and opacity, and for motion living only inside the reduced-motion query. _Requirements: 11.3, 11.4, 11.5_
- [x] 25. Keep the chrome, the hint and the notes panel clear of the kit's virtual phone while it is on the stage. First done with a 230 px strip at the right; replaced by task 26. _Requirements: 10.6_
- [x] 26. Lift the virtual phone above the bar with `--pl-ghost-bottom` on the mount and take the bar's extra padding away; hint left of the phone, notes on the left while it shows. Skip keys another handler took. Keep a pad that reports `closed`, and close it before asking for a new one. Unit tests for all three. _Requirements: 6.12, 8.2, 10.6_

## Round 2: look and feel (issue #46)

- [x] 27. Pure helpers with tests: loader progress (`view/loader.ts`), the lesson order (`view/coach.ts`), spotlight ease (`view/spotlight.ts`), ink taper (`view/ink-shape.ts`), the `?` key. _Requirements: 13.1, 13.6, 13.9, 13.10, 13.12_
- [x] 28. Start screen: hero drop area with the loader and the drag-over state, depth (vignette, grain, glow), three steps in place of the key list. _Requirements: 13.1, 13.3, 13.4_
- [x] 29. Presenter transitions: slide change with direction, spotlight ease, notes panel and cards in and out, first-slide loader. _Requirements: 13.2, 13.5, 13.6, 13.7_
- [x] 30. Chrome in three plaques with a heavier timer, the lesson cards, the keys sheet. _Requirements: 13.8, 13.9, 13.10_
- [x] 31. The connect moment and the first-point pulse; tapered ink and an eased trail; press, hover and focus states on every button. _Requirements: 13.11, 13.12, 13.13_
- [x] 31a. One laser source at a time (`pointAllowed` in `view/holds.ts`, with tests), and rings that can overlap. _Requirements: 13.11, 13.12_
- [x] 32. Look at it at 1280 x 720 and 1920 x 1080 with the keyboard, the virtual phone and a second tab as the phone; fix what looks weak; list the hooks that changed. _Requirements: 13.14_

## Look pass: cards and ghost phone off the slide (issue #75)

- [x] 33. Pure `cardToShow` in `view/coach.ts` (one card at a time, no re-centre hint for a virtual pad) and `putAwayLessons` for "Got it", with unit tests that fail without the change. _Requirements: 14.1, 14.3, 14.4_
- [x] 34. Cards in the bottom left above the bar, one row, shorter lesson copy. _Requirements: 14.2_
- [x] 35. A slide frame (`.ck-frame`) holding the slides, the overlay and the target; it ends left of the virtual phone while the phone shows; the stage size and mouse points come from the frame. _Requirements: 14.5_
- [x] 36. A soft moon with no hard edge. _Requirements: 14.6_
- [x] 37. Re-break the sample deck's second slide in `scripts/make-sample-deck.mjs` and commit the new `apps/clicker/public/sample-deck.pdf`. _Requirements: 14.7_
- [x] 38. Pictures at 1280 x 720: start screen, slides 1 to 6 with the virtual phone, slide 4 with it hidden; measure every card and panel against the drawn slide and its text. _Requirements: 14.2, 14.5_

## Back to the kit (issue #85)

- [x] 39. `view/kit-line.ts` (the words and the link, pure) and the line in `start-screen.ts` under the "No phone?" line; `.ck-kit` styles in `clicker.css`. _Requirements: 15.1 to 15.3_
- [x] 40. Tests in `tests/unit/clicker-view-kit.test.ts`: the link's href and text, the start screen uses it, the presenter view and its helpers do not, and the CSS size and colours. _Requirements: 15.1, 15.3, 15.4_
- [x] 41. Pictures before and after of the start screen at 1280 x 720, 1440 x 900 and 390 x 844; check nothing scrolls, wraps badly or is cut. _Requirements: 15.5_

## First-look words (issue #100)

- [x] 42. `view/notes-copy.ts` with `NOTES_HELP`, used by the notes panel in `presenter.ts`; tests in `tests/unit/clicker-view-notes-copy.test.ts`. _Requirements: 16.1_
- [x] 43. Pictures before and after of the notes panel with no phone at 1280 x 720; count the help line's rows and check the buttons stay clear of the bar. _Requirements: 16.2_
