# Tasks: kit-screen

Requirements: `requirements.md`. Design: `design.md`. Work in order. After each task: tick it, run `npx tsc --noEmit` and the screen tests, commit with a message ending in `(#4)`.

## Ground work

- [x] 1. Add the adapter `kit/src/screen/deps.ts`. The transports (#2) and gestures (#3) reached `origin/main` before this task was committed, so the adapter points at the real `kit/src/gestures`, `kit/src/sensors` and `kit/src/transport` from the start and no stand-in is committed. _Requirements: 1.5_
- [x] 2. Add `copy.ts`, `emitter.ts` and `reconnect.ts` with example tests in `tests/unit/screen-emitter.test.ts`. _Requirements: 7.1, 7.2, 8.2, 8.3, 10.5_
  - [x] 2.1 Property 10: unsubscribe is exact. _Requirements: 7.1, 7.9_
  - [x] 2.2 Property 14: the retry schedule. _Requirements: 8.2, 8.3_

## Pure core

- [x] 3. Add `pipeline.ts` (`freshPipeline`, `calibratePipeline`, `pipelineStep`) with example tests in `tests/unit/screen-pipeline.test.ts`. _Requirements: 5.3 to 5.7_
- [x] 4. Add `session.ts` (`createSession`, `sessionStep`, `padStatus`) with one example test per row of the design's rule table in `tests/unit/screen-session.test.ts`. _Requirements: 4.1, 4.5 to 4.7, 4.9 to 4.11, 5.1, 5.2, 6.1 to 6.4, 7.3 to 7.9, 8.4, 8.5_
- [x] 5. Property tests for the session in `tests/property/screen-session.property.test.ts`. _Requirements: 4.x, 5.x, 6.x, 7.x_
  - [x] 5.1 Property 1: the session never throws
  - [x] 5.2 Property 2: ranges
  - [x] 5.3 Property 3: only named gestures
  - [x] 5.4 Property 4: frames are never replayed
  - [x] 5.5 Property 5: zones alternate and are released
  - [x] 5.6 Property 6: silence after close (session half)
  - [x] 5.7 Property 7: status changes are real
  - [x] 5.8 Property 8: vibrate respects the cap
  - [x] 5.9 Property 9: display is remembered and minimal

## Ghost phone (pure part)

- [x] 6. Add `virtual-model.ts` (`ghostStep`, `ghostFrame`, `neutralGhostFrame`, `zoneForKey`, `ghostHints`) and `virtual-client.ts` (`joinGhost`) with example tests in `tests/unit/screen-virtual.test.ts`. _Requirements: 9.1, 9.3 to 9.6, 9.8, 9.10_
- [x] 7. Property tests for the ghost phone in `tests/property/screen-virtual.property.test.ts`. _Requirements: 9.3, 9.4, 9.8_
  - [x] 7.1 Property 11: ghost frames are consistent
  - [x] 7.2 Property 12: the ghost phone steers the right way
  - [x] 7.3 Property 13: the pointer follows the mouse

## Driver

- [x] 8. Add `connect.ts` (`openPad`, `connect`, the headless UI) and export `connect` from `kit/src/index.ts`. Example tests in `tests/unit/screen-connect.test.ts` with a fake transport and `joinGhost` as the scripted phone: resolve, payloads, unsubscribe, close, out-of-order frames, vibrate cap, `unavailable-id`. _Requirements: 1.1 to 1.4, 2.1 to 2.5, 4.1, 4.2, 7.1 to 7.10_
- [x] 9. Reconnect and liveness in the driver, tested with fake timers: attempts at 1 s, 3 s, 7 s; give-up at 20 s; `hello` during reconnect; rescan and ghost after give-up; hang-up after three unanswered pings. _Requirements: 4.5 to 4.8, 8.1 to 8.6_
- [x] 10. Property 6, driver half: no handler is called after `Pad.close()` returns, in `tests/property/screen-connect.property.test.ts`. _Requirements: 7.8, 7.9_

## What a person sees

- [x] 11. Add `qr.ts` (`qrPath`, `squareInCircle`) with example tests in `tests/unit/screen-qr.test.ts`. _Requirements: 3.5_
  - [x] 11.1 Property 15: QR path covers exactly the dark modules
- [x] 12. Add `overlay.ts` and the overlay half of `kit/styles/kit.css`: planchette frame, QR in the window, room code, ghost button, linked glow and lift, reconnecting toast, gave-up state, reduced motion. No automated test (DOM). _Requirements: 3.1 to 3.9, 4.3 to 4.6, 4.8_
- [x] 13. Add `virtual-phone.ts` and the ghost phone half of `kit.css`: drawing, zones with key labels, display values, key and mouse listeners, frame loop, buzz, blur release. No automated test (DOM). _Requirements: 9.2 to 9.7, 9.9 to 9.11_

## Wrap-up

- [x] 14. Point `deps.ts` at the real `kit/src/gestures` and `kit/src/transport` and run every screen test against them. Done as part of task 1: the stand-ins written while those issues were open were deleted before the first commit. _Requirements: 1.5, 2.2_
- [x] 15. Final check: `npx tsc --noEmit` and the screen tests green; every property has a test with 200 runs or more; no `any` in exported types, no `@ts-ignore`, no `console.log`; no colour outside `tokens.css`; only owned files changed. _Requirements: 10.1 to 10.5_

## After the first browser run

- [x] 16. `connect()` again on a mount whose pad gave up closes that pad first (`retireGaveUp`). Tests in `tests/unit/screen-connect.test.ts`, with a second `connect()` after `close()`. _Requirements: 4.12, 7.8_
- [x] 17. Ghost phone: position from `--pl-ghost-right`, `--pl-ghost-bottom`, `--pl-ghost-left`, `--pl-ghost-top`; the hide control leaves a "Show the ghost phone" tab; zone labels 12 px or more, wrapping at a space or a hyphen (`longestPiece`, tested in `tests/unit/screen-virtual.test.ts`). _Requirements: 9.12, 9.13, 9.14_
- [x] 18. Overlay: no arrival animation, so the room code and the words are in the first paint; the QR module is fetched when the overlay is built. No automated test (DOM). _Requirements: 3.10_

## Round 2: look and feel (issue #45)

- [x] 19. Add `tests/unit/screen-css.test.ts`: `kit.css` uses only tokens, moves only transform and opacity, keeps motion inside the no-preference query, meets 8:1 on the notice plaque, and every round 1 class, `data-pl-*` attribute and `--pl-ghost-*` property is still there. _Requirements: 11.8, 11.15, 11.16_
- [x] 20. Copy for the steps, the loader, the QR failure and the reconnecting notice in `copy.ts`. Pure helpers `stepStates` (which step is done, current or waiting for each overlay state) and `hintsLeft` (which key hints are still unused), with unit tests. _Requirements: 11.1, 11.4, 11.13_
- [x] 21. Overlay: three steps, depth (light, fog, grain, vignette), loader in the window, QR failure line. _Requirements: 11.1, 11.2, 11.3, 11.7_
- [x] 22. Overlay: the connect moment inside 200 ms, the leave, the gave-up picture, button states, reduced motion instant. _Requirements: 11.4, 11.5, 11.6, 11.9, 11.14_
- [x] 23. Reconnecting notice as a solid plaque with the mark and the next step. _Requirements: 11.8_
- [x] 24. Ghost phone: bezel, speaker slit, screen glow, keys taught on the screen, pressed state, teach card that drops used hints. _Requirements: 11.10 to 11.13_
- [x] 25. Look at every state at 1280x720 in both apps, fix what is weak, save pictures. _Requirements: 3.6, 11.1 to 11.14_

## Final look pass (issue #70)

- [x] 26. `kit.css`: hide the on-screen key strip, raise the hide button, read-outs and zone labels to 16 px or more, drop uppercase on the hide button, drop the app name row in landscape, let a long status line wrap without overlap. _Requirements: 12.1 to 12.5_
- [x] 27. `kit.css`: keep the pairing address on one line. _Requirements: 12.6_
- [x] 28. Update `tests/unit/screen-css.test.ts` to pin the new floors, the hidden strip and the one-line address. _Requirements: 12.2, 12.3, 12.5, 12.6_
- [x] 29. Pictures at 1280x720: Last Ride title and race with the ghost phone, the pairing address, Clicker with the ghost phone. _Requirements: 12.1, 12.5_

## Issue #95: name the real motion

- [ ] 30. A pure `motionStep(gestures)` in `steps.ts` with its words in `copy.ts`; the pairing view carries the layout's motions; the overlay writes step 2 from it. Tests in `screen-steps.test.ts` and `screen-connect.test.ts`. _Requirements: 13.1, 13.2_
- [ ] 31. Pictures of the pairing card for wheel, remote and Blank in the Workshop, and for Last Ride and Clicker. _Requirements: 13.1_
