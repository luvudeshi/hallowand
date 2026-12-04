# Design: kit-pad

Implements `requirements.md` in this folder. The contract in `kit/src/types.ts` and the message shapes in `kit/src/protocol.ts` are used as they are and not changed.

## Overview

```
 URL ──► readQuery ──┐
 taps, pointers ─────┤                         ┌─► view.render(model)      (DOM, thin)
 channel text ─ decode ─► reduce(model, event) ┤
 motion frames ──────┤      pure, never throws └─► effects: join, send, vibrate,
 resize, visibility ─┘                              sensors on/off, wake lock, hang up
```

The page is one pure reducer plus two thin shells. `main.ts` turns browser events into `PadEvent`s and runs the `PadEffect`s. `view.ts` draws the model. Everything a test can reach is in the pure modules: where zones go, which zone a point hits, which way the stage turns, what each message does.

## Architecture

```
kit/pad/index.html          entry, loads kit/src/pad/main.ts
kit/styles/pad.css          all pad styles, tokens only
kit/src/pad/
  copy.ts                   every string a person reads                      (pure)
  query.ts                  readQuery                                        (pure)
  geometry.ts               Rect, Size, Insets, side, rotation, coordinate maps (pure)
  plan.ts                   planLayout, hitTest                              (pure)
  display.ts                read-out values and view models                  (pure)
  reducer.ts                PadModel, PadEvent, PadEffect, reduce            (pure)
  sample-layouts.ts         the Last Ride and Clicker reference layouts      (pure)
  kit-adapter.ts            the one file that touches code from #2 and #3
  demo.ts                   in-page stand-in screen for ?demo=
  view.ts                   DOM rendering
  main.ts                   wiring: events in, effects out
tests/unit/pad*.test.ts
tests/property/pad*.property.test.ts
```

## Components and interfaces

### query.ts

```ts
export type DemoName = 'last-ride' | 'clicker';
export interface PadQuery {
  room: string | null;      // a valid room code, or null
  dev: 'tabs' | null;
  demo: DemoName | null;
}
export function readQuery(search: string): PadQuery;   // never throws
```

### geometry.ts

```ts
export interface Size { w: number; h: number }
export interface Point { x: number; y: number }
export interface Rect { x: number; y: number; w: number; h: number }
export interface Insets { top: number; right: number; bottom: number; left: number }
export type Rotation = 0 | 90 | -90;
export type Side = 1 | -1;

export const SIDE_THRESHOLD = 0.35;
export function nextSide(side: Side, up0: number): Side;
export function rotationFor(orientation: PadLayout['orientation'], viewport: Size, side: Side): Rotation;
export function stageSize(viewport: Size, rotation: Rotation): Size;
export function toStage(p: Point, viewport: Size, rotation: Rotation): Point;
export function toViewport(p: Point, viewport: Size, rotation: Rotation): Point;
export function rotateInsets(insets: Insets, rotation: Rotation): Insets;
export function contains(r: Rect, p: Point): boolean;      // half-open: [x, x+w) × [y, y+h)
```

Why `up[0] > 0` means 90 degrees: with the top edge to the user's left, the device's +x edge points up (`sensors.md`, tilt table). Content must have its own "up" pointing at device +x, which is a clockwise quarter turn, CSS `rotate(90deg)`.

Maps, for a viewport `vw × vh` (stage is `vh × vw` when turned):

| rotation | `toStage(cx, cy)` | stage inset `left, top, right, bottom` taken from viewport |
|---|---|---|
| 0 | `(cx, cy)` | left, top, right, bottom |
| 90 | `(cy, vw − cx)` | top, right, bottom, left |
| −90 | `(vh − cy, cx)` | bottom, left, top, right |

### plan.ts

```ts
export const STRIP_H = 44;
export const MIN_ZONE = 96;
export const PANEL_SHARE = 0.42;        // of the content height on a tall stage

export interface PlacedZone {
  index: number;       // position in layout.zones
  spec: ZoneSpec;
  rect: Rect;          // hit and draw rectangle, may reach the stage edge
  inner: Rect;         // rect ∩ safe rect: where the label goes
}
export interface PadPlan {
  rotation: Rotation;
  stage: Size;
  shape: 'tall' | 'wide';
  safe: Rect;
  strip: Rect;
  panel: Rect | null;
  zones: PlacedZone[];
}
export function planLayout(layout: PadLayout, viewport: Size, viewportInsets: Insets, side: Side): PadPlan;
export function hitTest(plan: PadPlan, p: Point): PlacedZone | null;   // p in stage coordinates
```

Placement (requirement 4):

```
tall stage                         wide stage
┌──────────────────────┐           ┌────────────────────────────────────────┐
│ strip                │           │ strip                                  │
├──────────────────────┤           ├────────┬───────────┬─────────┬─────────┤
│ panel (read-outs)    │           │        │           │  top    │         │
├──────┬────────┬──────┤           │  left  │  panel    │  center │  right  │
│      │  top   │      │           │        │           │  bottom │         │
│ left │ center │ right│           └────────┴───────────┴─────────┴─────────┘
│      │ bottom │      │
└──────┴────────┴──────┘
```

- Columns are split by weight: `left` 1, panel 1.4 (wide only), middle 1.2, `right` 1. A column with nothing in it is left out.
- Inside a column, zones are stacked evenly. The middle stack is ordered `top`, then `center` and `full`, then `bottom`; inside one area, layout order.
- Cuts are `start + round(total · cumWeight / sumWeight)`, so neighbours share an exact edge: no gap and no overlap.
- Tall stage with read-outs: `panelH = clamp(PANEL_SHARE · content.h, lo, hi)` with `hi = max(0, content.h − rows · MIN_ZONE)`, `lo = min(hi, 120)`, `rows` = the longest stack.
- No zones: the panel takes all the content. No read-outs: there is no panel.
- After placing, any zone edge on the left, right or bottom edge of the safe rect is pushed out to the stage edge (4.7). `inner` keeps the safe part.

Last Ride (the kart race) on a 844 × 390 stage: `brake` is the whole left third, `gas` the whole right third; place, lap, speed, the soul boost meter and status sit between the thumbs.

A notice row: `planLayout(layout, viewport, insets, side, withNotice)` can keep a row under the strip (`plan.notice`), 40, 64 or 88 px high by safe width (one, two or three lines of the no-motion line). The panel and the zones start below it. The reducer asks for it when `showsMotionNotice(model)` is true: the layout names a gesture and motion is denied or unavailable.

Clicker on 390 × 844: slide, timer, next thumbnail and notes on top, out of the thumb's reach; `prev` down the whole left edge, `next` down the whole right edge, `ink`, `recenter`, `spotlight` stacked between them.

### display.ts

```ts
export type DisplayValues = Readonly<Record<string, string | number>>;
export function keepValues(values: DisplayValues, before: readonly DisplaySpec[], after: readonly DisplaySpec[]): DisplayValues;
export function applyPatch(values: DisplayValues, specs: readonly DisplaySpec[], patch: DisplayPatch): DisplayValues;
export function meterFraction(value: string | number | undefined): number;       // 0..1
export function safeImageSrc(value: string | number | undefined): string | null; // data:image/… only
export function readoutText(value: string | number | undefined): string;
export function displayLabel(spec: DisplaySpec): string;
```

`applyPatch` returns the same object when nothing changed, so the view can skip work.

### reducer.ts

```ts
export type Link = 'idle' | 'joining' | 'open' | 'reconnecting' | 'lost' | 'ended' | 'no-table';
export type MotionState = 'unknown' | 'granted' | 'denied' | 'unavailable';

export interface TrackedPointer { zone: string; index: number; x: number; y: number; lit: boolean }  // x, y: 0..1 inside the zone

export interface PadModel {
  readonly room: string | null;
  readonly link: Link;
  readonly attempts: number;            // failed rejoins in a row
  readonly tapped: boolean;
  readonly motion: MotionState;
  readonly canVibrate: boolean;
  readonly helloSent: boolean;
  readonly welcomed: boolean;
  readonly app: string | null;
  readonly layout: PadLayout | null;
  readonly values: DisplayValues;
  readonly viewport: Size;
  readonly insets: Insets;              // viewport frame
  readonly side: Side;
  readonly plan: PadPlan | null;
  readonly zones: ZoneStateLike | null; // owned by the zone helper, opaque here
  readonly pointers: Readonly<Record<string, TrackedPointer>>;
  readonly reading: boolean;            // sensors are on
  readonly clock: number;               // latest phone-clock time seen; stamps the `up` of a forced release
}

export type PadEvent =
  | { type: 'start'; room: string | null; canVibrate: boolean; viewport: Size; insets: Insets }
  | { type: 'code'; input: string }
  | { type: 'tap' }
  | { type: 'permission'; result: 'granted' | 'denied' }
  | { type: 'joined' }
  | { type: 'join-failed'; code: string }
  | { type: 'closed' }
  | { type: 'message'; msg: Message }
  | { type: 'frame'; frame: MotionFrame }
  | { type: 'motion-unavailable' }
  | { type: 'pointer'; phase: 'down' | 'move' | 'up' | 'cancel'; pointer: number; x: number; y: number; t: number }
  | { type: 'resize'; viewport: Size; insets: Insets }
  | { type: 'hidden'; t: number }
  | { type: 'visible' }
  | { type: 'retry' };

export type PadEffect =
  | { type: 'join'; room: string; delayMs: number; retry: boolean }
  | { type: 'send'; msg: PhoneMessage; reliable: boolean }
  | { type: 'vibrate'; pattern: number[] }
  | { type: 'sensors'; on: boolean }
  | { type: 'wake-lock' }
  | { type: 'hang-up' };

export const RETRY_DELAYS_MS: readonly number[];        // [1000, 2000, 4000, 4000, 4000, 4000, 4000], after a drop
export const FIRST_JOIN_DELAYS_MS: readonly number[];   // [1000, 2000], before calling a code wrong
export const RETRY_JOIN_TIMEOUT_MS = 4000;              // joinTimeoutMs for every join with retry: true
export function initialModel(): PadModel;
export function reduce(model: PadModel, event: PadEvent, kit: ZoneKit): [PadModel, PadEffect[]];
export type Screen = 'code' | 'tap' | 'wait' | 'pad' | 'lost' | 'ended';
export function screenOf(model: PadModel): Screen;
export function safePattern(pattern: number | number[]): number[];
export function wantsStream(model: PadModel): boolean;    // 8.1
export function wantsSensors(model: PadModel): boolean;   // 8.3
```

Rules, in the order `reduce` applies them:

1. The event's own change (table below).
2. `hello`: if the link is open, the person has tapped, motion is not `unknown` and `helloSent` is false, add a `send hello` effect and set `helloSent` (3.1, 3.2).
3. Sensors: if `wantsSensors(model)` differs from `model.reading`, add a `sensors` effect and store the new value (8.3).

| Event | Change |
|---|---|
| `start` | Store viewport, insets, `canVibrate`. With a room: link `joining`, effect `join` with no delay. |
| `code` | Valid: store the room, link `joining`, effect `join`. Not valid: link `no-table`. |
| `tap` | `tapped = true`, effect `wake-lock`. |
| `permission` | `motion = granted` or `denied` (only from `unknown`). |
| `joined` | link `open`, `attempts = 0`, `helloSent = false`, `welcomed = false`. |
| `join-failed` | `attempts + 1`. First join: if a `FIRST_JOIN_DELAYS_MS` entry is left (and the code is not `unsupported`), effect `join` with it; else `peer-unavailable` or `timeout` gives `no-table`, anything else `lost`. While reconnecting: if a `RETRY_DELAYS_MS` entry is left, effect `join` with it, else `lost`. Every such join has `retry: true`. |
| `closed` | From `open`: link `reconnecting`, forget pointers, effect `join` after the first delay. From any other link: nothing. |
| `message welcome` | Link open only. Store app, layout, values kept by id and kind, new plan, `welcomed = true`. Release pointers first. |
| `message layout` | After welcome only. Release pointers (sends `up`), then as above. |
| `message display` | After welcome only. `applyPatch`. |
| `message vibrate` | After welcome only, and only if `canVibrate`: effect `vibrate` with `safePattern`. |
| `message ping` | Link open and `helloSent`: effect `send pong`. |
| `message bye` | Link `ended`, forget pointers, effect `hang-up`. |
| other messages | Nothing. |
| `frame` | `side = nextSide(side, up[0])`; if the rotation changes, release pointers and re-plan. If `wantsStream`, effect `send motion` unreliable. |
| `motion-unavailable` | `motion = unavailable` (only from `granted`). |
| `pointer` | Only when welcomed, link open and a plan exists. See below. |
| `resize` | Store, re-plan. If the stage size or rotation changed, release pointers. |
| `hidden` | Release pointers. |
| `visible` | If tapped, effect `wake-lock`. |
| `retry` | From `lost` with a room: link `joining`, `attempts = 0`, effect `join`. |

Pointers: `down` maps the point with `toStage`, runs `hitTest`, and if a zone is hit and the pointer is new, records it and feeds `{ phase: 'down', pointer, zone, t }` to the zone helper. `move` feeds `{ phase: 'move', pointer, inside }` where `inside` means the point still hits the zone it went down on. `up` and `cancel` feed through and forget the pointer. Each event the helper returns becomes a reliable `zone` message. "Release pointers" feeds a `cancel` for every tracked pointer, which makes the helper emit `up` for held `hold` zones. The reducer never reads inside the helper's state.

`screenOf`: `code` when there is no room or the link is `no-table`; `lost`; `ended`; `tap` while not tapped; `pad` once a layout has arrived (it stays up, dimmed, under the reconnecting notice until the next `welcome`); otherwise `wait`.

### view.ts, main.ts, demo.ts (the shells)

`view.ts` exports `createView(root, { onCode, onTap, onRetry })`, which returns `render(model)` and `insets()`. It rebuilds the DOM only when the screen, the layout or the plan changes; otherwise it updates text, `is-down` and the touch point.

- The stage is a box of `plan.stage` size, centred in the viewport and turned with `rotate(90deg)` or `rotate(-90deg)` from `plan.rotation`. That matches `toStage` exactly, so what is drawn is what is hit.
- Strip, panel and zones are placed from the plan's rectangles. A zone's padding is the gap between `rect` and `inner`, so its label stays in the safe part.
- A zone is drawn 4 px inside its rectangle. The glow is a radial gradient centred on `--tx`, `--ty` (the touch point, set by the view) that fades and grows in. Press feedback is local for `tap` zones too, because they send nothing until the tap.
- Small read-outs (`text`, `number`, `meter`) sit in a grid at the top of the panel; `image` and `notes` share the rest, with notes the one element that scrolls.
- While the link is down the last layout stays up under a veil with the "wandered off" line. The "keeps its secrets" line is drawn in `plan.notice`, a row of its own, so it covers nothing and stays up.
- A `meter` read-out fills with the theme's accent. At 1 the view sets `data-full` and the read-out gets a second edge and a soft glow.
- Decoration, all drawn in code from tokens and none of it takes touches: two candles beside the planchette on the tap screen, the planchette as a faint watermark behind the read-outs, a faint cobweb in the bottom-left corner of the stage, an ember edge on a zone with id `gas` and a bone edge on one with id `brake`. Flames, the full meter and the tap screen's window move only by opacity and transform, and only without `prefers-reduced-motion`.
- `insets()` reads `env(safe-area-inset-*)` from a hidden probe element.

`main.ts` holds the model, a small event queue (an effect may cause another event) and the effects:

- `join`: after `delayMs`, make a new transport, pass `joinTimeoutMs: RETRY_JOIN_TIMEOUT_MS` when `retry` is set, and call `join(room)`. A counter drops the answer to an older join and closes its channel.
- `send`: `channel.send(encode(msg), { reliable })` in a `try`.
- `sensors`: `readMotion` is started once, the first time the effect is on, and never stopped. Later the effect only opens and closes a gate, because a restart would begin `seq` at 0 again.
- `vibrate`, `wake-lock`: feature-detected, skipped when missing. The pad does not call the fullscreen or orientation lock APIs at all: the stage is turned with CSS instead.
- The tap handler calls `requestPermission()` first, inside the click, before anything is awaited.
- Pointer events: `pointerdown` on the stage (not in the notes), `pointermove`, `pointerup` and `pointercancel` on the window, timed with `performance.now()`. `visibilitychange`, `pagehide` and `blur` give `hidden`.

`demo.ts` exports `demoTransport(name)`: a transport whose `join` links a `loopbackPair()` to a small scripted screen. It answers `hello` with `welcome` and the sample layout, then feeds read-outs and a short `vibrate` on presses. Last Ride: holding Gas raises speed and slowly fills the soul boost; a shake (acceleration of 14 m/s² or more) or a click on the meter empties it, with a push if it was full; place and lap follow speed and distance. Clicker: slide, timer, a drawn thumbnail and notes from Prev and Next.

### kit-adapter.ts (the only touch point with other issues)

```ts
export type { ZoneTouch } from '../gestures/zones';
export type ZoneStateLike = ZoneState;                 // the helper's own state; the pad never looks inside
export interface ZoneKit {
  emptyZoneState(): ZoneStateLike;
  zoneStep(state: ZoneStateLike, touch: ZoneTouch, zones: readonly ZoneSpec[]): [ZoneStateLike, PadEvents['zone'][]];
}
export const zoneKit: ZoneKit;                         // emptyZoneState and zoneStep from gestures/zones.ts
export { needsPermission, requestPermission, readMotion } from '../sensors';
export { loopbackPair } from '../transport';           // for the ?demo= screen
export type TransportFactory = (options?: { joinTimeoutMs?: number }) => Transport;
export function transportFactory(dev: 'tabs' | null): TransportFactory;   // a new transport per join
export function errorCode(error: unknown): string;     // TransportError.code, or 'failed'
```

Plain imports. While #2 and #3 were still in review the adapter looked the files up with `import.meta.glob` and fell back to stand-ins in `kit/src/pad/standin/`. Both are on `main` now, so the look-ups and the stand-ins are gone (task 13). The reducer still takes the zone helper as an argument, which keeps it a function of its inputs only.

## What the pad relies on in code from other issues

Read from `main` after #18 (transports) and #21 (sensors, gestures) were merged on 4 December, and from the cross-team review on #18. The pad's reducer tests and Property 14 run against the real zone helper. The transports and `readMotion` are only type-checked from the pad's side: using them needs a browser.

1. `kit/src/transport/index.ts` exports `peerTransport(options)` and `broadcastTransport(options)`; both take `joinTimeoutMs`. `join()` rejects with a `TransportError` that has a string `code`.
2. A closed transport stays closed, so the pad makes a new transport for every join.
3. A phone that comes back has a new peer id. While the screen still holds the old channel it turns the phone away, and the phone only learns by `timeout` (15 s by default). So every retry passes `joinTimeoutMs: 4000` and is retried on `timeout` and `peer-unavailable` alike.
4. With `?dev=tabs` both tabs must carry the flag. `join()` announces for 8 s, then rejects with `peer-unavailable`.
5. Messages are not chunked and a failed send closes the connection. The pad only ever sends small messages (`hello`, `motion`, `zone`, `pong`).
6. `Channel.send(data, { reliable: false })` is how motion is sent unreliably.
7. `kit/src/sensors/index.ts` exports `needsPermission()`, `requestPermission(): Promise<'granted' | 'denied'>` (never rejects) and `readMotion(onFrame, { onUnavailable }) → stop`.
8. `kit/src/gestures/zones.ts` exports `emptyZoneState()` and `zoneStep(state, touch, zones) → [state, events]` with the `ZoneTouch` shape above. A `cancel` gives `up` for a held `hold` zone. It ignores touches whose `t` is not finite, so the reducer drops those first. `releaseAll` is not used: a `cancel` per tracked pointer does the same and keeps the pad's own pointer table in step.
9. The zone helper runs on the phone, because the `zone` message in `protocol.ts` already carries `down`, `up` and `tap`.
10. The screen side waits for `hello` after the channel opens (issue #4: "On `hello`: send `welcome`"). The pad joins before the tap to save time, so there can be a pause between the channel opening and `hello`.
11. After a drop the screen hosts the same room code again, so the pad rejoins the same code.

Open question for #4: a sleeping phone may not see its channel close. The screen's ping closes its own end; the pad has no timer of its own yet and relies on `onClose`.

## Data models

`PadModel` above is the whole state of the page. The view keeps no state of its own except element references. `PadPlan` is derived data, stored in the model so that hit-testing and drawing always use the same rectangles.

## Correctness properties

Each is a fast-check test with `numRuns ≥ 200` in `tests/property/pad*.property.test.ts`, named in a comment `// Property N (kit-pad R.C): …`.

**Property 1: At most one zone.** For any layout (any number of zones, any areas, repeated ids), any viewport, insets and side, and any point: zone rectangles do not overlap pairwise, each lies inside the stage, and the number of zones whose rectangle contains the point is 0 or 1 and agrees with `hitTest`. *Validates: 4.1, 4.5.*

**Property 2: No dead gaps.** For any layout with at least one zone and any stage, every point of the safe rect outside the strip and the panel hits exactly one zone. *Validates: 4.3, 4.6.*

**Property 3: Order is kept.** For any layout and stage: every `left` zone lies left of every middle and `right` zone; every `right` zone right of the rest; in the middle stack every `top` zone is above every `center` or `full` zone, which are above every `bottom` zone. *Validates: 4.2, 4.4.*

**Property 4: Reference layouts are thumb-sized.** For the Last Ride and Clicker layouts, any viewport with short side ≥ 360 and long side ≥ 640, any insets up to 59 px on the short edges and 34 px on the long edges, and either side: every zone's `inner` rectangle is at least 96 × 96, and the panel has positive area. *Validates: 4.8, 4.9, 4.10.*

**Property 5: Rotation choice.** For any viewport, side and `up[0]` history: `rotationFor` is 0 for portrait layouts and for viewports wider than tall; otherwise `90 · side`. `nextSide` returns the old side when `|up0| < 0.35` or `up0` is not finite, and the sign of `up0` otherwise. *Validates: 7.1, 7.2, 7.3.*

**Property 6: Coordinates turn exactly.** For any viewport, rotation and point: `toViewport(toStage(p)) = p`; a point inside the viewport maps inside the stage; and a point inside the viewport's safe area maps inside the stage rect given by `rotateInsets`. *Validates: 7.4, 7.5.*

**Property 7: The reducer never throws.** For any sequence of events (every event type, including every message `decode` can return, built from arbitrary layouts, patches and patterns), `reduce` returns without throwing, and the model it returns has a `plan` exactly when it has a layout, and every tracked pointer names a zone of the current layout. *Validates: 9.1, 9.6.*

**Property 8: Motion only when asked.** For any event sequence, a `send motion` effect appears only from a model whose link is open, that has sent `hello`, and whose layout lists at least one gesture; and it is always sent with `reliable: false`, while every other `send` is reliable. *Validates: 8.1, 8.2.*

**Property 9: Hello first, once.** For any event sequence, on each open channel the first `send` effect is `hello`, there is at most one `hello`, and none is sent before both the tap and the permission answer. *Validates: 3.1, 3.2, 3.4.*

**Property 10: Holds balance.** For any event sequence that ends with `hidden`: for each `hold` zone id, on each open channel, the number of `down` messages sent equals the number of `up` messages sent, except that a channel which closed may be owed `up`s; and no pointer stays tracked. *Validates: 5.5, 5.6, 5.7.*

**Property 11: Read-outs stay in bounds.** For any specs and any patch: `applyPatch` only ever holds keys that are ids in the specs; `meterFraction` is within 0..1 for any value; `safeImageSrc` returns null or a string starting with `data:image/`. *Validates: 6.2, 6.3, 6.4.*

**Property 12: Safe vibration.** For any decoded pattern, `safePattern` returns at most 32 whole numbers, each within 0..5000. *Validates: 9.3.*

**Property 13: The URL reader is total.** For any string, `readQuery` does not throw, and `room` is null or passes `isRoomCode`. *Validates: 1.6.*

**Property 15: The notice row covers nothing.** For any layout, viewport, insets and side: without a notice `plan.notice` is null; with one it spans the safe width right under the strip, stays inside the safe rect, and overlaps neither the strip, the panel nor any zone, and zones still do not overlap each other. *Validates: 2.5, 4.1.*

**Property 14: The zone helper keeps the promises the pad relies on.** For any touch sequence on any zones: `tap` zones never give `down` or `up`, `hold` zones never give `tap`, and after a `cancel` for every tracked pointer the `down` and `up` counts match. It runs on `kit/src/gestures/zones.ts` through the adapter. *Validates: 5.2.*

## Error handling

| Situation | Behaviour |
|---|---|
| `r` missing or not a code | Code screen. |
| First join fails: `peer-unavailable`, `timeout` | Code screen with the "No table by that name" line. |
| First join fails otherwise, or rejoins run out | "No answer from the other side" with a button. |
| Channel closes without `bye` | Reconnecting notice over the dimmed pad, timed rejoins. |
| `decode` fails | Dropped. |
| Message in the wrong state | Ignored by the reducer. |
| `send` throws (link gone) | Caught in `main.ts`; the close handler does the rest. |
| Permission denied, or no orientation data | Taps still work; the "keeps its secrets" line gets its own row when the layout names a gesture; `caps.motion` is false if known before `hello`. |
| No `navigator.vibrate`, no `navigator.wakeLock` | Skipped silently. |
| A `display` image that is not a `data:image/` URL | No picture. |

## Testing strategy

- Example tests in `tests/unit/pad*.test.ts`: the two reference layouts at real phone sizes (exact columns), each row of the reducer table, each copy line against the voice table, `readQuery` cases, read-out helpers, the zone helper as the pad uses it.
- Property tests as listed.
- `tests/unit/pad-css.test.ts` reads `kit/styles/pad.css` and `tokens.css` as text: no colour literal, every `var(--x)` has a token, only `opacity` and `transform` are transitioned or animated, and the contrast of each text pair is computed from the token values (11.1, 11.4, 11.5).
- Not automated: `view.ts`, `main.ts`, `demo.ts`. They need a browser and a real phone. `?demo=last-ride` and `?demo=clicker` make them easy to look at.

## Copy that is not in the voice table

The table has no line for these, so they were written in the same voice and need the owner's eye: the code screen ("Find your table.", "The five letters under the code", "Join the table"), the wait line ("Finding your table."), the `bye` line ("The table has gone quiet. Scan again to sit back down."), the retry button ("Call them again"), and the words `hold` and `tap` on zones.

## Look and feel pass (issue #38)

Implements requirements 13 to 16. No contract change and no wire change.

### Design intent

1. Reading this as: a game controller for a first-time player at a party, with a candle-lit séance language, leaning toward carved objects. The phone is a spirit-board tile in the hand, not a settings page.
2. First reflex rejected: neon orange glow on black cards. Second reflex rejected: pumpkins and bats. What is left: dark slabs with engraved glyphs, one ember light that answers the thumb, bone paper for the notes.
3. One hero per screen. Racing: the place, huge in Fraunces. Clicker: the cue card. Everything else is quiet rows with hairlines, no boxes.
4. The accent is spent on what is live: the held pedal, the filling vial, the lit lanterns, the flame in the strip. Nothing else glows.
5. Dials: variance 7, motion 5, density 4. Motion answers the hand (press, tilt, shake). Nothing loops except flames and a full vial.

### reducer.ts (change)

```ts
export type PadEvent =
  | { type: 'start'; room: string | null; canVibrate: boolean; viewport: Size; insets: Insets; needsTap?: boolean }
  | /* … unchanged … */;
```

`start` with `needsTap: false` sets `tapped: true` and `motion: 'granted'` and adds a `wake-lock` effect. Everything after that is the old path: `hello` goes out when the link opens, sensors switch on when the layout asks. `main.ts` passes `needsTap: needsPermission()`.

### dress.ts (new, pure)

```ts
export type Glyph = 'flame' | 'tomb' | 'next' | 'back' | 'eye' | 'quill' | 'planchette';
export type ZoneShape = 'slab' | 'seal' | 'charm';
export type ZoneWeight = 'lead' | 'plain' | 'quiet';
export interface ZoneDress { glyph: Glyph | null; shape: ZoneShape; weight: ZoneWeight }
export function zoneDress(zone: Pick<ZoneSpec, 'id' | 'label'>): ZoneDress;

export type ReadoutRole = 'hero' | 'row' | 'line' | 'meter' | 'image' | 'notes';
export function readoutRoles(display: readonly DisplaySpec[]): ReadoutRole[];
export function splitHero(text: string): { head: string; tail: string };
export function pipsOf(text: string): { lit: number; total: number } | null;
/** SVG path data for each glyph, on a 48 × 48 grid. */
export const GLYPH_PATHS: Readonly<Record<Glyph, readonly string[]>>;
```

### feel.ts (new, pure)

```ts
export interface FeelState { /* smoothed steer and aim, the aim's resting yaw and pitch, the shake state */ }
export interface Feel {
  /** -1..1, + = right side lower. */
  steer: number;
  /** -1..1 each, + = right and + = down. */
  aimX: number;
  aimY: number;
  /** Counts shakes. The view jolts when it rises. */
  jolts: number;
}
export function freshFeel(): FeelState;
export function feelStep(state: FeelState, frame: MotionFrame, layout: Pick<PadLayout, 'orientation'>, side: Side): [FeelState, Feel];
/** For ?demo= on a desktop: a mouse position (0..1 each) as a gentle feel. */
export function feelFromPointer(x: number, y: number, jolts: number): Feel;
```

Steer uses the kit's `tiltAngles` and `rightAxis`, shake uses `shakeStep`, all through `kit-adapter.ts`. The aim is the change of yaw and pitch from a resting value that follows the phone slowly, so the wisp drifts and settles. It is a sign that the page feels the hand, not the pointer's place on the screen.

### view.ts and main.ts (change)

- `PadView` gains `feel(feel: Feel)`. It sets `--feel-x`, `--aim-x`, `--aim-y` on the stage and toggles `is-jolt` for 320 ms. `main.ts` keeps the latest `Feel` and hands it over in the same animation frame as `render`.
- Zones get a face (glyph and plaque) and `data-glyph`, `data-shape`, `data-weight`. Hooks kept: `.pad-zone`, `data-zone`, `data-mode`, `role="button"`, `aria-label`, `aria-pressed`, `.is-down`, `--tx`, `--ty`, `--zw`, `.pad-zone__label`, `.pad-zone__name`, `.pad-zone__mode`.
- The panel is: top row (read-out rows with the hero, vials, framed images), calm lines, the cue card, the horizon. Hooks kept: `.pad-readout`, `data-kind`, `data-display`, `.pad-readout__label`, `.pad-readout__value`, `.pad-meter` with `role="meter"`, `.pad-meter__fill` with `--fill`, `data-full`, `.pad-notes`.
- The meter now fills upward (`scaleY`), because it is a vial.

### Correctness properties (added)

**Property 16: Feel stays in bounds.** For any sequence of frames (any numbers, including NaN and infinities), any orientation and side: `feelStep` does not throw, `steer`, `aimX` and `aimY` are finite and within -1..1, and `jolts` never falls. *Validates: 14.4.*

**Property 17: Dress is total and keeps the label.** For any id and label, `zoneDress` returns one of the listed glyphs or null, with a seal only for `eye` and `quill` and a charm only for `planchette`; and it gives the same answer whatever the case, spaces or hyphens. *Validates: 15.1.*

**Property 18: Hero and lanterns.** For any display list, `readoutRoles` has one role per read-out, at most one hero, and the hero is the first read-out and is never `notes` or `image`. For any text, `splitHero` gives back parts that join to the trimmed text; `pipsOf` is null or has `2 ≤ total ≤ 6` and `0 ≤ lit ≤ total`. *Validates: 16.1, 16.2.*

**Property 19: No tap, same hello.** For any event sequence that begins with a `start` that says no tap is needed, no step shows the tap screen, and the first message on each open channel is still one `hello`. *Validates: 13.1, 13.4.*

## Round 2 (issue #38)

- `dress.ts` gains `waitStep(link, attempts): 'knock' | 'again' | 'heard'` (pure). `copy.ts` gains one line per step, written in the voice of the table: "Knocking.", "Knocking again.", "The table hears you."
- `view.ts`: the wait card's altar holds `.pad-ring` (an SVG circle, `data-step` 1 or 2) around the mark, and a `.pad-card__step` line that `render` updates. When the pad is built for the first time and the link is live, the stage gets `.pad-arrive` ("It moves." on a plaque, `aria-hidden`, the strip already says it for screen readers); a timer removes it after 1600 ms.
- `.pad-meter` gains `.pad-meter__lick`: a full-height wrapper moved by `translateY(calc((1 - var(--fill, 0)) * 100%))` with a small flame at its top edge.
- `pad.css`: the ring turns, the cards rise in, the plaque swells and leaves, the flame flickers. All inside the motion block.

**Property 20: Wait step is total.** For any link state and any attempt count (any number), `waitStep` returns one of the three steps; `heard` only when the link is open; `again` only when the link is not open and attempts is 1 or more. *Validates: 17.2.*

### As built (round 2)

- `--fill` is now set on the glass (`.pad-meter`), not on `.pad-meter__fill`, so the fill and the flame on its surface read the same value. `.pad-meter__fill` still takes it through `var(--fill, 0)`.
- Zones also get `--zh` (the inner height). Glyphs, seals and the charm are sized from the smaller of the width and the height, so a 146 x 138 zone keeps its glyph and its label apart. The label may use the full width of the zone.
- The faint planchette behind the dashboard leans with `--feel-x` too (up to 16 degrees), so the whole dashboard answers a tilt, not only the small one on the horizon.
- Sensors stay driven by the reducer: they switch on when the welcomed layout asks for a gesture, as before. "On by default" means no tap stands in the way of that on phones that need no permission.
- In this desktop browser no motion arrives, so the pad shows the "keeps its secrets" line. That is the honest state. In `?demo=` only, the mouse leans the horizon so the page can be looked at.
