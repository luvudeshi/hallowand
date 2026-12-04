# Tasks: kit-screen

Requirements: `requirements.md`. Design: `design.md`. Work in order. After each task: tick it, run `npx tsc --noEmit` and the screen tests, commit with a message ending in `(#4)`.

## Ground work

- [x] 1. Add the adapter `kit/src/screen/deps.ts`. The transports (#2) and gestures (#3) reached `origin/main` before this task was committed, so the adapter points at the real `kit/src/gestures`, `kit/src/sensors` and `kit/src/transport` from the start and no stand-in is committed. _Requirements: 1.5_
- [x] 2. Add `copy.ts`, `emitter.ts` and `reconnect.ts` with example tests in `tests/unit/screen-emitter.test.ts`. _Requirements: 7.1, 7.2, 8.2, 8.3, 10.5_
  - [x] 2.1 Property 10: unsubscribe is exact. _Requirements: 7.1, 7.9_
  - [x] 2.2 Property 14: the retry schedule. _Requirements: 8.2, 8.3_

## Pure core

- [ ] 3. Add `pipeline.ts` (`freshPipeline`, `calibratePipeline`, `pipelineStep`) with example tests in `tests/unit/screen-pipeline.test.ts`. _Requirements: 5.3 to 5.7_
- [ ] 4. Add `session.ts` (`createSession`, `sessionStep`, `padStatus`) with one example test per row of the design's rule table in `tests/unit/screen-session.test.ts`. _Requirements: 4.1, 4.5 to 4.7, 4.9 to 4.11, 5.1, 5.2, 6.1 to 6.4, 7.3 to 7.9, 8.4, 8.5_
- [ ] 5. Property tests for the session in `tests/property/screen-session.property.test.ts`. _Requirements: 4.x, 5.x, 6.x, 7.x_
  - [ ] 5.1 Property 1: the session never throws
  - [ ] 5.2 Property 2: ranges
  - [ ] 5.3 Property 3: only named gestures
  - [ ] 5.4 Property 4: frames are never replayed
  - [ ] 5.5 Property 5: zones alternate and are released
  - [ ] 5.6 Property 6: silence after close (session half)
  - [ ] 5.7 Property 7: status changes are real
  - [ ] 5.8 Property 8: vibrate respects the cap
  - [ ] 5.9 Property 9: display is remembered and minimal

## Ghost phone (pure part)

- [ ] 6. Add `virtual-model.ts` (`ghostStep`, `ghostFrame`, `neutralGhostFrame`, `zoneForKey`, `ghostHints`) and `virtual-client.ts` (`joinGhost`) with example tests in `tests/unit/screen-virtual.test.ts`. _Requirements: 9.1, 9.3 to 9.6, 9.8, 9.10_
- [ ] 7. Property tests for the ghost phone in `tests/property/screen-virtual.property.test.ts`. _Requirements: 9.3, 9.4, 9.8_
  - [ ] 7.1 Property 11: ghost frames are consistent
  - [ ] 7.2 Property 12: the ghost phone steers the right way
  - [ ] 7.3 Property 13: the pointer follows the mouse

## Driver

- [ ] 8. Add `connect.ts` (`openPad`, `connect`, the headless UI) and export `connect` from `kit/src/index.ts`. Example tests in `tests/unit/screen-connect.test.ts` with a fake transport and `joinGhost` as the scripted phone: resolve, payloads, unsubscribe, close, out-of-order frames, vibrate cap, `unavailable-id`. _Requirements: 1.1 to 1.4, 2.1 to 2.5, 4.1, 4.2, 7.1 to 7.10_
- [ ] 9. Reconnect and liveness in the driver, tested with fake timers: attempts at 1 s, 3 s, 7 s; give-up at 20 s; `hello` during reconnect; rescan and ghost after give-up; hang-up after three unanswered pings. _Requirements: 4.5 to 4.8, 8.1 to 8.6_
- [ ] 10. Property 6, driver half: no handler is called after `Pad.close()` returns, in `tests/property/screen-connect.property.test.ts`. _Requirements: 7.8, 7.9_

## What a person sees

- [ ] 11. Add `qr.ts` (`qrPath`, `squareInCircle`) with example tests in `tests/unit/screen-qr.test.ts`. _Requirements: 3.5_
  - [ ] 11.1 Property 15: QR path covers exactly the dark modules
- [ ] 12. Add `overlay.ts` and the overlay half of `kit/styles/kit.css`: planchette frame, QR in the window, room code, ghost button, linked glow and lift, reconnecting toast, gave-up state, reduced motion. No automated test (DOM). _Requirements: 3.1 to 3.9, 4.3 to 4.6, 4.8_
- [ ] 13. Add `virtual-phone.ts` and the ghost phone half of `kit.css`: drawing, zones with key labels, display values, key and mouse listeners, frame loop, buzz, blur release. No automated test (DOM). _Requirements: 9.2 to 9.7, 9.9 to 9.11_

## Wrap-up

- [x] 14. Point `deps.ts` at the real `kit/src/gestures` and `kit/src/transport` and run every screen test against them. Done as part of task 1: the stand-ins written while those issues were open were deleted before the first commit. _Requirements: 1.5, 2.2_
- [ ] 15. Final check: `npx tsc --noEmit` and the screen tests green; every property has a test with 200 runs or more; no `any` in exported types, no `@ts-ignore`, no `console.log`; no colour outside `tokens.css`; only owned files changed. _Requirements: 10.1 to 10.5_
