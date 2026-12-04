# Design: kit-gestures

Implements `requirements.md`. Formulas and signs come from `.kiro/steering/sensors.md` and are not restated here except where a decision was needed.

## Overview

```
 PHONE                                                     SCREEN
 deviceorientation ─┐                                       MotionFrame (decoded, in order)
 devicemotion ──────┼─► readMotion ─► MotionFrame ─ wire ─►  │
                    │   (assemble: high-pass, throttle, seq)  ├─► calibrate()  ─► tilt/point state
 touch ─► (pad) ────┴──────────────────── ZoneTouch ─ wire ─►├─► tiltStep     ─► 'tilt'
                                                             ├─► pointStep    ─► 'point'
                                                             ├─► shakeStep    ─► 'shake'
                                                             └─► zoneStep     ─► 'zone'
```

Everything right of the wire is a pure function. The only DOM code is `sensors/read-motion.ts` and the global lookup in `sensors/permission.ts`. The screen-side `connect()` (another issue) owns the state objects, calls `calibrate()` on `recenter()` and on the first frame, and decides which recognisers run from `layout.gestures`.

## Module layout

```
kit/src/filters/
  clamp.ts        clamp
  angle.ts        wrap180, toRadians, toDegrees
  shape.ts        shape
  one-euro.ts     OneEuroState, OneEuroParams, oneEuroStep, smoothingToParams
  index.ts        barrel
kit/src/sensors/
  up-vector.ts    Vec3, upVector
  high-pass.ts    HighPassState, highPassStep
  throttle.ts     ThrottleState, throttleStep
  assemble.ts     AssemblerState, applyMotion, applyOrientation (pure frame builder)
  permission.ts   needsPermission, requestPermission
  read-motion.ts  readMotion (DOM glue: listeners, timers, performance.now)
  index.ts        barrel
kit/src/gestures/
  tilt.ts         TiltState, neutralTilt, tiltAngles, tiltStep
  point.ts        PointState, pointStep, freshPointState
  shake.ts        ShakeState, shakeStep
  calibrate.ts    Calibration, calibrate
  zones.ts        ZoneTouch, ZoneState, zoneStep, releaseAll
  index.ts        barrel
```

`kit/src/index.ts` is not owned by this issue and is not changed. These modules are internal to the kit; the screen-side and pad-side issues import them by relative path.

## Interfaces

### filters

```ts
export function clamp(v: number, lo: number, hi: number): number;

export function wrap180(deg: number): number;            // (−180, 180]
export function toRadians(deg: number): number;
export function toDegrees(rad: number): number;

/** Dead zone, rescale, clamp. Odd, bounded by ±1, non-decreasing. */
export function shape(angle: number, deadDeg: number, maxDeg: number): number;

export interface OneEuroParams { minCutoff: number; beta: number; dCutoff: number } // Hz, Hz·s, Hz
export interface OneEuroState {
  readonly x: number;      // last output
  readonly dx: number;     // filtered derivative, units per second
  readonly t: number;      // time of last sample, ms
}
export function oneEuroStep(
  state: OneEuroState | null, x: number, t: number, params: OneEuroParams | null,
): [OneEuroState, number];                               // params null = pass through
export function smoothingToParams(smoothing: number): OneEuroParams | null;
```

`shape` decision: the sensors doc says "dead zone, divide by `steerMaxDeg`, clamp". `tech.md` says `steerMaxDeg` is "the angle that maps to steer = ±1". Dividing the raw angle by `steerMaxDeg` after a hard dead zone leaves a 0.05 jump at the dead-zone edge. Subtracting the dead zone first would make ±1 unreachable at `steerMaxDeg`. To satisfy both the doc and the contract comment, `shape` is

```
a = |angle|
a ≤ dead           → 0
dead < a < max     → sign · (a − dead) / (max − dead)
a ≥ max            → sign
```

which is continuous, reaches ±1 exactly at `steerMaxDeg`, and keeps every required property. If `max ≤ dead` the middle band is empty.

One-euro: `alpha(cutoff, dtSec) = 1 / (1 + 1 / (2π·cutoff·dtSec))`. Step: `dt = max((t − state.t)/1000, 0.001)`; `dxRaw = (x − state.x)/dt`; `dx = lerp(state.dx, dxRaw, alpha(dCutoff, dt))`; `cutoff = minCutoff + beta·|dx|`; `y = state.x + alpha(cutoff, dt)·(x − state.x)`; then `y` is clamped to `[min(state.x, x), max(state.x, x)]`. Because `alpha ∈ (0, 1)`, `y` is a convex combination, so by induction it stays within the range of all inputs; the final clamp only removes rounding error.

`smoothingToParams(s)`: `s ≤ 0` → `null` (pass through). Otherwise with `s` clamped to ≤ 1: `minCutoff = 0.5 · 20^(1 − s)` Hz (so 10 Hz at 0⁺, about 2.2 Hz at 0.5, 0.5 Hz at 1), `beta = 4 · (1 − s)`, `dCutoff = 1`. These numbers are starting values chosen on paper and must be tuned on a real phone (see "Open items").

### sensors

```ts
export type Vec3 = [number, number, number];
export function upVector(betaDeg: number, gammaDeg: number): Vec3;

export interface HighPassState { readonly g: Vec3; readonly t: number }   // g = slow gravity estimate
export function highPassStep(
  state: HighPassState | null, v: Vec3, t: number, tauMs?: number,        // tauMs default 200
): [HighPassState, Vec3];
// alpha = dt/(tau+dt), dt = max(t − state.t, 0); g += alpha·(v − g); out = v − g. First sample → zero vector.

export interface ThrottleState { readonly due: number | null }
export function throttleStep(state: ThrottleState, t: number, intervalMs: number): [ThrottleState, boolean];
// due null → emit. t < due − interval → clock went backwards → emit and resync. t < due → skip.
// else emit; due = (t − due > interval) ? t + interval : due + interval.

export interface Vec3Reading { x: number | null; y: number | null; z: number | null }
export interface MotionSample {
  t: number;
  acceleration: Vec3Reading | null;
  accelerationIncludingGravity: Vec3Reading | null;
}
export interface OrientationSample {
  t: number; alpha: number | null; beta: number | null; gamma: number | null;
}
export interface AssemblerState {
  readonly seq: number;                    // next seq to use
  readonly accel: Vec3;                    // latest gravity-free acceleration, or magnitude form
  readonly accelT: number | null;          // time of that sample; older than ACCEL_STALE_MS → reported as zeros
  readonly highPass: HighPassState | null;
  readonly throttle: ThrottleState;
}
export const FRAME_INTERVAL_MS: number;    // 1000 / 60
export const ACCEL_STALE_MS: number;       // 250
export function initialAssembler(): AssemblerState;
export function applyMotion(state: AssemblerState, s: MotionSample): AssemblerState;
export function applyOrientation(state: AssemblerState, s: OrientationSample): [AssemblerState, MotionFrame | null];

export type PermissionResult = 'granted' | 'denied';
export interface PermissionEnv {
  DeviceOrientationEvent?: { requestPermission?: () => Promise<string> };
  DeviceMotionEvent?: { requestPermission?: () => Promise<string> };
}
export function needsPermission(env?: PermissionEnv): boolean;           // default env = globalThis
export function requestPermission(env?: PermissionEnv): Promise<PermissionResult>;

export interface ReadMotionOptions {
  target?: Pick<Window, 'addEventListener' | 'removeEventListener'>;     // default window
  now?: () => number;                                                    // default performance.now
  unavailableAfterMs?: number;                                           // default 2000
  onUnavailable?: () => void;
}
export function readMotion(onFrame: (frame: MotionFrame) => void, options?: ReadMotionOptions): () => void;
```

`readMotion` returns its stop function. Frames are produced from orientation events (the pose is the primary signal); the latest acceleration is attached. A frame is dropped by the throttle without consuming a `seq`, so `seq` has no gaps from throttling. Gaps from the unreliable channel are the receiver's concern.

### gestures

```ts
export interface TiltState {
  readonly r: Vec3;              // device axis pointing to the user's right in the neutral pose
  readonly steerZero: number;    // degrees
  readonly pitchZero: number;    // degrees
}
export function neutralTilt(layout: Pick<PadLayout, 'orientation'>): TiltState;
export function tiltAngles(up: Vec3, r: Vec3): { steer: number; pitch: number };   // degrees, un-zeroed
export function tiltStep(state: TiltState, frame: MotionFrame, tuning: Tuning): [TiltState, PadEvents['tilt'] | null];

export interface PointState {
  readonly zero: { readonly alpha: number; readonly beta: number } | null;   // null → zero on first frame
  readonly fx: OneEuroState | null;
  readonly fy: OneEuroState | null;
}
export function freshPointState(): PointState;
export function pointStep(state: PointState, frame: MotionFrame, tuning: Tuning): [PointState, PadEvents['point'] | null];

export interface ShakeState { readonly lastT: number | null }
export function shakeStep(state: ShakeState, frame: MotionFrame, tuning: Tuning): [ShakeState, PadEvents['shake'] | null];

export interface Calibration { tilt: TiltState; point: PointState }
export function calibrate(frame: MotionFrame, layout: Pick<PadLayout, 'orientation'>): Calibration;

export type ZoneTouch =
  | { phase: 'down'; pointer: number; zone: string; t: number }
  | { phase: 'move'; pointer: number; inside: boolean; t: number }
  | { phase: 'up' | 'cancel'; pointer: number; t: number };
export interface ZoneState {
  readonly touches: Readonly<Record<string, { zone: string; downT: number; left: boolean }>>;  // key = pointer id
}
export const TAP_MAX_MS = 250;
export function emptyZoneState(): ZoneState;
export function zoneStep(state: ZoneState, touch: ZoneTouch, zones: readonly ZoneSpec[]): [ZoneState, PadEvents['zone'][]];
export function releaseAll(state: ZoneState, zones: readonly ZoneSpec[], t: number): [ZoneState, PadEvents['zone'][]];
```

All recognisers skip frames with non-finite inputs (no event, state unchanged), so a bad frame from a phone cannot produce `NaN` on screen.

Tilt state never changes in `tiltStep`; it is in the signature so all recognisers share one shape and `calibrate` is the only writer.

### Decisions

1. **Mode-aware zones.** `hold` zones emit `down`/`up`; `tap` zones emit only `tap`. The contract lists three phases and two modes; this is the reading that gives each mode one clear meaning. If the pad issue wants raw down/up for tap zones too (for instant visual feedback), that stays on the phone and needs no event.
2. **Held zones are reference-counted.** Two fingers on one hold zone give one `down` and one `up`, so gas cannot stick on.
3. **Leaving a zone only cancels a tap.** A hold continues until `up` or `cancel`.
4. **Tilt is not smoothed.** `sensors.md` specifies a filter only for point. `tuning.smoothing` therefore affects point only.
5. **Point zeros itself on the first frame** when no calibration was supplied, so `connect()` does not need a frame to build a state before the first frame arrives.
6. **Tilt axis before calibration** for landscape defaults to `(0, −1, 0)`. Zero offsets before calibration are 0, which is an upright pose (`up[2] = 0` gives pitch angle 0). A phone held flat has `up[2] = 1`, pitch angle 90°, and reads full pitch until `calibrate()` is called. Apps that hold the phone flat must calibrate on the first frame.
   Also by the `sensors.md` formula, `pitchAngle = asin(up[2])` is the lean of the screen from level in any direction, so rolling a flat phone by 20° also moves pitch by −20°. Pitch is not independent of steer at large roll. The formula is kept as written.
7. **Fallback acceleration** is reported as a magnitude in `ax` with `ay = az = 0`, as `sensors.md` says to use only the magnitude. The shake recogniser reads the vector magnitude so both paths work.
8. **Exact antipode.** `wrap180` maps exactly 180° to 180° and −180° to 180°, so a phone pointed straight backwards is a single well-defined value. The periodicity property excludes inputs within 1e-6° of the antipode, where one ulp of rounding can pick the other end of the interval.

## Correctness properties

Each property is a fast-check test with `numRuns ≥ 200` in `tests/property/`, named in a comment as `// Property N (kit-gestures R.C): …`.

| # | Property | Validates |
|---|---|---|
| 1 | `clamp(v, lo, hi)` is within `[lo, hi]` and equals `v` when `v` is already inside, for `lo ≤ hi`. | 1.1 |
| 2 | `wrap180(a)` is within (−180, 180] and `wrap180(a + 360k)` equals `wrap180(a)` within 1e-6, for integer `k`, excluding results within 1e-6° of ±180. | 1.2 |
| 3 | `shape(a, d, m)` is within −1..1 for finite `a`, `0 ≤ d`, `d < m`. | 1.4 |
| 4 | `shape(−a) = −shape(a)`. | 1.5 |
| 5 | `a ≤ b` implies `shape(a) ≤ shape(b)`. | 1.6 |
| 6 | `shape(a) = 0` for `|a| ≤ d`, and `|shape(a)| = 1` for `|a| ≥ m`. | 1.3, 1.7 |
| 7 | One-euro output after each sample lies within `[min, max]` of all inputs so far, for any non-decreasing or arbitrary timestamps and any `smoothing` in 0..1. | 1.11, 1.13 |
| 8 | With `smoothing = 0` the one-euro output equals the input, and the first output always equals the first input. | 1.10, 1.12 |
| 9 | `upVector(β, γ)` has length 1 within 1e-9. | 2.2 |
| 10 | `tiltStep` returns `steer` and `pitch` within −1..1 for any finite frame, any calibration, any tuning in range. | 4.4 |
| 11 | Steer is odd about the zero: for a pose calibrated at roll `γ0`, frames at `γ0 + d` and `γ0 − d` give outputs that sum to 0 within 1e-9. | 4.5 |
| 12 | Steer is non-decreasing as the right side goes lower, in portrait (increasing `γ`) and in both landscape directions (`β` in the direction that lowers the right side). | 4.6 |
| 13 | Steer is exactly 0 when the steer angle is within `steerDeadDeg` of the zero. | 4.7 |
| 14 | `pointStep` returns `x, y` within 0..1 for any finite frame and tuning, from any state, over a sequence of frames. | 5.5 |
| 15 | After `calibrate(frame, layout)`, `pointStep` on that same frame returns exactly (0.5, 0.5) with `onScreen = true`. | 3.7, 5.2 |
| 16 | Pointing further right never decreases `x`: from the same state, a frame with smaller `alpha` (by at most 180° from zero) never gives smaller `x`. | 5.7 |
| 17 | `alpha` and `alpha + 360k` give the same point within 1e-9 (excluding the antipode). | 5.8 |
| 18 | Changing `gamma` (with `up` recomputed, and with `up` and the acceleration fields altered) does not change the point. | 5.9 |
| 19 | `onScreen` equals the in-range test on the unclamped coordinates. | 5.3 |
| 20 | Shake events from any frame sequence with non-decreasing `t` are at least 400 ms apart, and each `strength` is within (0, 1]. | 6.2, 6.3, 6.6 |
| 21 | Shake emits no event and keeps its state for any frame with `|a| ≤ threshold`. | 6.5 |
| 22 | Zone: a tap is emitted for a `tap` zone if and only if the pointer was released at most 250 ms after going down, never left the zone, and was not cancelled. | 7.5, 7.6 |
| 23 | Zone: after any sequence of touches followed by `releaseAll`, `down` and `up` counts are equal for every `hold` zone, and the state is empty. | 7.4, 7.9, 7.10 |
| 24 | Zone: `tap` zones never emit `down` or `up`; `hold` zones never emit `tap`. | 7.7 |
| 25 | Throttle: for any strictly increasing timestamps with interval `I`, the emitted times `e` satisfy `e[j] − e[0] ≥ j·I`, and for any `i < j`, `e[j] − e[i] ≥ (j − i − 1)·I`. So a span of `D` ms from the first frame holds at most `floor(D / I) + 1` frames, and any span at most `floor(D / I) + 2`. | 8.10 |
| 26 | Assembler: emitted frames have `seq` 0, 1, 2, … with no gaps, and `up` equals `upVector(beta, gamma)`. | 8.5, 8.6 |
| 27 | High-pass: for a constant input, the output magnitude after enough steps is below 1e-6. | 8.14 |
| 28 | `calibrate` picks `r` from the sign of `up[0]` for landscape, and `(1,0,0)` for portrait. | 3.2–3.5 |

Examples (not properties): the sensors.md "Checks" for `upVector`; the three poses in the `r` table; a recorded shake; permission paths with fake globals; assembler fallback path with null `acceleration`.

## Error handling

| Situation | Behaviour |
|---|---|
| Non-finite frame field | Recogniser returns unchanged state, `null` event. |
| Zone touch for unknown pointer or zone | Ignored, state unchanged. |
| Permission API throws or rejects | `requestPermission()` resolves `'denied'`. |
| `devicemotion` stalls | Acceleration older than 250 ms is reported as zeros (R8.9). |
| No orientation data | `onUnavailable` called once after the timeout. The pad issue shows the "This phone keeps its secrets" message. |
| Timestamps repeat or go backwards | One-euro uses 1 ms; shake treats cooldown as elapsed; throttle resyncs. |

## Testing strategy

- Pure modules: example tests in `tests/unit/{filters,sensors,gestures}*.test.ts`, properties in `tests/property/{filters,sensors,gestures}*.property.test.ts`. Node environment, no DOM, no timers.
- `permission` and `assemble` are tested with fake env and sample objects. `read-motion.ts` is tested in Node with `EventTarget` as the target and vitest fake timers (listener teardown, throttle, fallback, `onUnavailable`). It has not run against a real browser event source; that is covered by the real-phone checks below.
- Frame builders for tests compute `up` with `upVector` so tests cannot drift from the formula.

## Open items (need a real phone)

The sign checks at the end of `sensors.md` (rotating clockwise steers right in both landscape directions; pointing right moves the dot right; pointing up moves it up) cannot be run here. The tests prove the code matches the doc, not that the doc matches a phone. The `smoothingToParams` constants are also untested on hardware.
