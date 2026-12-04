---
inclusion: always
---

# Sensor conventions

Phones disagree with each other. This document is the single source of truth for how Planchette reads motion. If code and this document disagree, fix the code or change this document first.

## What we read

| Source | Fields | Used for |
|---|---|---|
| `deviceorientation` | `alpha`, `beta`, `gamma` (degrees) | orientation, the `up` vector, pointing |
| `devicemotion` | `acceleration` (gravity removed), fallback `accelerationIncludingGravity` | shake |

## Platform differences we must absorb in `kit/src/sensors/`

1. **iPhone needs a tap.** `DeviceOrientationEvent.requestPermission()` and `DeviceMotionEvent.requestPermission()` exist only on iOS and must be called from a user gesture. Android has no such function. Feature-detect; never sniff the user agent for this.
2. **Acceleration signs are opposite.** iOS reports `accelerationIncludingGravity` with the opposite sign to Android. Therefore **never derive orientation from acceleration.** Derive `up` from `beta`/`gamma`, which agree across platforms.
3. **`acceleration` can be null** on some devices. Fall back to `accelerationIncludingGravity` passed through a high-pass filter, and use only its magnitude (magnitude is sign-safe).
4. **`alpha` is relative**, not compass north, on iOS and on Chrome for Android. Never treat it as a heading. Always work with differences from a calibrated zero.
5. **No vibration on iOS.** `navigator.vibrate` is missing. `Pad.vibrate` must be a silent no-op there, and the `hello` message reports `caps.vibrate`.
6. **Screens sleep.** Request a screen wake lock on the phone page; re-request when the page becomes visible again.
7. **Rotation lock.** The phone may stay in portrait rendering while held sideways. For `landscape` layouts the pad page rotates its own root with CSS so it reads upright, choosing the direction from the sign of `up[0]`.
8. All sensor events need a secure context (HTTPS).

## The `up` vector

`up` is the unit vector pointing away from the ground, expressed in device coordinates (x = right edge of the screen in portrait, y = top edge, z = out of the screen). With β = beta and γ = gamma in radians:

```
up = ( -cos β · sin γ ,  sin β ,  cos β · cos γ )
```

Checks: flat on a table face up → (0, 0, 1). Upright portrait → (0, 1, 0). The formula is continuous across the γ = ±90° flip.

## Tilt (`steer`, `pitch`)

Let **r** be the device axis that points to the user's right in the neutral pose:

| Pose | r |
|---|---|
| portrait | (1, 0, 0) |
| landscape, top edge to the user's left (`up[0] > 0` at calibration) | (0, −1, 0) |
| landscape, top edge to the user's right (`up[0] < 0` at calibration) | (0, 1, 0) |

```
steerAngle = −asin( clamp(up · r, −1, 1) )          // degrees; + = right side lower = steer right
pitchAngle =  asin( clamp(up[2], −1, 1) )           // degrees; + = screen faces more upward
steer = shape( steerAngle − steerZero )             // dead zone, divide by steerMaxDeg, clamp to −1..1
pitch = shape( pitchAngle − pitchZero )
```

This one formula covers both ways people steer: turning an upright phone like a wheel, and tipping a flat phone like a tray. `recenter()` stores the current angles as the zeros.

Required properties: `steer` is always within −1..1; it is an odd function of the angle about the zero (mirror the pose, negate the output); it is non-decreasing as the right side goes lower; inside the dead zone it is exactly 0.

## Point (`x`, `y`)

The phone is held like a TV remote, top edge towards the screen. Pointing direction depends only on `alpha` (yaw) and `beta` (pitch); wrist roll (`gamma`) must not move the dot.

```
dYaw   = wrap180( alpha − alphaZero )      // + = pointing further left
dPitch = beta − betaZero                   // + = pointing higher
x = 0.5 − dYaw   / (2 · pointYawDeg)
y = 0.5 − dPitch / (2 · pointPitchDeg)
onScreen = 0 ≤ x ≤ 1 and 0 ≤ y ≤ 1         // evaluated before clamping
x, y are then clamped to 0..1 and smoothed with a one-euro filter
```

`wrap180` maps any angle to (−180, 180]. `recenter()` sets the zeros so the dot is at (0.5, 0.5). Pointing is reliable while |beta| < 70°.

Required properties: output always within 0..1; after `recenter()` the dot is at the centre; pointing further right never decreases `x`; `alpha` values that differ by a multiple of 360° give the same result; the filter's output always lies between the minimum and maximum of the inputs it has seen.

## Shake

`strength = clamp( (|a| − shakeThreshold) / shakeThreshold, 0, 1 )` where |a| is the magnitude of gravity-free acceleration. Fire at most once per 400 ms.

## Verify on a real phone

The sign choices above were derived on paper. The first real-device test must confirm: (a) rotating clockwise steers right in both landscape directions, (b) pointing right moves the dot right, (c) pointing up moves the dot up. If any is reversed, fix the formula **here** first, then the code and its tests.
