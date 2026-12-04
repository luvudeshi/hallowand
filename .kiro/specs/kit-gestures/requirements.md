# Requirements: kit-gestures

Turns phone motion into `tilt`, `point`, `shake` and `zone` events. Covers sensor reading on the phone, the numeric filters, and the pure recognisers that run on the screen. Source of truth for formulas and signs: `.kiro/steering/sensors.md`. Public types: `.kiro/steering/tech.md` and `kit/src/types.ts`.

Owned folders: `kit/src/sensors/`, `kit/src/filters/`, `kit/src/gestures/`.

## Glossary

- **Frame**: a `MotionFrame` (`kit/src/types.ts`).
- **Recogniser**: a pure function `(state, frame, tuning) → [state, event | null]`.
- **Calibration**: the neutral pose stored by `calibrate()`; `Pad.recenter()` is built on it.
- **Steer angle / pitch angle**: the angles defined in `sensors.md` under "Tilt", in degrees.
- **Dead zone**: the range of angles around the neutral pose that maps to exactly 0.

## Requirement 1: Numeric helpers and filters

**User story:** As a recogniser author, I want small, total, side-effect-free numeric helpers, so that I can property-test the gestures built on them.

1. The `clamp(v, lo, hi)` function SHALL return `lo` when `v < lo`, `hi` when `v > hi`, and `v` otherwise.
2. The `wrap180(deg)` function SHALL return an angle equivalent to `deg` modulo 360 within the half-open range (−180, 180].
3. The `shape(angle, deadDeg, maxDeg)` function SHALL return 0 WHEN `|angle| ≤ deadDeg`.
4. The `shape` function SHALL return a value within −1..1 for every finite input.
5. The `shape` function SHALL be odd: `shape(−a) = −shape(a)`.
6. The `shape` function SHALL be non-decreasing in `angle`.
7. WHEN `|angle| ≥ maxDeg`, the `shape` function SHALL return `sign(angle)`, and between `deadDeg` and `maxDeg` it SHALL rise linearly from 0 to 1 in magnitude.
8. IF `maxDeg ≤ deadDeg`, THEN the `shape` function SHALL return 0 inside the dead zone and `sign(angle)` outside it.
9. The one-euro filter SHALL be a pure step function `(state, x, t, params) → [state, y]` with no hidden state.
10. WHEN the filter receives its first sample, it SHALL return that sample unchanged.
11. The filter output SHALL always lie between the minimum and maximum of all inputs it has received since its state was created.
12. WHEN `smoothing` is 0 or less, `smoothingToParams` SHALL return `null`, and the filter given `null` parameters SHALL return each input unchanged.
13. IF a sample arrives with a timestamp not greater than the previous one, THEN the filter SHALL treat the elapsed time as 1 ms instead of dividing by zero or a negative number.
14. WHERE `smoothing` increases, `smoothingToParams` SHALL not raise the minimum cutoff frequency.

## Requirement 2: The up vector

**User story:** As a sensor author, I want one function that turns `beta` and `gamma` into the up vector, so that orientation is the same on iOS and Android.

1. The `upVector(beta, gamma)` function SHALL return `(−cos β·sin γ, sin β, cos β·cos γ)` with angles given in degrees.
2. The returned vector SHALL have length 1 within floating-point error.
3. WHEN `beta = 0` and `gamma = 0`, THEN the vector SHALL be (0, 0, 1) (flat, face up).
4. WHEN `beta = 90` and `gamma = 0`, THEN the vector SHALL be (0, 1, 0) (upright portrait).
5. The `upVector` function SHALL NOT read any acceleration value.

## Requirement 3: Calibration (`recenter`)

**User story:** As a player or presenter, I want to press recenter and have my current pose become neutral, so that I do not have to hold the phone at a specific angle.

1. The `calibrate(frame, layout)` function SHALL return a fresh tilt state and a fresh point state computed from `frame`.
2. WHEN `layout.orientation` is `portrait`, THEN `calibrate` SHALL use the right axis r = (1, 0, 0).
3. WHEN `layout.orientation` is `landscape` and `frame.up[0] > 0`, THEN `calibrate` SHALL use r = (0, −1, 0).
4. WHEN `layout.orientation` is `landscape` and `frame.up[0] < 0`, THEN `calibrate` SHALL use r = (0, 1, 0).
5. WHEN `layout.orientation` is `landscape` and `frame.up[0] = 0`, THEN `calibrate` SHALL use r = (0, −1, 0).
6. The calibrated tilt state SHALL store the frame's steer angle and pitch angle as the zeros.
7. The calibrated point state SHALL store the frame's `alpha` and `beta` as the zeros and SHALL carry empty smoothing filters, so that the next point output is exactly (0.5, 0.5) for that pose.
8. The `neutralTilt(layout)` function SHALL return a tilt state with both zeros at 0 and the axis chosen as in 2 to 5 for `up[0] = 0`, for use before the first frame arrives.
9. IF the frame has a non-finite `up` component, THEN `calibrate` SHALL return the neutral tilt state for the layout. IF `alpha` or `beta` is non-finite, THEN it SHALL return a fresh point state. Zero offsets are never `NaN`.

## Requirement 4: Tilt recogniser

**User story:** As an app developer, I want `steer` and `pitch` in −1..1 that behave the same however the phone is held, so that a steering wheel and a tilted tray both work.

1. WHEN given a frame with finite fields, the tilt recogniser SHALL return a `tilt` event `{ steer, pitch, t }` with `t = frame.t`.
2. The tilt recogniser SHALL compute `steerAngle = −asin(clamp(up·r, −1, 1))` and `pitchAngle = asin(clamp(up[2], −1, 1))`, in degrees, from `frame.up` and the state's axis r.
3. The tilt recogniser SHALL compute `steer = shape(steerAngle − steerZero, steerDeadDeg, steerMaxDeg)` and `pitch = shape(pitchAngle − pitchZero, steerDeadDeg, steerMaxDeg)`.
4. The `steer` value SHALL always be within −1..1.
5. The `steer` value SHALL be odd about the zero: mirroring the angle about the zero negates the output.
6. The `steer` value SHALL be non-decreasing as the right side of the device goes lower.
7. WHILE the steer angle is within `steerDeadDeg` of the zero, `steer` SHALL be exactly 0.
8. The tilt recogniser SHALL NOT smooth its output.
9. IF a frame has a non-finite `up` component, THEN the recogniser SHALL return the unchanged state and no event.
10. The tilt recogniser SHALL NOT change its state.

## Requirement 5: Point recogniser

**User story:** As a presenter, I want the dot on screen to follow where I aim the phone, and to ignore how I roll my wrist.

1. WHEN given a frame with finite fields, the point recogniser SHALL return a `point` event `{ x, y, onScreen, t }` with `t = frame.t`.
2. The point recogniser SHALL compute `dYaw = wrap180(alpha − alphaZero)` and `dPitch = beta − betaZero`, then `x = 0.5 − dYaw / (2·pointYawDeg)` and `y = 0.5 − dPitch / (2·pointPitchDeg)`.
3. The point recogniser SHALL set `onScreen` from the unclamped, unsmoothed `x` and `y`: true if and only if `0 ≤ x ≤ 1` and `0 ≤ y ≤ 1`.
4. The point recogniser SHALL clamp `x` and `y` to 0..1 and then smooth each with the one-euro filter using `smoothingToParams(tuning.smoothing)`.
5. The event `x` and `y` SHALL always be within 0..1.
6. WHEN the state has no zero yet (state created without calibration), the recogniser SHALL take the current frame's `alpha` and `beta` as the zeros, so the first dot is at (0.5, 0.5).
7. WHEN the phone points further right (smaller `alpha`), `x` SHALL NOT decrease, given the same state and frame time.
8. WHEN two frames' `alpha` values differ by a multiple of 360°, the recogniser SHALL return the same point for both.
9. The point result SHALL NOT depend on `gamma`, `up` or the acceleration fields.
10. IF a frame has a non-finite `alpha`, `beta` or `t`, or the tuning yields a non-finite coordinate (for example a zero-width cone), THEN the recogniser SHALL return the unchanged state and no event.

## Requirement 6: Shake recogniser

**User story:** As an app developer, I want one `shake` event per shake, so that I do not have to debounce.

1. The shake recogniser SHALL compute `|a| = sqrt(ax² + ay² + az²)` and `strength = clamp((|a| − shakeThreshold) / shakeThreshold, 0, 1)`.
2. WHEN `strength > 0` and no shake was emitted in the previous 400 ms (by frame time), the recogniser SHALL return a `shake` event `{ strength, t }` and record `t`.
3. WHILE less than 400 ms of frame time has passed since the last emitted shake, the recogniser SHALL return no event.
4. IF `frame.t` is earlier than the recorded time of the last shake (the phone clock restarted), THEN the recogniser SHALL treat the cooldown as elapsed.
5. WHEN `|a| ≤ shakeThreshold`, the recogniser SHALL return no event and SHALL NOT change its state.
6. The event `strength` SHALL be within (0, 1].
7. IF an acceleration field is non-finite, THEN the recogniser SHALL return the unchanged state and no event.

## Requirement 7: Zone events

**User story:** As an app developer, I want clean `down`, `up` and `tap` events per zone, and I never want a gas pedal stuck on.

1. The zone helper SHALL be a pure function `(state, touch, zones) → [state, events]` over touch phases `down`, `move`, `up` and `cancel`, each carrying a pointer id and a time.
2. The zone helper SHALL track each pointer from its `down` to its `up` or `cancel`, and SHALL ignore touches for unknown pointers and for unknown zone ids.
3. WHEN a pointer goes down on a `hold` zone that no other pointer is holding, the helper SHALL emit `{ id, phase: 'down', t }`.
4. WHEN the last pointer holding a `hold` zone goes up or is cancelled, the helper SHALL emit `{ id, phase: 'up', t }`.
5. WHEN a pointer goes up on a `tap` zone no more than 250 ms after it went down, and it was never reported outside the zone in between, the helper SHALL emit `{ id, phase: 'tap', t }`.
6. IF a pointer on a `tap` zone is held longer than 250 ms, or leaves the zone, or is cancelled, THEN the helper SHALL emit no event for it.
7. The helper SHALL NOT emit `tap` for `hold` zones and SHALL NOT emit `down` or `up` for `tap` zones.
8. A second `down` for a pointer that is already tracked SHALL be ignored.
9. The `releaseAll(state, t)` function SHALL emit `up` once for every `hold` zone that is currently held and return an empty state.
10. After any sequence of touches followed by `releaseAll`, the number of `down` events SHALL equal the number of `up` events for each zone.

## Requirement 8: Phone-side motion reading

**User story:** As a phone user, I want one tap to start motion, and I want it to work on iOS and Android.

1. The `needsPermission()` function SHALL return true if and only if `DeviceOrientationEvent.requestPermission` or `DeviceMotionEvent.requestPermission` is a function, detected by feature test and never by user-agent.
2. The `requestPermission()` function SHALL start the available permission requests in the same call, before awaiting any of them, and resolve `'granted'` only if every one resolves `'granted'`.
3. IF a permission request rejects or resolves anything other than `'granted'`, THEN `requestPermission()` SHALL resolve `'denied'` and SHALL NOT reject.
4. WHEN no permission function exists, `requestPermission()` SHALL resolve `'granted'`.
5. WHEN `readMotion(onFrame)` is running, it SHALL emit `MotionFrame`s whose `seq` increases by exactly 1 per emitted frame, starting at 0.
6. The emitted `up` SHALL be `upVector(beta, gamma)` and SHALL NOT be derived from acceleration.
7. WHEN `event.acceleration` has three finite components, `readMotion` SHALL use them as `ax`, `ay`, `az`.
8. WHEN `event.acceleration` is null or has a null component, `readMotion` SHALL pass `accelerationIncludingGravity` through a high-pass filter and report only its magnitude as `ax`, with `ay = 0` and `az = 0`.
9. WHILE no acceleration data has arrived, or the latest acceleration sample is more than 250 ms older than the orientation sample being emitted, `readMotion` SHALL report `ax = ay = az = 0`, so that a stalled `devicemotion` stream cannot repeat an old spike as endless shakes.
10. `readMotion` SHALL emit at most 60 frames per second on average: for strictly increasing timestamps, at most `floor(D / (1000/60)) + 1` frames in any span of D ms that starts at the first frame, and at most `floor(D / (1000/60)) + 2` in any span (the extra one is a late frame followed closely by the next scheduled one). It SHALL tolerate timing jitter without halving the rate.
11. IF an orientation event has a null or non-finite `beta` or `gamma`, THEN `readMotion` SHALL skip it. A null `alpha` SHALL be read as 0.
12. IF no usable orientation event has arrived within the unavailable timeout (default 2000 ms), THEN `readMotion` SHALL call `onUnavailable` once.
13. The function returned by `readMotion` SHALL remove every listener and timer it added.
14. A constant acceleration input to the high-pass filter SHALL produce an output that converges to zero magnitude.

## Requirement 9: Module boundaries and quality

1. The modules `filters/*`, `gestures/*`, `sensors/up-vector.ts`, `sensors/high-pass.ts`, `sensors/throttle.ts` and `sensors/assemble.ts` SHALL import nothing from the DOM, from `window`/`document`, or from timers, and SHALL run in Node.
2. The DOM-touching code SHALL be limited to `sensors/read-motion.ts` and the default environment lookup in `sensors/permission.ts`.
3. Code in `sensors/`, `filters/` and `gestures/` SHALL import only from `kit/src/types.ts` and from each other, never from `apps/`, `site/` or other kit folders.
4. The code SHALL use no `any`, no `@ts-ignore`, and no console output.
5. Every property listed in `design.md` SHALL have a property test with at least 200 runs, named after the property and citing the requirement.
6. `npm run typecheck` and `npm test` SHALL pass.
