# Tasks: kit-gestures

Work in order. After each task: tick it, run `npm run typecheck` and `npm test`, commit with a message ending `(#3)`. Property tests are separate tasks. Requirement numbers refer to `requirements.md`; property numbers to `design.md`.

## Filters

- [x] 1. Add `clamp`, `wrap180`, `toRadians`, `toDegrees` and `shape` in `kit/src/filters/` with example tests in `tests/unit/filters.test.ts`. _Requirements: 1.1, 1.2, 1.3, 1.7, 1.8_
- [x] 2. Property tests for `clamp`, `wrap180` and `shape` in `tests/property/filters.property.test.ts`. _Properties 1–6; requirements 1.1–1.8_
- [x] 3. Add the one-euro filter (`oneEuroStep`, `smoothingToParams`) with example tests (first sample, pass-through at smoothing 0, repeated timestamp, cutoff monotonic in smoothing). _Requirements: 1.9, 1.10, 1.12, 1.13, 1.14_
- [x] 4. Property tests for the one-euro filter in `tests/property/filters.property.test.ts`. _Properties 7–8; requirements 1.10–1.13_

## Sensors (pure)

- [x] 5. Add `upVector` in `kit/src/sensors/up-vector.ts` with the `sensors.md` pose checks as example tests in `tests/unit/sensors.test.ts`. _Requirements: 2.1, 2.3, 2.4, 2.5_
- [x] 6. Property test: `upVector` has unit length. _Property 9; requirement 2.2_
- [x] 7. Add `highPassStep` and `throttleStep` with example tests. _Requirements: 8.8, 8.10, 8.14_
- [x] 8. Add the frame assembler (`initialAssembler`, `applyMotion`, `applyOrientation`) with example tests for the `acceleration` path, the null fallback path, null `alpha`, null `beta`/`gamma`, and `seq`. _Requirements: 8.5–8.9, 8.11_
- [x] 9. Property tests for throttle, assembler `seq`/`up`, and high-pass convergence in `tests/property/sensors.property.test.ts`. _Properties 25–27; requirements 8.5, 8.6, 8.10, 8.14_

## Gestures (pure)

- [x] 10. Add `tilt.ts` (`TiltState`, `neutralTilt`, `tiltAngles`, `tiltStep`) with example tests for the three poses in the `r` table. _Requirements: 4.1, 4.2, 4.3, 4.8, 4.9, 4.10_
- [x] 11. Add `point.ts` (`PointState`, `freshPointState`, `pointStep`) with example tests (centre, right, up, off-screen, bad frame, first-frame zeroing, smoothing 0 versus 0.5). _Requirements: 5.1–5.6, 5.10_
- [x] 12. Add `calibrate.ts` with example tests for the four `up[0]` cases and for point zeros and empty filters. _Requirements: 3.1–3.8_
- [x] 13. Property tests for tilt and calibrate in `tests/property/gestures.property.test.ts`. _Properties 10–13, 28; requirements 3.2–3.5, 4.4–4.7_
- [x] 14. Property tests for point in `tests/property/gestures.property.test.ts`. _Properties 14–19; requirements 3.7, 5.2, 5.3, 5.5, 5.7–5.9_
- [x] 15. Add `shake.ts` with example tests (below threshold, one shake, cooldown, clock restart, bad frame). _Requirements: 6.1–6.7_
- [x] 16. Property tests for shake. _Properties 20–21; requirements 6.2, 6.3, 6.5, 6.6_
- [x] 17. Add `zones.ts` (`zoneStep`, `releaseAll`, `emptyZoneState`, `TAP_MAX_MS`) with example tests (tap, slow press, left zone, cancel, hold, two fingers, duplicate down, unknown ids). _Requirements: 7.1–7.9_
- [x] 18. Property tests for zones. _Properties 22–24; requirements 7.4–7.10_

## Phone-side glue

- [x] 19. Add `permission.ts` (`needsPermission`, `requestPermission`) with example tests using fake environments (iOS-like, Android-like, one rejects, one throws synchronously, only one API present). _Requirements: 8.1–8.4_
- [x] 20. Add `read-motion.ts` (`readMotion`) using the assembler, with `onUnavailable` and full teardown. Tested in Node with `EventTarget` and fake timers. _Requirements: 8.5–8.13, 9.2_

## Wrap-up

- [x] 21. Add barrel `index.ts` files in `filters/`, `sensors/` and `gestures/`; check no file in the three folders imports outside `kit/src/types.ts` and these folders, uses `any`, `@ts-ignore` or `console`. _Requirements: 9.1–9.4_
- [x] 22. Final check: every property in `design.md` has a test with `numRuns ≥ 200`; `npm run typecheck` and `npm test` green. _Requirements: 9.5, 9.6_
