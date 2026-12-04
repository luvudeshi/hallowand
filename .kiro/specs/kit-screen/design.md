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
        deps.ts ── the only file that imports kit/src/gestures and kit/src/transport

 real phone ── peer or broadcast transport ──┐
                                             ├─► Channel ─► driver
 ghost phone ── loopback transport ──────────┘     (same messages, same path)
```

The session is a reducer. It never touches a channel, a timer or the DOM. It gets inputs (text that arrived, an app call, a tick) and returns effects (send this message, emit this event, hang up). The driver carries the effects out. That makes "for any sequence of inputs" a thing a property test can say.

## Files

```
kit/src/index.ts               public: types + connect
kit/src/screen/
  deps.ts                      the one adapter to gestures/ and transport/
  standin/gestures.ts          stand-in until kit-gestures is on main (then deleted)
  standin/transport.ts         stand-in until kit-transport is on main (then deleted)
  copy.ts                      every user-facing string                           (pure)
  emitter.ts                   typed handler lists                                (pure)
  reconnect.ts                 the retry schedule                                 (pure)
  pipeline.ts                  frame → gesture events                             (pure)
  session.ts                   the protocol state machine                         (pure)
  connect.ts                   the driver; builds the Pad
  qr.ts                        QR matrix → SVG path data                          (pure)
  overlay.ts                   pairing overlay DOM
  virtual-model.ts             ghost phone: keys and mouse → MotionFrame          (pure)
  virtual-client.ts            ghost phone: the protocol end (no DOM)
  virtual-phone.ts             ghost phone: drawing, key and mouse listeners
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
  pairing(view: PairingView): void;
  connected(kind: Pad['kind']): void;
  reconnecting(): void;
  gaveUp(view: { virtual: boolean }): void;
  /** The UI calls these. Set by the driver before any other call. */
  bind(actions: { onVirtual(): void; onRescan(): void }): void;
  remove(): void;
}
export interface GhostHandle {
  /** The frame the ghost phone sends when no key is down and the mouse is at the centre. */
  neutralFrame(): MotionFrame;
  stop(): void;
}
export interface GhostStart { transport: Transport; room: string; layout: PadLayout; tuning: Tuning; mount: HTMLElement | null }
export interface ScreenEnv {
  clock: Clock;
  ui: ScreenUi;
  /** Makes the default transport. Called again after a give-up, so a stuck host() can be dropped. */
  makeTransport: () => Transport;
  /** Starts a ghost phone that joins `room` on `transport`. */
  startGhost: (start: GhostStart) => GhostHandle;
  makeLoopback: () => Transport;
  origin: string;        // for pairUrl
  devTabs: boolean;      // ?dev=tabs
  random?: () => number; // for newRoomCode in tests
}
export function openPad(options: ConnectOptions, env: ScreenEnv): Promise<Pad>;
export function connect(options: ConnectOptions): Promise<Pad>;   // builds the env from the browser, or a headless one
```

The driver keeps a generation number. Every `host()` call and every attached channel remembers the generation it was made in. A callback from an older generation is ignored and, if it brings a channel, that channel is closed (2.5). Pressing the ghost button, pressing "Scan again", giving up and `close()` each start a new generation.

A transport the driver made itself is closed (if it has a `close` method) when it is replaced. A transport passed in `options.transport` is never closed by the driver.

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
export function zoneForKey(layout: PadLayout, key: string): ZoneSpec | null;   // '1'..'9'
export interface GhostKeyHint { keys: string[]; does: string }
export function ghostHints(layout: PadLayout): GhostKeyHint[];
```

Poses (formulas from `sensors.md`):

- **Wheel pose**, used when the layout does not name `point`. Landscape: `up = (cos θ, sin θ, 0)`, top edge to the user's left. Portrait: `up = (−sin θ, cos θ, 0)`. θ is the steer angle; + = right side lower. `beta = asin(up[1])`, `gamma = atan2(−up[0], up[2])`, which is the inverse of `upVector`.
- **Remote pose**, used when the layout names `point`. `alpha = (0.5 − aim.x) · 2 · pointYawDeg`, `beta = (0.5 − aim.y) · 2 · pointPitchDeg`, `gamma = θ` (wrist roll steers when the layout also names `tilt`), `up = upVector(beta, gamma)`. `aim` is clamped to −0.5..1.5 so the dot can leave the screen without the angles wrapping.

The neutral frame is θ = 0 and aim at the centre. The first frame the ghost phone sends is neutral, so first-frame calibration (5.5) makes the centre of the mount the centre of the pointer.

### virtual-client.ts

```ts
export interface GhostClient {
  /** Layout and display values as the screen last sent them. */
  readonly layout: PadLayout | null;
  readonly shown: DisplayPatch;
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
export function joinGhost(transport: Transport, room: string, events: Partial<GhostClientEvents>): Promise<GhostClient>;
```

It sends `hello` with `caps { vibrate: true, motion: true }`, answers `ping` with `pong`, and decodes everything with `decode`. The tests use it as the scripted fake phone.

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

Lines the table does not have, written in the same voice: "Scan again" (button), "No camera? Open {host}/kit/pad/ and type the five letters." (under the code), "Open the phone page in a new tab" (`?dev=tabs` link), "Ghost phone" (title on the ghost phone), and the key hints "steer", "shake", "Mouse aims".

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

**Property 10: Unsubscribe is exact.** For any sequence of `on`, unsubscribe and `emit` calls on an emitter, a handler is called for an emit if and only if it was subscribed and not yet unsubscribed when that emit began. After `seal()` no handler is called. *Validates: 7.1, 7.9.*

**Property 11: Ghost frames are consistent.** For any ghost input sequence, layout and tuning, every frame has finite fields, `up` equal to `upVector(beta, gamma)` within 1e-9, and `seq` rising by 1. *Validates: 9.8.*

**Property 12: The ghost phone steers the right way.** For any layout that names `tilt` and any tuning, feeding ghost frames through the pipeline: with no key held `steer` is 0; holding Right never gives a negative `steer` and reaches 1; holding Left is the mirror image. *Validates: 9.3, 5.6.*

**Property 13: The pointer follows the mouse.** For any layout that names `point`, any tuning with `smoothing` 0 and any aim in 0..1, feeding the neutral frame and then the aimed frame through the pipeline gives a `point` within 1e-9 of the aim, with `onScreen` true. *Validates: 9.4, 5.5.*

**Property 14: The retry schedule.** `retryTimes()` starts 1000, 3000, 7000, is strictly increasing, and every time is below `GIVE_UP_MS`. *Validates: 8.2, 8.3.*

**Property 15: QR path covers exactly the dark modules.** For any square boolean matrix, the total area of the rectangles in `qrPath` equals the number of dark modules, and every rectangle lies inside the quiet-zone offset. *Validates: 3.5.*

## Error handling

| Situation | Behaviour |
|---|---|
| Undecodable text | Ignored. Never throws. |
| `hello` with another version | `bye { reason: 'wrong-version' }`; keep waiting. |
| `host()` rejects `unavailable-id` while pairing | New room code, new QR, host again. |
| `host()` rejects otherwise while pairing | Retry on the schedule; then the gave-up state. The ghost phone still works. |
| `host()` rejects while reconnecting | Next attempt on the schedule. |
| Channel closes | `reconnecting`, held zones released, toast shown. |
| No answer for 20 s | `closed`, gave-up state with "Scan again" and the ghost button. |
| Phone silent after it has ponged | Hang up after three unanswered pings; then as "channel closes". |
| Handler throws | One `[planchette]` warning; other handlers still run. |
| `qrcode` fails to load or the address is too long | The frame shows the room code only; the code under it and the typed-code path still work. One `[planchette]` warning. |
| Pad method after `close()` | Does nothing. |

## Assumptions about code that is not on main yet

Each is isolated in `deps.ts`. Checked against `origin/task/2-transport` and `origin/task/3-gestures` on 4 December.

1. **Gestures** (`kit-gestures` design): `tiltStep`, `pointStep`, `shakeStep` are `(state, frame, tuning) → [state, event | null]`; `neutralTilt(layout)`, `freshPointState()`, `calibrate(frame, layout) → { tilt, point }`; `ShakeState` is `{ lastT: number | null }`; `upVector(betaDeg, gammaDeg)`. Point zeroes itself on its first frame.
2. **Transports** (`kit-transport` design): `loopbackTransport()`, `broadcastTransport()`, `peerTransport()` return a `Transport`; `host(room)` resolves when a phone has connected, not when the room is registered; errors carry a string `code`, and `unavailable-id` means "pick another room". The transport object may have a `close()` method that rejects waiting calls. A reconnect is a new `host(room)` call.
3. **Zones** are resolved on the phone: the `zone` message already carries `down`, `up` or `tap` (the merged protocol says so). The screen only checks them (requirement 6).
4. **The phone page** rejoins the same room code after a drop, answers `ping` with `pong`, and reads `?dev=tabs` to pick the broadcast transport.
5. Until the real modules are on `origin/main`, `deps.ts` points at the stand-ins in `kit/src/screen/standin/`. The stand-ins follow the same signatures and the formulas in `sensors.md`. The stand-in for the peer and broadcast transports rejects with `unsupported`, so only the ghost phone and tests can pair until the swap.

## Decisions

- **`status` on close.** `Pad.close()` emits `status closed` (and zone `up`s) during the call, then seals the emitter. An app that tears down on `closed` gets one code path.
- **`closed` is not the end.** After a give-up the same `Pad` comes back to `connected` if the user scans again or borrows the ghost phone. Apps keep their handlers. Only `Pad.close()` is final.
- **Display values are remembered** so a phone that reconnects shows the current slide and notes without the app doing anything.
- **Liveness counts pings, not seconds.** Background tabs throttle timers; counting unanswered pings cannot mistake a slow timer for a dead phone. It only arms after the first `pong`, so a phone page that never pongs is never hung up on.
- **Ghost recenter.** A mouse has no pose to re-zero. `recenter()` on the ghost phone calibrates against its neutral frame, so the dot stays under the mouse.
- **Keys act only for gestures the layout names.** In Clicker (point only) the arrow keys and Space stay free for the app. `preventDefault` is called only for a key the ghost phone used.
- **No pitch keys.** Neither app reads `tilt.pitch`. The ghost phone always sends pitch 0 in the wheel pose.
- **Calibrating on the first frame** follows the kit-gestures design. A real phone is often still upright in portrait at that moment, so an app with a landscape tilt layout should call `pad.recenter()` when play starts.

## Testing strategy

- `tests/unit/screen-session.test.ts`: the table above, one example per row.
- `tests/unit/screen-connect.test.ts`: `openPad` and `connect` with a fake transport and `joinGhost` as the scripted phone: resolves on `hello`; payloads of each event; unsubscribe; `close()`; out-of-order frames dropped; `vibrate` with and without the cap; `unavailable-id` picks a new room; reconnect attempts at 1 s, 3 s, 7 s with fake timers; give-up at 20 s; rescan and ghost after give-up; liveness hang-up.
- `tests/unit/screen-virtual.test.ts`: poses, key map, hints, the client's `hello` and `pong`.
- `tests/unit/screen-qr.test.ts`, `screen-emitter.test.ts`, `screen-pipeline.test.ts`.
- `tests/property/screen-*.property.test.ts`: properties 1 to 15.
- Not automated (DOM): `overlay.ts`, `virtual-phone.ts`, `kit.css`. Checked by hand in the browser at 1280x720 and 1024x600: the frame, the QR scanning from a phone, focus rings, reduced motion, the ghost phone's keys in both apps.
