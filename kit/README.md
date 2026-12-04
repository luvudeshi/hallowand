# Planchette kit

The kit turns any phone into a motion controller for a web page. The page shows a QR code, the phone scans it with its normal camera, and the phone's browser becomes the controller: no app to install, no account, no server of our own. Your page gets plain events (`tilt`, `point`, `shake`, `zone`) and can send text, numbers and vibrations back. Two apps in this repository are built on it, a racing game and a presentation remote, and both use the same few lines of kit code.

```mermaid
flowchart LR
  subgraph screen["Screen: laptop, TV or projector"]
    app["Your app"]
    pad["Pad, from connect()"]
    rec["Recognisers: tilt, point, shake, zones"]
    pad --> rec
    rec -->|"events"| app
    app -->|"layout, display, vibrate"| pad
  end
  subgraph phone["Phone: the kit's pad page, nothing to install"]
    sensors["Motion sensors and touch zones"]
    ui["Draws the layout you send"]
  end
  screen -.->|"1. QR code holds the room code"| phone
  sensors ==>|"2. WebRTC data channel: motion frames, zone events"| pad
  pad ==>|"2. WebRTC data channel: layout, display values, vibrate"| ui
```

The phone stays thin. It reads sensors, sends raw motion frames and touches, and draws whatever layout the screen sends. All gesture recognition runs on the screen side, so your app never contains phone-side code.

## Quick start

```ts
import { connect } from 'planchette';

const pad = await connect({
  app: 'Hello',
  layout: {
    orientation: 'portrait', gestures: ['tilt', 'point', 'shake'],
    zones: [{ id: 'fire', label: 'Fire', area: 'bottom', mode: 'tap' }],
    display: [{ id: 'score', kind: 'number', label: 'Score' }],
  },
});
let score = 0;
pad.on('tilt', ({ steer }) => (document.body.style.rotate = `${steer * 20}deg`)); // steer is -1..1
pad.on('point', ({ x, y }) => (document.title = `${x.toFixed(2)} ${y.toFixed(2)}`)); // 0..1 from the top-left
pad.on('shake', ({ strength }) => pad.vibrate(strength * 300)); // strength is 0..1
pad.on('zone', ({ id, phase }) => id === 'fire' && phase === 'tap' && pad.display({ score: ++score }));
```

`connect()` draws the pairing overlay (QR code, room code and a "No phone? Borrow a ghost one." button) and resolves with a `Pad` as soon as a phone, or the virtual phone, is paired. Run `npm run dev`, open the page and press the ghost-phone button to try it with the keyboard.

## Reference

Everything below is exported from `planchette`. Apps import the kit only through that name and never reach into `kit/src/`.

### connect and ConnectOptions

`connect(options: ConnectOptions): Promise<Pad>` shows the pairing overlay and resolves with a `Pad` once a phone (or the virtual phone) has paired. It returns a promise in every case.

| Option | Type | Meaning |
|---|---|---|
| `app` | `string` | Name shown on the phone, for example `"Last Ride"`. Required. |
| `layout` | `PadLayout` | What the phone shows and which gestures run. Required. |
| `mount` | `HTMLElement` | Where the pairing overlay is drawn. Default: `document.body`. |
| `virtual` | `boolean` | Offer the virtual phone in the overlay. Default: `true`. |
| `transport` | `Transport` | Replace the network transport. For tests, see "Testing your app". |
| `tuning` | `Partial<Tuning>` | Gesture ranges and smoothing. Merged over `DEFAULT_TUNING`. |

### Pad

| Member | Description |
|---|---|
| `kind` | `'phone'` for a real phone, `'virtual'` for the virtual phone. |
| `status` | `'connected'`, `'reconnecting'` or `'closed'` (type `PadStatus`). |
| `on(event, handler)` | Subscribe to one of the events below. Returns a function that unsubscribes. |
| `layout(layout)` | Replace what the phone shows and which gestures run. |
| `display(patch)` | Update the phone's read-outs. `patch` is a `DisplayPatch`: display id to string or number. |
| `vibrate(pattern)` | Vibrate the phone for a number of milliseconds, or a pattern of them. Does nothing where unsupported. |
| `recenter()` | The current pose becomes neutral for `tilt` and `point`. |
| `close()` | End the session and release the phone. |

### Events (PadEvents)

Only the gestures named in `layout.gestures` produce events. Every event carries `t`, the phone's clock in milliseconds.

| Event | Payload | Notes |
|---|---|---|
| `tilt` | `{ steer, pitch, t }` | Each `-1..1`. `steer` is positive when the phone leans right. |
| `point` | `{ x, y, onScreen, t }` | `x`, `y` are `0..1` from the top-left, clamped. `onScreen` is false when the phone points outside the screen. |
| `shake` | `{ strength, t }` | `strength` is `0..1`. At most one event per 400 ms. |
| `zone` | `{ id, phase, t }` | `phase` is `'down'`, `'up'` or `'tap'`. Tap zones send `tap`. Hold zones send `down` then `up`. |
| `status` | `PadStatus` | Fires when the connection state changes. |
| `raw` | `MotionFrame` | Every accepted motion frame, before recognition. |

### PadLayout, ZoneSpec and DisplaySpec

`PadLayout` describes the phone's screen. Send a new one at any time with `pad.layout()`.

| Field | Type | Meaning |
|---|---|---|
| `orientation` | `'portrait'` or `'landscape'` | How the phone is held. Landscape layouts are drawn upright when the phone is turned. |
| `gestures` | `GestureName[]` | Which recognisers run: `'tilt'`, `'point'`, `'shake'`. |
| `zones` | `ZoneSpec[]` | Touch areas. |
| `display` | `DisplaySpec[]` | Read-outs. Optional. |
| `title` | `string` | Heading on the phone. Optional. |
| `theme` | `'ember'` or `'spectral'` | Accent colour: orange or green. Optional. |

`ZoneSpec` is one touch area.

| Field | Type | Meaning |
|---|---|---|
| `id` | `string` | Reported in `zone` events. |
| `label` | `string` | Printed on the zone. |
| `area` | `'left'`, `'right'`, `'top'`, `'bottom'`, `'center'` or `'full'` | Where it sits on the phone. |
| `mode` | `'tap'` or `'hold'` | `tap` fires once on touch. `hold` reports `down` and `up`. |

`DisplaySpec` is one read-out. Update it with `pad.display({ [id]: value })`.

| Field | Type | Meaning |
|---|---|---|
| `id` | `string` | Key in the `DisplayPatch`. |
| `kind` | `'text'`, `'number'`, `'meter'`, `'image'` or `'notes'` | How the value is drawn. For `image`, the value is a data URL. |
| `label` | `string` | Caption. Optional. |

### Tuning

Pass `tuning` to `connect()` to change any of these. The defaults are `DEFAULT_TUNING`.

| Key | Default | Unit | What it does |
|---|---|---|---|
| `steerMaxDeg` | 40 | degrees | Lean that gives `steer` (and `pitch`) of exactly ±1. A smaller value makes steering touchier. Affects `tilt`. |
| `steerDeadDeg` | 2 | degrees | Lean around neutral that gives exactly 0, so a resting hand does not drift. Affects `tilt`. |
| `pointYawDeg` | 22 | degrees | Half-width of the pointing cone. Turning the phone this far from centre puts the dot at the screen edge. Affects `point`. |
| `pointPitchDeg` | 13 | degrees | The same, for up and down. Affects `point`. |
| `smoothing` | 0.5 | 0 to 1 | 0 passes the dot through raw. 1 is heavy smoothing that lags but does not jitter. Affects `point`. |
| `shakeThreshold` | 14 | m/s² | Acceleration (gravity removed) at which a shake starts to count. `strength` rises from 0 at this value to 1 at twice it. Affects `shake`. |

### Other exports

| Name | What it is |
|---|---|
| `PadStatus` | `'connected' \| 'reconnecting' \| 'closed'`. |
| `GestureName` | `'tilt' \| 'point' \| 'shake'`. |
| `DisplayPatch` | `Record<string, string \| number>`: display id to value. |
| `MotionFrame` | One sensor sample: `seq`, `t`, `alpha`, `beta`, `gamma`, `ax`, `ay`, `az` and the unit `up` vector. This is the payload of `raw`. |
| `Transport`, `Channel` | The seam under `connect()`. You only need them to supply your own transport in a test. |
| `DEFAULT_TUNING` | The `Tuning` defaults above. |

## How the phone reads motion

A short version of [sensors.md](../.kiro/steering/sensors.md), which is the source of truth. The phone page reads two browser events, `deviceorientation` (`alpha`, `beta`, `gamma`, in degrees) and `devicemotion` (acceleration with gravity removed), and sends them to the screen as `MotionFrame`s, at most 60 a second. The recognisers turn frames into `tilt`, `point` and `shake` on the screen.

**Phones disagree, so the kit absorbs it.**

- **iPhone needs one tap.** Safari only lets a page read motion after `requestPermission()` is called from a tap. Android has no such call. The kit checks whether the function exists and never looks at the user agent.
- **Acceleration signs are opposite.** iOS reports `accelerationIncludingGravity` with the opposite sign to Android. So the kit never works out orientation from acceleration. It uses `beta` and `gamma`, which agree on every phone, and uses acceleration only as a magnitude, which has no sign.
- **`acceleration` can be missing.** Where it is null, the kit high-pass filters `accelerationIncludingGravity` and uses the magnitude.
- **`alpha` is not north.** On iOS and on Chrome for Android it is relative to wherever the phone started. The kit never treats it as a heading. Every angle is measured from a calibrated zero, which is what `pad.recenter()` resets.
- **No vibration on iOS, and screens sleep.** `vibrate()` is a silent no-op where `navigator.vibrate` is missing, and the phone page holds a wake lock so the screen stays on.

**The `up` vector.** From `beta` (β) and `gamma` (γ), the kit builds a unit vector that points away from the ground, in the phone's own coordinates (x to the right edge, y to the top edge, z out of the screen):

```
up = ( -cos β · sin γ ,  sin β ,  cos β · cos γ )
```

Flat on a table, face up, it is (0, 0, 1). Upright in portrait it is (0, 1, 0). It stays smooth when `gamma` flips at ±90°, and it is the same on iOS and Android. It is also the `up` field of every `MotionFrame`.

**Tilt.** Let **r** be the phone axis that points to the user's right in the neutral pose: (1, 0, 0) in portrait, and (0, −1, 0) or (0, 1, 0) in landscape depending on which way the top edge points when you recenter. Then:

```
steerAngle = −asin( clamp(up · r, −1, 1) )
pitchAngle =  asin( clamp(up[2], −1, 1) )
steer = shape( steerAngle − steerZero )
pitch = shape( pitchAngle − pitchZero )
```

`shape` ignores angles inside `steerDeadDeg`, divides by `steerMaxDeg` and clamps to −1..1. One formula covers both ways people steer: turning an upright phone like a wheel, and tipping a flat phone like a tray. `steer` is always within −1..1, and mirroring the pose negates it.

**Point.** Hold the phone like a TV remote, top edge towards the screen. Only `alpha` (turning left or right) and `beta` (tipping up or down) matter, so rolling your wrist does not move the dot:

```
dYaw   = wrap180( alpha − alphaZero )
dPitch = beta − betaZero
x = 0.5 − dYaw   / (2 · pointYawDeg)
y = 0.5 − dPitch / (2 · pointPitchDeg)
```

`onScreen` is decided before `x` and `y` are clamped to 0..1 and smoothed with a one-euro filter (`smoothing`). After `recenter()` the dot is at (0.5, 0.5). Pointing is reliable while `|beta|` is under 70°.

**Shake.** `strength = clamp( (|a| − shakeThreshold) / shakeThreshold, 0, 1 )`, where `|a|` is the size of the gravity-free acceleration. A shake fires at most once every 400 ms.
