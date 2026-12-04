# Hallowand kit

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

The fastest start is the Workshop, at `/kit/workshop/` on the running site (https://hallowand.vercel.app/kit/workshop/). Pick the motions, buttons and read-outs, try them on a preview phone, and it writes the code below for you.

```ts
import { connect } from 'hallowand';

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

## Use it from any page

You do not need this repository or a build step. The kit is also served as one hosted module with the same exports, and it loads its own styles. Put this in any HTML file and open it:

```html
<script type="module">
  import { connect } from 'https://hallowand.vercel.app/kit/hallowand.js';

  const pad = await connect({ app: 'Hello', layout: { orientation: 'portrait', gestures: ['tilt'], zones: [] } });
  pad.on('tilt', ({ steer }) => (document.body.style.rotate = `${steer * 20}deg`));
</script>
```

The phone still pairs through the site that serves the module, so the QR code works from a file on your disk or from your own site. In the Workshop, the "Your code" tab writes this form for your design ("Any page"), and "Download starter page" gives you one HTML file with a small scene already wired up.

## Reference

Everything below is exported from `hallowand`. Apps import the kit only through that name and never reach into `kit/src/`. The name `planchette` is an older name for the same module and still works.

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
| `gestures` | `GestureName[]` | Which recognisers run: `'tilt'`, `'point'`, `'shake'`. `'point'` reads a phone held like a remote, top edge towards the screen, so pair it with `'portrait'`. The Workshop keeps a design with Point upright for the same reason. |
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

## Testing your app

You do not need a phone, and you do not need the network. There are three ways to drive an app.

**1. The virtual phone.** The pairing overlay shows "No phone? Borrow a ghost one." Press it and a small phone appears in the corner of the page. It speaks the same protocol as a real phone and feeds the same recognisers, so what you see is what a phone would do. It is the keyboard-and-mouse path for both example apps:

| Input | What it does |
|---|---|
| Left and Right arrows, or A and D | Tilt (when the layout has `tilt`). |
| Mouse over the page | Aims the pointer (when the layout has `point`). |
| Space | One shake (when the layout has `shake`). |
| Keys 1 to 9 | Press the zones in layout order. Hold zones stay down while the key is held. |

The ghost phone prints its own keys next to the zones, so you do not need to remember this table.

**2. Two tabs, with `?dev=tabs`.** Add `?dev=tabs` to your page's address, for example `http://localhost:5173/apps/last-ride/?dev=tabs`. `connect()` then uses `broadcastTransport()`, which links two tabs of one browser through a `BroadcastChannel`, and the overlay shows a link that opens the pad page for this room in a second tab. That tab is a real pad page, with real touch zones, reading no sensors. Use it to work on layouts and zones.

**3. A scripted phone in a unit test.** `connect()` accepts `options.transport`. Give it a `loopbackTransport()`, which pairs a host and a joiner in memory, and a test can play the phone by sending the protocol's JSON messages (see "Protocol" in `tech.md`). This example runs in Node with no network and no DOM beyond what your app needs:

```ts
import { connect, type PadLayout, type Transport } from 'hallowand';
import { loopbackTransport } from '../../kit/src/transport';

const layout: PadLayout = { orientation: 'portrait', gestures: [], zones: [{ id: 'fire', label: 'Fire', area: 'full', mode: 'tap' }] };
const loop = loopbackTransport();
let hosted: (room: string) => void = () => {};
const room = new Promise<string>((resolve) => (hosted = resolve));
const transport: Transport = { host: (r) => (hosted(r), loop.host(r)), join: (r) => loop.join(r) };

const ready = connect({ app: 'Test', layout, transport });
const phone = await loop.join(await room); // the scripted phone joins the room the screen opened
phone.send(JSON.stringify({ k: 'hello', v: 1, caps: { vibrate: false, motion: true } }));
const pad = await ready; // resolves on the first hello
const taps: string[] = [];
pad.on('zone', ({ id }) => taps.push(id));
phone.send(JSON.stringify({ k: 'zone', id: 'fire', phase: 'tap', t: 1 })); // a tick later, taps is ['fire']
```

`loopbackTransport` and `broadcastTransport` are not exported from `hallowand`. The public API is `connect` and the types. Code under `tests/` imports the transports from `kit/src/transport`, as above, and apps do not import them at all. Messages the phone may send are `hello`, `motion`, `zone` and `pong`. `motion` frames are `MotionFrame`s, and the receiver drops any frame whose `seq` is not greater than the last one.

## Limits

- **One phone per screen.** Version 1 pairs one phone at a time. For two players, open the app on two screens, or use one real phone and the ghost phone.
- **iOS has no vibration.** Safari does not provide `navigator.vibrate`, so `pad.vibrate()` silently does nothing on an iPhone, and the phone reports this when it connects. Do not make vibration the only feedback: show the same news with `pad.display()` or on the screen.
- **Motion needs HTTPS.** Browsers only give sensor data to secure pages. The deployed site is HTTPS. On your own network, run `npm run dev:lan`, open the QR on the phone and accept the certificate warning once. Plain `http://192.168.x.x` will pair but send no motion.
- **Strict Wi-Fi can block WebRTC.** Guest, hotel and office networks that isolate devices from each other, or block UDP, can stop the data channel from opening even though the QR scan works. The kit runs no relay of its own. Switch the phone to the laptop's hotspot, or the laptop to the phone's, or use the ghost phone.

## Worked examples

Two apps are built on this kit and import it only through `hallowand`. They never import each other.

- [`apps/last-ride`](../apps/last-ride/) is a Halloween kart race. It shows `tilt` for steering, `shake` for the boost, hold zones for gas and brake, haptics, and the phone as a dashboard (place, lap, speed, boost).
- [`apps/clicker`](../apps/clicker/) is a presentation remote for PDFs. It shows `point` for the laser, tap zones for next and previous, hold zones for spotlight and ink, and the phone as a speaker-notes screen.

One is play and one is work, and the same few lines of kit code, the ones in the quick start, power both.
