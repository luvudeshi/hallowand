# Design: kit-screen

Implements `requirements.md` in this folder against the contract in `kit/src/types.ts`. That file is not changed.

## Overview

```
 app ── connect(options) ─────────────────────────────────────────────► Promise<Pad>
            │
        driver (connect.ts)        owns: transport, channel, timers, UI ports
            │   text in / text out
        session (session.ts)       pure reducer: (state, input) → [state, effects]
            │   accepted frames
        pipeline (pipeline.ts)     pure: calibrate, tilt, point, shake
            │
        deps.ts ── the only file that imports kit/src/gestures, kit/src/sensors and kit/src/transport

 real phone ── peer or broadcast transport ──┐
                                             ├─► Channel ─► driver
 ghost phone ── loopback transport ──────────┘     (same messages, same path)
```

The session is a reducer. It never touches a channel, a timer or the DOM. It gets inputs (text that arrived, an app call, a tick) and returns effects (send this message, emit this event, hang up). The driver carries the effects out. That makes "for any sequence of inputs" a thing a property test can say.

## Files

```
kit/src/index.ts               public: types + connect
kit/src/screen/
  index.ts                     connect(): builds the browser (or headless) env for the driver
  deps.ts                      the one adapter to gestures/, sensors/ and transport/
  copy.ts                      every user-facing string                           (pure)
  emitter.ts                   typed handler lists                                (pure)
  reconnect.ts                 the retry schedule                                 (pure)
  pipeline.ts                  frame → gesture events                             (pure)
  session.ts                   the protocol state machine                         (pure)
  connect.ts                   the driver (openPad); builds the Pad
  qr.ts                        QR matrix → SVG path data                          (pure)
  overlay.ts                   pairing overlay DOM
  virtual-model.ts             ghost phone: keys and mouse → MotionFrame          (pure)
  virtual-client.ts            ghost phone: the protocol end (no DOM)
  virtual-phone.ts             ghost phone: drawing, key and mouse listeners
  testing.ts                   test doubles: hand-moved clock, recording UI, scripted host()
kit/styles/kit.css             overlay and ghost phone styles
tests/unit/screen-*.test.ts
tests/property/screen-*.property.test.ts
```

## Components and interfaces

### emitter.ts

```ts
export interface Emitter {
  on<E extends keyof PadEvents>(event: E, handler: (payload: PadEvents[E]) => void): () => void;
  emit<E extends keyof PadEvents>(event: E, payload: PadEvents[E]): void;
  /** Drop every handler and refuse new ones. Nothing is called after this. */
  seal(): void;
}
export function createEmitter(): Emitter;
```

`emit` calls a snapshot of the handler list, so a handler may unsubscribe itself or others during the call. A handler removed during an emit is not called later in that same emit. A throwing handler gives one `[planchette]` warning.

### reconnect.ts

```ts
export const RETRY_WAITS_MS: readonly number[];   // [1000, 2000, 4000]
export const GIVE_UP_MS: number;                  // 20000
/** Wait before attempt n (0-based). After the list ends the last wait repeats. */
export function retryWait(attempt: number): number;
/** Times of every attempt, measured from the drop, that fall before the give-up time. */
export function retryTimes(): number[];           // [1000, 3000, 7000, 11000, 15000, 19000]
```

### pipeline.ts

```ts
export type GestureEvent =
  | { event: 'tilt'; payload: PadEvents['tilt'] }
  | { event: 'point'; payload: PadEvents['point'] }
  | { event: 'shake'; payload: PadEvents['shake'] };

export interface PipelineState {
  readonly calibrated: boolean;
  readonly tilt: TiltState;
  readonly point: PointState;
  readonly shake: ShakeState;
}
export function freshPipeline(layout: Pick<PadLayout, 'orientation'>): PipelineState;
export function calibratePipeline(state: PipelineState, frame: MotionFrame, layout: Pick<PadLayout, 'orientation'>): PipelineState;
export function pipelineStep(
  state: PipelineState, frame: MotionFrame, layout: PadLayout, tuning: Tuning,
): [PipelineState, GestureEvent[]];
```

`pipelineStep` calibrates first when `calibrated` is false. It then runs tilt, point, shake in that order, each only if `layout.gestures` names it. Outputs are clamped to the contract's ranges as a last step, so the ranges in 5.6 hold whatever a recogniser returns.

### session.ts

```ts
export type SessionStatus = 'pairing' | 'connected' | 'reconnecting' | 'closed' | 'ended';

export type SessionInput =
  | { type: 'opened' }                                   // a channel is open, not greeted yet
  | { type: 'text'; data: string }                       // text arrived on the channel
  | { type: 'dropped' }                                  // the channel closed
  | { type: 'gave-up' }                                  // the reconnect schedule ran out
  | { type: 'tick' }                                     // every PING_EVERY_MS while connected
  | { type: 'layout'; layout: PadLayout }
  | { type: 'display'; patch: DisplayPatch }
  | { type: 'vibrate'; pattern: number | number[] }
  | { type: 'recenter'; frame?: MotionFrame }
  | { type: 'close' };

export type SessionEffect =
  | { type: 'send'; msg: ScreenMessage }
  | { type: 'emit'; event: 'tilt'; payload: PadEvents['tilt'] }
  | { type: 'emit'; event: 'point'; payload: PadEvents['point'] }
  | { type: 'emit'; event: 'shake'; payload: PadEvents['shake'] }
  | { type: 'emit'; event: 'zone'; payload: PadEvents['zone'] }
  | { type: 'emit'; event: 'status'; payload: PadStatus }
  | { type: 'emit'; event: 'raw'; payload: MotionFrame }
  | { type: 'greeted' }                                  // first or later hello: driver resolves, UI lifts
  | { type: 'hangup' };                                  // driver closes the channel

export interface SessionState {
  readonly app: string;
  readonly layout: PadLayout;
  readonly tuning: Tuning;
  readonly status: SessionStatus;
  readonly linked: boolean;          // a channel is open
  readonly greeted: boolean;         // hello seen on it
  readonly caps: PhoneCaps;
  readonly lastSeq: number;
  readonly lastFrame: MotionFrame | null;
  readonly lastT: number;            // latest phone time seen, for synthetic zone ups
  readonly pipeline: PipelineState;
  readonly held: readonly string[];  // held zone ids, oldest first
  readonly shown: DisplayPatch;      // remembered display values
  readonly unanswered: number;       // pings sent since anything was heard
  readonly ponged: boolean;          // a pong was heard on this channel
}

export const PING_EVERY_MS: number;   // 2000
export const MAX_UNANSWERED: number;  // 3
export function createSession(init: { app: string; layout: PadLayout; tuning: Tuning }): SessionState;
export function sessionStep(state: SessionState, input: SessionInput, now: number): [SessionState, SessionEffect[]];
export function padStatus(state: SessionState): PadStatus;   // 'pairing' reads as 'reconnecting', 'ended' as 'closed'
```

Rules, by input:

| Input | What the session does |
|---|---|
| `opened` | `linked = true`, `greeted = false`, `ponged = false`, `unanswered = 0`. |
| `text` | `decode`. Not ok: ignore, except `wrong-version` → send `bye`. `hello`: reset `lastSeq`, fresh pipeline, store caps, send `welcome`, send `display` with all of `shown` if it is not empty, status → `connected` (emit if it changed), effect `greeted`. `motion`: 5.1 to 5.6. `zone`: requirement 6. `pong`: `ponged = true`. Screen kinds: ignore. Any decoded phone message sets `unanswered = 0`. |
| `dropped` | Emit `up` for held zones. `connected` → `reconnecting` (emit). `linked = greeted = false`. |
| `gave-up` | `reconnecting` → `closed` (emit). From `pairing` nothing changes (the driver shows the gave-up UI; there is no Pad yet). |
| `tick` | When connected: if `ponged` and `unanswered ≥ MAX_UNANSWERED` → `hangup`; else send `ping` and `unanswered + 1`. |
| `layout` | Emit `up` for held zones, store the layout, drop remembered display values whose id is not in the new layout, mark the pipeline uncalibrated if the orientation changed, send `layout` if greeted. |
| `display` | Merge into `shown`. If greeted, send only the entries whose value changed. |
| `vibrate` | Send only if greeted, `caps.vibrate` and the pattern is valid. |
| `recenter` | Calibrate against `input.frame`, else `lastFrame`, else mark uncalibrated. |
| `close` | Emit `up` for held zones, emit `status closed` unless already closed, send `bye` if linked, `hangup`, status → `ended`. |

In status `ended` every input returns the same state and no effects.

### connect.ts (driver)

```ts
export interface Clock {
  now(): number;
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(id: unknown): void;
}
export interface PairingView { room: string; url: string; tabsUrl: string | null; virtual: boolean }
export interface ScreenUi {
  /** Called once, before any other call. The UI calls these when its buttons are pressed. */
  bind(actions: { onVirtual(): void; onRescan(): void }): void;
  pairing(view: PairingView): void;
  connected(kind: Pad['kind']): void;
  reconnecting(): void;
  gaveUp(view: { virtual: boolean }): void;
  remove(): void;
}
export interface GhostHandle {
  /** The frame the ghost phone sends when no key is down and the mouse is at the centre. */
  neutralFrame(): MotionFrame;
  stop(): void;
}
export interface GhostStart { transport: Transport; room: string; layout: PadLayout; tuning: Tuning }
export interface ScreenEnv {
  clock: Clock;
  ui: ScreenUi;
  /** Makes the default transport. Called for every hosting attempt (see below). */
  makeTransport: () => Transport;
  /** Starts a ghost phone that joins `room` on `transport`. */
  startGhost: (start: GhostStart) => GhostHandle;
  makeLoopback: () => Transport;
  origin: string;        // for pairUrl
  devTabs: boolean;      // ?dev=tabs
  random?: () => number; // for newRoomCode in tests
  warn?: (line: string) => void;
}
export function headlessUi(): ScreenUi;
export function openPad(options: ConnectOptions, env: ScreenEnv): Promise<Pad>;
// in screen/index.ts: builds the env from the browser, or a headless one where there is no page
export function connect(options: ConnectOptions): Promise<Pad>;
```

The driver keeps a generation number. Every `host()` call and every attached channel remembers the generation it was made in. A callback from an older generation is ignored and, if it brings a channel, that channel is closed (2.5). Pressing the ghost button, pressing "Scan again", giving up and `close()` each start a new generation.

A transport the driver made itself is closed (if it has a `close` method) when it is replaced. A transport passed in `options.transport` is never closed by the driver.

**One transport object per hosting attempt.** The kit's transports give no way to cancel a waiting `host()` except `close()` on the transport, and a closed transport stays closed. So for transports the driver makes, every `host()` call closes the old object and asks `makeTransport()` for a new one. A transport from `options.transport` is reused; a late channel from an old `host()` call on it is closed by the generation check.

**A taken room code.** `unavailable-id` while pairing on a code that no phone has used yet means another screen has it: pick a new code (at most five times in a row). `unavailable-id` on a code that already paired once is the broker being slow to free our own old id after a drop: host the same code again on the schedule.

**Hosting failures while the QR code is up.** Retries follow the same waits (1 s, 2 s, 4 s, then 4 s). The screen gives up when failures in a row have lasted 20 s. A `host()` that waited 10 s or more before it failed was working, so its failure starts a new count: a QR code can sit for minutes on a broker that drops the socket now and then.

### virtual-model.ts

```ts
export interface GhostInput {
  left: boolean; right: boolean;
  /** Mouse position over the mount, 0..1 from the top-left. Null = centre. */
  aim: { x: number; y: number } | null;
  shake: boolean;                      // true for the one frame that carries the spike
}
export interface GhostState { readonly steerDeg: number; readonly seq: number }
export const GHOST_RAMP_MS: number;    // 160: time from centre to full lock
export function freshGhost(): GhostState;
export function ghostStep(state: GhostState, input: GhostInput, dtMs: number, tuning: Tuning): GhostState;
export function ghostFrame(state: GhostState, input: GhostInput, layout: PadLayout, tuning: Tuning, t: number): MotionFrame;
export function neutralGhostFrame(layout: PadLayout, tuning: Tuning, seq: number, t: number): MotionFrame;
export function ghostSent(state: GhostState): GhostState;                      // seq + 1, after a frame went out
export function zoneForKey(layout: PadLayout, key: string): ZoneSpec | null;   // '1'..'9'
export function keyForZone(layout: PadLayout, index: number): string | null;
export interface GhostKeyHint { keys: string[]; does: string }
export function ghostHints(layout: PadLayout): GhostKeyHint[];
```

Poses (formulas from `sensors.md`):

- **Wheel pose**, used when the layout does not name `point`. Landscape: `up = (cos θ, sin θ, 0)`, top edge to the user's left. Portrait: `up = (−sin θ, cos θ, 0)`. θ is the steer angle; + = right side lower. `beta = asin(up[1])`, `gamma = atan2(−up[0], up[2])`, which is the inverse of `upVector`.
- **Remote pose**, used when the layout names `point`. `alpha = (0.5 − aim.x) · 2 · pointYawDeg`, `beta = (0.5 − aim.y) · 2 · pointPitchDeg`, `gamma = θ` (wrist roll steers when the layout also names `tilt`), `up = upVector(beta, gamma)`. `aim` is clamped to −0.5..1.5 so the dot can leave the screen without the angles wrapping.

With a key held, θ moves to `steerMaxDeg · 1.05 + 0.5` (never above 85), a little past full lock, so rounding cannot leave `steer` just short of 1. In the landscape wheel pose `up[0] = cos θ` stays above 0.08, so the screen always reads the phone as "top edge to the left" and steering cannot come out reversed.

The remote pose cannot steer a **landscape** layout that names both `point` and `tilt`: a flat phone has `up[0] = 0`, so tilt would follow the pitch of the aim. Neither app has such a layout.

The neutral frame is θ = 0 and aim at the centre. The first frame the ghost phone sends is neutral, so first-frame calibration (5.5) makes the centre of the mount the centre of the pointer.

### virtual-client.ts

```ts
export interface GhostClient {
  /** Layout and display values as the screen last sent them. */
  readonly layout: PadLayout | null;
  readonly app: string | null;
  readonly shown: DisplayPatch;
  readonly closed: boolean;
  sendFrame(frame: MotionFrame): void;
  sendZone(id: string, phase: 'down' | 'up' | 'tap', t: number): void;
  close(): void;
}
export interface GhostClientEvents {
  onLayout(layout: PadLayout, app: string | null): void;
  onDisplay(shown: DisplayPatch): void;
  onVibrate(pattern: number | number[]): void;
  onClose(): void;
}
export function ghostOnChannel(channel: Channel, events?: Partial<GhostClientEvents>, caps?: PhoneCaps): GhostClient;
export function joinGhost(transport: Transport, room: string, events?: Partial<GhostClientEvents>, caps?: PhoneCaps): Promise<GhostClient>;
/** A ghost phone with no drawing and no keys, for pages without a DOM. */
export function headlessGhost(start: GhostStart): GhostHandle;
```

It sends `hello` with `caps { vibrate: true, motion: true }` unless other caps are passed, answers `ping` with `pong`, and decodes everything with `decode`. The tests use it as the scripted fake phone, with `caps.vibrate` false where the test needs it.

### overlay.ts and qr.ts

```ts
// qr.ts
export interface QrMatrix { size: number; get(row: number, col: number): boolean }
/** SVG path data: one unit square per dark module, runs merged per row, offset by `quiet` modules. */
export function qrPath(matrix: QrMatrix, quiet: number): string;
export const QR_QUIET: number;   // 2
/** Side of the largest square that fits in a circle of this diameter. */
export function squareInCircle(diameter: number): number;

// overlay.ts
export function createOverlay(mount: HTMLElement): ScreenUi;
```

The `qrcode` package is loaded with a dynamic `import()` inside `overlay.ts`, so nothing that runs in Node loads it. Only `QRCode.create(text, { errorCorrectionLevel: 'M' })` is used; the modules are drawn by `qrPath` as one SVG path.

DOM hooks other scripts may use (kept stable): `.pl-overlay[data-pl-state]` with `pairing | linked | lost`, `[data-pl-room]` (room code), `[data-pl-pair-url]` (the QR's address), `[data-pl-action="virtual"]`, `[data-pl-action="rescan"]`, `.pl-toast[data-pl-toast="reconnecting"]`, `.pl-ghost[data-pl-orientation]`, `[data-pl-zone]`, `[data-pl-key]`.

## Copy

All strings are in `copy.ts`. Lines from the Voice table in `design.md` are used word for word:

| Moment | Text |
|---|---|
| Waiting to pair | Scan to summon your phone. |
| Ghost button | No phone? Borrow a ghost one. |
| Connected | It moves. |
| Dropped | The spirits wandered off. Hold on — calling them back. |
| Gave up | No answer from the other side. Scan again, or use the virtual phone. |

Lines the table does not have, written in the same voice: "Scan again" (button), "No camera? Open {host}/kit/pad/ and type the code." (under the code; room codes also hold the digits 2 to 9, so "five letters" would be wrong here), "Open the phone page in a new tab" (`?dev=tabs` link), "Ghost phone" (the ghost phone's accessible name), "Hide the ghost phone" and "Show the ghost phone" (its hide and show control), and the key hints "steer", "shake", "Mouse aims".

## Data models

The session state is the `SessionState` above. Nothing is stored outside memory. No cookies, no localStorage.

## Correctness properties

Each is a fast-check test with `numRuns: 200` or more in `tests/property/screen-*.property.test.ts`, with a comment `// Property N (kit-screen R.C): …`.

**Property 1: The session never throws.** For any sequence of session inputs, where `text` inputs are arbitrary strings mixed with valid and corrupted messages, `sessionStep` returns without throwing and every `send` effect holds a message that `decode(encode(msg))` accepts. *Validates: 4.10, 7.10.*

**Property 2: Ranges.** For any sequence of inputs, every emitted `tilt` has `steer` and `pitch` in −1..1, every `point` has `x` and `y` in 0..1, and every `shake` has `strength` in 0..1. *Validates: 5.6.*

**Property 3: Only named gestures.** For any layout and any sequence of inputs, no `tilt`, `point` or `shake` event is emitted unless the layout current at that step names it. *Validates: 5.3, 5.4.*

**Property 4: Frames are never replayed.** For any sequence of motion frames with arbitrary `seq` values on one greeted channel, the `seq` values of the emitted `raw` events are strictly increasing, and each emitted frame is one that was sent. *Validates: 5.1, 5.2.*

**Property 5: Zones alternate and are released.** For any sequence of inputs, for each zone id the emitted `down` and `up` events alternate starting with `down`; `tap` is emitted only for ids that are `tap` zones in the layout current at that step, `down` and `up` only for `hold` zones; and right after a `dropped`, `layout` or `close` input no zone is held. *Validates: 6.1 to 6.4.*

**Property 6: Silence after close.** For any sequence of inputs that contains `close`, no effect is returned by any step after the `close` step. On the driver: for any script of phone messages and pad calls, no handler is called after `Pad.close()` returns. *Validates: 7.8, 7.9.*

**Property 7: Status changes are real.** For any sequence of inputs, two `status` events in a row never carry the same value, and the value of each equals `padStatus(state)` after that step. *Validates: 4.5 to 4.7, 4.9.*

**Property 8: Vibrate respects the cap.** For any sequence of inputs, a `vibrate` message is sent only while greeted and only if the latest `hello` had `caps.vibrate` true. *Validates: 7.6, 7.7.*

**Property 9: Display is remembered and minimal.** For any sequence of `display` inputs while greeted, replaying the sent patches in order over an empty object gives the same object as merging the inputs; and no sent patch holds an entry equal to the value already sent. *Validates: 7.5, 4.1.*

**Property 10: Unsubscribe is exact.** For any sequence of `on`, unsubscribe and `emit` calls on an emitter, a handler is called for an emit if and only if it was subscribed before that emit began and is not unsubscribed by the time its turn comes. After `seal()` no handler is called. *Validates: 7.1, 7.9.*

**Property 11: Ghost frames are consistent.** For any ghost input sequence, layout and tuning, every frame has finite fields, `up` equal to `upVector(beta, gamma)` within 1e-9, and `seq` rising by 1. *Validates: 9.8.*

**Property 12: The ghost phone steers the right way.** For any layout that names `tilt` (except a landscape layout that also names `point`, see virtual-model.ts) and any tuning with `steerMaxDeg` from 5 to 80, feeding ghost frames through the pipeline with the aim at the centre: with no key held `steer` is 0; holding Right never gives a negative `steer`, never steps back and reaches exactly 1; holding Left is the mirror image within 1e-9. *Validates: 9.3, 5.6.*

**Property 13: The pointer follows the mouse.** For any layout that names `point`, any tuning with `smoothing` 0, `pointYawDeg` from 1 to 80 and `pointPitchDeg` from 1 to 40, and any aim in 0..1, feeding the neutral frame and then the aimed frame through the pipeline gives a `point` within 1e-9 of the aim, with `onScreen` true for every aim not exactly on an edge. The steer keys do not move it. *Validates: 9.4, 5.5.*

**Property 14: The retry schedule.** `retryTimes()` starts 1000, 3000, 7000, is strictly increasing, and every time is below `GIVE_UP_MS`. *Validates: 8.2, 8.3.*

**Property 15: QR path covers exactly the dark modules.** For any square boolean matrix, the total area of the rectangles in `qrPath` equals the number of dark modules, and every rectangle lies inside the quiet-zone offset. *Validates: 3.5.*

## Error handling

| Situation | Behaviour |
|---|---|
| Undecodable text | Ignored. Never throws. |
| `hello` with another version | `bye { reason: 'wrong-version' }`; keep waiting. |
| `host()` rejects `unavailable-id` while pairing, code not used yet | New room code, new QR, host again (at most five in a row). |
| `host()` rejects otherwise while pairing | Retry on the schedule with a new transport object; after 20 s of failures in a row, the gave-up state. The ghost phone still works. |
| `host()` rejects while reconnecting, `unavailable-id` included | Next attempt on the schedule, same room code, new transport object. |
| The ghost phone's channel closes | `reconnecting`, then `closed` at once: the gave-up state. A ghost phone does not come back by itself. |
| Channel closes | `reconnecting`, held zones released, toast shown. |
| No answer for 20 s | `closed`, gave-up state with "Scan again" and the ghost button. |
| Phone silent after it has ponged | Hang up after three unanswered pings; then as "channel closes". |
| Handler throws | One `[planchette]` warning; other handlers still run. |
| `qrcode` fails to load or the address is too long | The frame shows the room code only; the code under it and the typed-code path still work. One `[planchette]` warning. |
| Pad method after `close()` | Does nothing. |

## What the screen side relies on from other modules

Each is isolated in `deps.ts`. Transports (#2) and gestures (#3) reached `origin/main` on 4 December, before the first screen commit. `deps.ts` imports the real modules and no stand-in was ever committed. Read from the code on main:

1. **Gestures** (`kit/src/gestures`): `tiltStep`, `pointStep`, `shakeStep` are `(state, frame, tuning) → [state, event | null]`; start states `neutralTilt(layout)`, `freshPointState()`, `freshShakeState()`; `calibrate(frame, layout) → { tilt, point }`. `upVector(betaDeg, gammaDeg)` comes from `kit/src/sensors/up-vector`. Tilt is not smoothed; `smoothing` acts on point only. For landscape, the steer axis comes from the sign of `up[0]` at calibration.
2. **Transports** (`kit/src/transport`): `loopbackTransport()`, `broadcastTransport()`, `peerTransport()`; `host(room)` resolves when a phone has connected, not when the room is registered; errors carry a string `code`; `close()` on the transport object rejects waiting calls and the object then stays closed. A channel that closes for any reason frees its broker id. Loopback: `host` before `join` on the same object.
3. **Zones** are resolved on the phone: the `zone` message already carries `down`, `up` or `tap`. The screen only checks them (requirement 6).
4. **The phone page** (#5, not on main yet) rejoins the same room code after a drop, answers `ping` with `pong`, and reads `?dev=tabs` to pick the broadcast transport. If it never answers `ping`, the screen never hangs up on it by itself.
5. **Messages are not chunked.** A `display` image value must stay small (Clicker caps its thumbnail at 40 KB). The screen does not check sizes.

## Decisions

- **`status` on close.** `Pad.close()` emits `status closed` (and zone `up`s) during the call, then seals the emitter. An app that tears down on `closed` gets one code path.
- **`closed` is not the end.** After a give-up the same `Pad` comes back to `connected` if the user scans again or borrows the ghost phone. Apps keep their handlers. Only `Pad.close()` is final.
- **Display values are remembered** so a phone that reconnects shows the current slide and notes without the app doing anything.
- **Liveness counts pings, not seconds.** Background tabs throttle timers; counting unanswered pings cannot mistake a slow timer for a dead phone. It only arms after the first `pong`, so a phone page that never pongs is never hung up on.
- **Ghost recenter.** A mouse has no pose to re-zero. `recenter()` on the ghost phone calibrates against its neutral frame, so the dot stays under the mouse.
- **Keys act only for gestures the layout names.** In Clicker (point only) the arrow keys and Space stay free for the app. `preventDefault` is called only for a key the ghost phone used.
- **No pitch keys.** Neither app reads `tilt.pitch`. The ghost phone always sends pitch 0 in the wheel pose.
- **Calibrating on the first frame** after every `hello`, and on the next frame when `recenter()` comes before any frame. A real phone is often still upright in portrait or lying flat at that moment, and for landscape that can fix the steer axis the wrong way round. So an app with a landscape tilt layout must call `pad.recenter()` when the player is in the play pose. The ghost phone never has this problem (see virtual-model.ts).
- **`connect()` without a page** (tests, server-side import) uses a UI that draws nothing and a ghost phone with no keys, so importing `planchette` never needs a DOM.
- **The same mount again.** `screen/index.ts` remembers the newest `Pad` per mount in a `WeakMap`. When `connect()` is called on a mount whose earlier pad gave up, `retireGaveUp` closes that pad first. Clicker drops its pad on `closed` and calls `connect()` again from its own button; without this the old "No answer from the other side" overlay would stay behind the new one.
- **Moving the ghost phone.** `.pl-ghost` reads `--pl-ghost-right` and `--pl-ghost-bottom` (20 px by default) and `--pl-ghost-left` and `--pl-ghost-top` (`auto` by default). Custom properties inherit, so an app sets them on its mount, with no change to the contract. In Clicker at 1280x720 the default corner covered the app's own bottom bar.
- **Hide and show.** The button above the ghost phone reads "Hide the ghost phone". Pressed, the phone and the key list go and the button, now "Show the ghost phone", stays as a small tab. The keys and the mouse keep driving the app.
- **Zone labels.** In the UI font, 12 to 14 px, sized from the longest piece that cannot wrap (`longestPiece`, in virtual-model.ts). They wrap at a space or after a hyphen. The first version shrank them to 10 px in mono capitals, which was too small.
- **No arrival animation.** The overlay and the ghost phone used to fade in with an animation that started at opacity 0. In a tab whose animations are not running yet (a background tab, a pane that has not painted) that left only the dim layer on screen for seconds. Now the words and the room code are in the first paint. The `qrcode` module is asked for when the overlay is built and kept for later rooms; the QR code fills in when it arrives.
- **Fonts.** `kit.css` imports `tokens.css` and the three `@fontsource` packages itself, so the overlay looks right in an app that forgot them.

## Round 2: look and feel (issue #45)

The owner's words, 4 December 2026: "improve all the ui a lot". The tone in `design.md` stays. Nothing in the public API, the class names, the `data-pl-*` attributes or the `--pl-ghost-*` properties changes; round 2 only adds.

**Design read.** A pairing moment for a first-time person with three minutes, in a candle-lit seance-table language, leaning toward quiet stage lighting. First reflex rejected: a neon "connected" pulse on glass cards. Second reflex rejected: party-shop props (bats, drips, pumpkins). What is left: a lacquered planchette lying in candle light, fog that barely moves, and one flash of spectral light when the phone answers. Dials: variance 6, motion 5, density 3.

**New pieces (all additive).**

| Piece | Where | What it is |
|---|---|---|
| `steps.ts` | pure | `stepStates(state)` gives done, now or next for scan, tilt, done; `stepMark` gives the number or a tick |
| `.pl-steps`, `.pl-step[data-pl-step]` | overlay | the three steps; each reads as one sentence ("Scan the code with your phone's camera.") |
| `data-pl-qr` on `.pl-overlay` | overlay | `loading`, `ready` or `failed`: what the window shows while the state is `pairing` |
| `.pl-loader` | window | the mark, an arc that runs round the rim, "Setting the table." |
| `.pl-planchette__fail` | window | "No code to scan. Type the room code." |
| `.pl-planchette__rest` | window | the mark, faint, in the dark window of the gave-up state |
| `.pl-planchette__halo`, `__shadow`, wood gradient | frame | warm light under the planchette, its shadow, lacquer |
| `.pl-planchette__ripple` | frame | one ring that leaves the window when the phone joins |
| `.pl-overlay__fog`, `.pl-overlay__wisp` | overlay | three wide soft patches of light that drift over 39 to 58 s |
| `.pl-mark` (`planchetteMark()`) | notice | the planchette as a small mark with a turning arc: the kit's sign for "working on it" |
| `.pl-toast__say`, `.pl-toast__next` | notice | the Voice line, then "Keep the phone page open." |
| `.pl-ghost__teach`, `[data-pl-teach]`, `[data-pl-steer]` | ghost phone | the steer, shake and mouse controls on the phone's own screen; a steer cap lights while held |
| `hintsLeft()`, `[data-pl-hint]` | ghost phone | the card under the phone drops a hint once its control is used |
| `.pl-sr` | overlay | a status line a screen reader hears when the phone joins |

**The connect moment, in order.** At 0 ms `data-pl-state` becomes `linked`. The spectral light and "It moves." fade in over 120 ms, so both are fully there before 200 ms. The QR code and the words that no longer matter fade out in 160 ms; the steps stay, with step 1 ticked and step 2 current, in `--spectral`. The planchette turns 12 degrees in 400 ms and one ring leaves the window in 700 ms. After the hold (900 ms for a phone, 350 ms for the ghost phone) the overlay lifts: opacity to 0 and the pair up 44 px, 400 ms. With reduced motion every one of these is a single instant change.

**Motion rules.** Every `transition` and `animation` is in one block at the end of `kit.css`, inside `prefers-reduced-motion: no-preference`. Only transform and opacity move. Nothing but the loader starts unseen and waits for an animation: a tab whose animations are not running must still show the code and the words. `tests/unit/screen-css.test.ts` checks all three from the file.

**Contrast.** Computed from the 8-bit token values and written at the top of `kit.css`; the same test recomputes them. The notice plaque is `--bone` on `--ink-2`, 14.8:1, both lines.

**What "the room opens" means here.** `host()` resolves only when a phone connects, so the screen cannot tell when the broker has the room. The loader covers the one wait the screen can see: the QR drawing code arriving. The room code and the words never wait.

**Ghost phone, what the first look changed.** The drawing leans 0.14 degrees for a degree of steer (about 6 degrees at full lock), so the corners of the wide phone stay inside its 20 px margin. The hint card sits above the phone, so the phone does not jump when the card goes.

**Not done in round 2.** No new token was needed. The status the apps show about the phone (for example the Clicker's own text in its bar) is theirs; the kit's one status piece is the reconnecting notice.

## Testing strategy

- `tests/unit/screen-session.test.ts`: the table above, one example per row.
- `tests/unit/screen-connect.test.ts`: `openPad` with the doubles from `kit/src/screen/testing.ts` (a clock moved by hand, a UI that records calls, transports whose `host()` the test settles) and `ghostOnChannel` over the real `loopbackPair` as the scripted phone: resolves on `hello`; payloads of each event; unsubscribe; `close()`; out-of-order frames dropped; `vibrate` with and without the cap; `unavailable-id` picks a new room; reconnect attempts at 1 s, 3 s, 7 s on the hand-moved clock; give-up at 20 s; rescan and ghost after give-up; liveness hang-up.
- `tests/unit/screen-virtual.test.ts`: poses, key map, hints, the client's `hello` and `pong`.
- `tests/unit/screen-qr.test.ts`, `screen-emitter.test.ts`, `screen-pipeline.test.ts`.
- `tests/property/screen-*.property.test.ts`: properties 1 to 15.
- Not automated (DOM): `overlay.ts`, `virtual-phone.ts`, `kit.css`. Checked by hand in the browser at 1280x720 and 1024x600: the frame, the QR scanning from a phone, focus rings, reduced motion, the ghost phone's keys in both apps.

## Note: the hosted module (issue #81)

`pageEnv` in `kit/src/screen/index.ts` takes the pairing origin from `pairOrigin(window.location.origin, import.meta.url)` (`kit/src/screen/pair-origin.ts`). When the kit is loaded from `/kit/hallowand.js` on another site, or by a file opened from disk, the QR code points at the phone page on the module's site. A page that loads the kit from its own origin gets exactly the old behaviour. Tests: `tests/unit/kit-standalone.test.ts`.
