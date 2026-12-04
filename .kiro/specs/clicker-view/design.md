# Design: clicker-view

Implements `requirements.md` in this folder. Everything lives in `apps/clicker/` and uses only `planchette`, `kit/styles/tokens.css` and, through one adapter file, the modules of `clicker-logic`.

## Overview

Clicker has two screens in one page. The **start screen** takes a PDF (or the sample deck). The **presenter view** is a stage that fills the window: the slide, one overlay canvas for ink, spotlight and laser, and a bar of controls that hides itself. A phone paired through `connect()` sends `point` and `zone` events; the mouse and keyboard send the same actions, so the view has one code path for both.

Design read: a presentation tool for a presenter in front of a room, with a quiet seance-table language, leaning toward precise dark instrument chrome. First reflex rejected: a neon green "hacker" laser UI. Second reflex rejected: cobwebs and pumpkins over the slides. What is left: near-black chrome, one spectral accent spent on the laser and the focus ring, Halloween only in the words. Dials: variance 4, motion 3, density 3.

First-time lens: a judge opens the page, reads one headline, presses "Try the sample deck", moves the mouse and sees the laser, presses `→`, `S` and drags to draw. All of that works with no phone.

## Architecture

```
apps/clicker/
├── index.html                  root element and entry script
├── README.md
└── src/
    ├── main.ts                 imports fonts, tokens.css and clicker.css; boots the app
    └── view/
        ├── geometry.ts         pure  fitRect, stage and slide mappings
        ├── trail.ts            pure  laser trail, laser size and idle fade
        ├── spotlight.ts        pure  spotlight radius and scale steps
        ├── actions.ts          pure  key → action, zone → action
        ├── holds.ts            pure  which hold sources are down
        ├── pad-layout.ts       pure  CLICKER_LAYOUT, slide label, display patch
        ├── presence.ts         pure  when the chrome shows
        ├── hint.ts             pure  first-time hint flag (storage injected)
        ├── color.ts            pure  hex → rgba strings for canvas
        ├── adapter.ts          the only file that touches ../logic and ../pdf
        ├── stand-in/           used only while issue #8 is not on main
        │   ├── stand-in-logic.ts
        │   └── stand-in-deck.ts
        ├── tokens.ts           reads tokens.css variables once (getComputedStyle)
        ├── dom.ts              tiny element helper
        ├── start-screen.ts     DOM
        ├── slides.ts           DOM   two canvases and the cross-fade
        ├── overlay.ts          canvas ink, spotlight, laser
        ├── presenter.ts        DOM   stage, chrome, keys, mouse, notes, timer, hint
        ├── phone.ts            connect() wiring; can fail without breaking anything
        └── clicker.css
tests/unit/clicker-view.test.ts
tests/property/clicker-view.property.test.ts
```

Data flow in the presenter view:

```
keyboard ─ keyAction ─┐
chrome buttons ───────┼─► Action ─► presenter.dispatch ─► logic (deck, ink, notes, timer)
pad zone ─ zoneAction ┘                                  ├─► slides.show(index)        (cross-fade)
mouse move / pad point ─► laser stage point ─► overlay   ├─► overlay.set(...)          (redraw)
                                                         └─► phone.display(slidePatch) (if a pad is there)
```

The presenter keeps the state (`deck`, `ink`, `notes`, `timer`, `holds`, laser point, spotlight scale). Every state object from `clicker-logic` is immutable, so "did it change" is a `===` check.

### Coordinates

- The laser lives in **stage points** (0..1 of the whole stage). This is what `point` events carry, and it lets the dot reach the letterbox bars, which matters on a projector where the slide does not fill the screen.
- Ink is stored in **slide coordinates** (0..1 of the slide rectangle), because that is what `clicker-logic` stores and it survives a resize. `stageUnitToSlideUnit` converts and clamps, so a stroke drawn across a letterbox bar hugs the slide edge.
- The slide rectangle comes from `fitRect(stage, aspect)`. The aspect is read from the slide canvas after each render (`canvas.width / canvas.height`), so pages of different shapes work.

## Components and interfaces

### `view/geometry.ts`

```ts
export interface Size { readonly width: number; readonly height: number }
export interface Rect { readonly x: number; readonly y: number; readonly width: number; readonly height: number }
/** 0..1 from the top-left. */
export interface UnitPoint { readonly x: number; readonly y: number }
/** CSS pixels from the top-left of the stage. */
export interface PixelPoint { readonly x: number; readonly y: number }

export const DEFAULT_ASPECT: number;                      // 16 / 9
export function clamp01(v: number): number;               // NaN → 0, +Infinity → 1, -Infinity → 0
export function fitRect(stage: Size, aspect: number): Rect;
export function unitToStage(p: UnitPoint, stage: Size): PixelPoint;
export function stageUnitToSlideUnit(p: UnitPoint, stage: Size, slide: Rect): UnitPoint;
export function slideUnitToStage(p: UnitPoint, slide: Rect): PixelPoint;
```

Stage sizes that are not finite and positive count as 1. An aspect that is not finite and positive counts as `DEFAULT_ASPECT`. A slide rectangle with zero width or height maps every point to `0`.

### `view/trail.ts`

```ts
export interface TrailPoint { readonly x: number; readonly y: number; readonly t: number }
export type Trail = readonly TrailPoint[];
export interface TrailSegment { readonly from: TrailPoint; readonly to: TrailPoint; readonly alpha: number; readonly width: number }

export const TRAIL_MS = 280;
export const TRAIL_MAX_POINTS = 48;
export const LASER_IDLE_MS = 3000;
export const LASER_FADE_MS = 400;
export const LASER_MIN_RADIUS = 6;
export const LASER_MAX_RADIUS = 16;

export function pushTrail(trail: Trail, p: UnitPoint, t: number): Trail;
export function pruneTrail(trail: Trail, now: number): Trail;      // same array when nothing was dropped
export function trailAlpha(ageMs: number): number;                 // 1 at 0, 0 from TRAIL_MS on
export function trailSegments(trail: Trail, now: number): TrailSegment[];   // oldest first; width is 0..1 of the dot diameter
export function laserOpacity(idleMs: number): number;
export function laserRadius(stage: Size): number;
```

`pushTrail` clamps the point, ignores a point or time that is not finite, starts a new trail if time ran backwards, prunes by age and keeps the newest `TRAIL_MAX_POINTS`. `trailAlpha(age) = (1 - age / TRAIL_MS)²` clamped to 0..1: a soft tail, never negative.

### `view/spotlight.ts`

```ts
export const SPOTLIGHT_MIN_PX = 48;
export const SPOTLIGHT_BASE = 0.2;            // of the stage's shorter side at scale 1
export const SPOTLIGHT_SCALE_MIN = 0.5;
export const SPOTLIGHT_SCALE_MAX = 2.5;
export const SPOTLIGHT_SCALE_STEP = 0.25;

export function spotlightRadius(stage: Size, scale: number): number;
export function stepSpotlightScale(scale: number, direction: -1 | 1): number;
```

The radius is `shorter × SPOTLIGHT_BASE × scale`, kept between `SPOTLIGHT_MIN_PX` and `max(SPOTLIGHT_MIN_PX, shorter / 2)`. The upper bound uses `max` so the two bounds never cross on a tiny stage.

### `view/actions.ts`

```ts
export type HoldName = 'spotlight' | 'ink';
export type Action =
  | { readonly type: 'next' | 'prev' | 'first' | 'last' }
  | { readonly type: 'fullscreen' | 'recenter' | 'spotlight-toggle' | 'clear-ink' | 'notes' | 'timer' | 'escape' | 'summon' | 'close' }
  | { readonly type: 'spotlight-size'; readonly direction: -1 | 1 }
  | { readonly type: 'hold'; readonly hold: HoldName; readonly down: boolean };

export interface KeyInput {
  readonly key: string;                 // KeyboardEvent.key
  readonly ctrlKey?: boolean;
  readonly altKey?: boolean;
  readonly metaKey?: boolean;
  readonly repeat?: boolean;
  readonly inTextField?: boolean;       // focus is in an input, textarea or contenteditable
}
export function keyAction(input: KeyInput): Action | null;
export function zoneAction(id: string, phase: string): Action | null;
```

`keyAction` returns `null` for modified keys and for anything typed in a text field except `Escape`. Auto-repeat is allowed for slide keys only, so holding `S` does not flicker the spotlight. `zoneAction` maps `prev`, `next`, `recenter` on `tap`, and `spotlight`, `ink` on `down` and `up`; everything else is `null`.

### `view/holds.ts`

```ts
export interface Holds {
  readonly spotlightLatched: boolean;   // toggled by S or the control
  readonly spotlightZone: boolean;      // pad zone held
  readonly inkZone: boolean;            // pad zone held
  readonly inkMouse: boolean;           // primary mouse button held on the stage
}
export type HoldEvent =
  | { readonly kind: 'spotlight-toggle' }
  | { readonly kind: 'zone'; readonly hold: HoldName; readonly down: boolean }
  | { readonly kind: 'mouse'; readonly down: boolean }
  | { readonly kind: 'pad-lost' };

export const NO_HOLDS: Holds;
export function applyHold(holds: Holds, event: HoldEvent): Holds;   // same object when nothing changed
export function isSpotlight(holds: Holds): boolean;
export function isInking(holds: Holds): boolean;
```

### `view/pad-layout.ts`

```ts
import type { DisplayPatch, PadLayout } from 'planchette';

export const CLICKER_APP_NAME = 'Clicker';
export const CLICKER_LAYOUT: PadLayout;
export function slideLabel(index: number, pageCount: number): string;      // 0-based index → "3 / 12"
export function slidePatch(input: { index: number; pageCount: number; note: string; nextThumbnail: string }): DisplayPatch;
```

`CLICKER_LAYOUT` is exactly the layout of issue #9:

| Zone id | Label | Area | Mode | | Display id | Kind | Label |
|---|---|---|---|---|---|---|---|
| `prev` | Back | left | tap | | `slide` | text | Slide |
| `next` | Next | right | tap | | `timer` | text | Time |
| `spotlight` | Spotlight | bottom | hold | | `next` | image | Next |
| `ink` | Ink | top | hold | | `notes` | notes | Notes |
| `recenter` | Re-centre | center | tap | | | | |

### `view/presence.ts`, `view/hint.ts`, `view/color.ts`

```ts
export const CHROME_AWAKE_MS = 4000;
export const CHROME_EDGE = 0.14;
export interface ChromeInput {
  readonly now: number;
  readonly lastWakeAt: number;
  readonly pointerY: number | null;     // stage point y, or null when the pointer is away
  readonly focusInside: boolean;
  readonly panelOpen: boolean;
}
export function chromeVisible(input: ChromeInput): boolean;

export interface HintStorage { getItem(key: string): string | null; setItem(key: string, value: string): void }
export const HINT_KEY = 'planchette.clicker.recentred';
export function shouldShowHint(storage: HintStorage | null): boolean;
export function markHintDone(storage: HintStorage | null): boolean;       // false if storage refused

export interface Rgb { readonly r: number; readonly g: number; readonly b: number }
export function parseHex(text: string): Rgb | null;                      // "#rgb" or "#rrggbb"
export function rgba(colour: Rgb, alpha: number): string;                // "rgba(125, 255, 200, 0.5)"
```

### `view/adapter.ts` (the only touch point with issue #8)

```ts
// Types mirrored from .kiro/specs/clicker-logic/design.md
export interface Deck { readonly pageCount: number; readonly index: number }
export interface InkPoint { readonly x: number; readonly y: number }
export interface Stroke { readonly points: readonly InkPoint[] }
export interface InkState { readonly pageCount: number; readonly strokes: Readonly<Record<number, readonly Stroke[]>>; readonly open: number | null }
export interface Timer { readonly running: boolean; readonly accumulatedMs: number; readonly startedAt: number | null }
export interface Notes { readonly pageCount: number; readonly bySlide: Readonly<Record<number, string>> }
export interface NotesStorage { getItem(key: string): string | null; setItem(key: string, value: string): void; removeItem(key: string): void }
export interface RenderBox { width: number; height: number; pixelRatio?: number }
export type DeckSource = File | Blob | ArrayBuffer | Uint8Array;

export interface LoadedDeck {
  readonly pageCount: number;
  readonly hash: string;
  renderPage(index: number, canvas: HTMLCanvasElement, box: RenderBox): Promise<void>;
  renderThumbnail(index: number): Promise<string>;
  destroy(): Promise<void>;
}

export interface LogicApi {
  createDeck(pageCount: number): Deck;
  next(deck: Deck): Deck;
  prev(deck: Deck): Deck;
  goTo(deck: Deck, n: number): Deck;
  createNotes(pageCount: number): Notes;
  setNote(notes: Notes, slide: number, text: string): Notes;
  getNote(notes: Notes, slide: number): string;
  loadNotes(storage: NotesStorage, hash: string, pageCount: number): Notes;
  saveNotes(storage: NotesStorage, hash: string, notes: Notes): boolean;
  createTimer(): Timer;
  startTimer(timer: Timer, now: number): Timer;
  pauseTimer(timer: Timer, now: number): Timer;
  elapsedMs(timer: Timer, now: number): number;
  formatClock(seconds: number): string;
  createInk(pageCount: number): InkState;
  beginStroke(ink: InkState, slide: number, x: number, y: number): InkState;
  extendStroke(ink: InkState, slide: number, x: number, y: number): InkState;
  endStroke(ink: InkState): InkState;
  clearSlide(ink: InkState, slide: number): InkState;
  strokesFor(ink: InkState, slide: number): readonly Stroke[];
}

export const logic: LogicApi;
export const usingStandIn: { readonly logic: boolean; readonly pdf: boolean };
export function openDeck(source: DeckSource): Promise<LoadedDeck>;
export function openSampleDeck(): Promise<LoadedDeck>;
export function deckErrorMessage(error: unknown): string;
```

How the adapter finds the real code while it lives on another branch:

- `import.meta.glob('../logic/index.ts', { eager: true })` and `import.meta.glob('../pdf/index.ts')` (lazy, so pdf.js is only downloaded when a deck is opened). Vite returns an empty object when the file does not exist, so this type-checks and builds on a branch that has no `logic/` or `pdf/` folder, and picks the real modules up with no edit the moment they are there.
- The module found is checked at run time (every function in `LogicApi` must be a function; `loadPdf` must be a function) before it is used. If the check fails, or the file is absent, the adapter uses `stand-in/` and writes one `[planchette]` warning.
- The sample deck is fetched from `new URL('../../public/sample-deck.pdf', import.meta.url)`, so Vite serves it in development and emits it in the build.
- Task 17 replaces the lookup with plain `import` lines and deletes `stand-in/` once issue #8 is on `main`, so the compiler checks the calls.

The stand-in is small and clearly named. `stand-in-logic.ts` implements `LogicApi` in the simplest way that meets the shapes above. `stand-in-deck.ts` is a `LoadedDeck` of six slides drawn in code (three light, three dark, so the laser's outline can be judged), used for "Try the sample deck" and returned with a notice for a dropped PDF, because reading PDFs is issue #8's job and is not copied here.

### `view/tokens.ts`

```ts
export interface CanvasTokens { readonly ink: Rgb; readonly bone: Rgb; readonly spectral: Rgb; readonly fontDisplay: string; readonly fontUi: string; readonly fontMono: string }
export function readTokens(root?: Element): CanvasTokens;     // cached after the first call
```

Reads `--ink`, `--bone`, `--spectral` and the font variables with `getComputedStyle`. If a variable is missing (the stylesheet failed to load) it falls back to a copy of the values in `kit/styles/tokens.css`; that copy is the only place a colour literal appears and a comment names the source.

### `view/slides.ts`

```ts
export interface SlideLayer {
  readonly element: HTMLElement;
  show(index: number): Promise<void>;            // render, then cross-fade; resolves when this request is done or was replaced
  rerender(): Promise<void>;                     // same slide at the new stage size
  aspect(): number;                              // of the slide on screen
  destroy(): void;
}
export function createSlideLayer(deck: LoadedDeck, stage: () => Size & { pixelRatio: number }, reducedMotion: () => boolean): SlideLayer;
```

Two stacked canvases. A request renders into the hidden canvas, then swaps the `is-shown` class; CSS fades opacity in 240 ms with `var(--ease)`. A request counter makes the last request win (2.6). `rerender` draws into the hidden canvas and swaps with no fade, so a resize never flashes an empty slide.

### `view/overlay.ts`

```ts
export interface OverlayState {
  readonly strokes: readonly Stroke[];           // current slide, slide coordinates
  readonly slideRect: Rect;
  readonly laser: UnitPoint | null;              // stage point; null = hidden
  readonly laserMovedAt: number;
  readonly spotlight: boolean;
  readonly spotlightScale: number;
  readonly inking: boolean;
}
export interface Overlay {
  readonly canvas: HTMLCanvasElement;
  resize(stage: Size, pixelRatio: number): void;
  set(patch: Partial<OverlayState>): void;       // marks dirty
  pulse(): void;                                 // one ring at the laser on re-centre
  destroy(): void;
}
export function createOverlay(tokens: CanvasTokens, reducedMotion: () => boolean): Overlay;
```

One canvas over the whole stage, backing size = stage × device pixel ratio. Draw order: ink strokes (ink under-stroke, then spectral), spotlight (one radial gradient: clear inside 82% of the radius, `--ink` at 78% alpha from the radius outward; no compositing tricks, so ink outside the circle is dimmed too), laser trail, laser dot (soft glow, `--ink` ring, `--spectral` core, small `--bone` centre). The frame loop runs only while something is moving (trail not empty, laser fading, pulse running) or dirty; otherwise it sleeps.

### `view/phone.ts`

```ts
export type PhoneStatus = 'none' | 'pairing' | 'connected' | 'reconnecting' | 'closed';
export interface PhoneHandlers {
  onAction(action: Action): void;
  onPoint(point: UnitPoint | null): void;        // null when the phone points off screen
  onStatus(status: PhoneStatus): void;
}
export interface Phone {
  readonly status: PhoneStatus;
  summon(): void;                                // call connect() if no pad and not already pairing
  dismissPairing(): boolean;                     // hide the pairing layer; true if it was showing
  display(patch: DisplayPatch): void;            // no-op without a pad; identical values are not re-sent
  recenter(): void;
  close(): void;
}
export function createPhone(mount: HTMLElement, handlers: PhoneHandlers, connectFn?: typeof connect): Phone;
```

`connectFn` defaults to `connect` from `planchette`; it is a parameter only so the wiring can be exercised without the kit. `summon()` wraps the call in `try` and attaches both a `then` and a `catch`, so a rejection (today's behaviour), a synchronous throw, or a promise that never settles all leave the presenter untouched (6.7).

### `view/presenter.ts` and `view/start-screen.ts`

```ts
export interface PresenterOptions { readonly root: HTMLElement; readonly deck: LoadedDeck; readonly onClose: () => void }
export function openPresenter(options: PresenterOptions): { close(): void };

export interface StartScreenOptions { readonly root: HTMLElement; readonly onDeck: (deck: LoadedDeck) => void }
export function openStartScreen(options: StartScreenOptions): { close(): void };
```

## Screens, with numbers

**Start screen** (checked at 1280 × 720, 1440 × 810, 1920 × 1080 and 390 × 844): a two-column grid that collapses to one column under 860 px. Left: the planchette mark (SVG drawn in code), the headline in `--font-display`, one paragraph, the key list in `--font-mono`. Right: the drop area on `--ink-2`, at least 320 px tall, with "Choose a PDF" (filled `--spectral`, `--ink` text), "Try the sample deck" (outlined), and the privacy line. Body text 18 px or more. No horizontal scroll at 320 px.

**Presenter view**: the stage is `100dvh`. The chrome is one bar, 64 px tall, on `--ink` at 92% with a 1 px `--ink-3` top border; text 18 px, numbers in mono with tabular figures. Keep-clear rule: when hidden, the chrome covers nothing; when shown it covers at most the bottom 64 px. The hint card sits above the bar, at most 420 px wide; the target mark is 72 px at the stage centre. The notes panel is 380 px wide on the right edge (full width under 600 px).

States drawn: start (idle, drag-over, opening, error), presenter (chrome shown, chrome hidden, spotlight, inking, notes open, hint, pairing layer, fullscreen), phone status (none, pairing, connected, reconnecting, closed), focus on every control.

## Copy

| Moment | Text |
|---|---|
| Headline | "No clicker in the room? There is one in your pocket." |
| Under it | "Drop in a PDF. Your phone becomes the laser pointer, the slide clicker and the speaker notes." |
| Drop area | "Drop a PDF here" · drag-over: "Let go. We have it." |
| Privacy line | "The file never leaves this computer." |
| Opening | "Opening the deck." |
| Not a PDF | "That is not a PDF. Drop a .pdf file, or try the sample deck." |
| Loader failed with its own message | the `PdfLoadError` message from `clicker-logic` |
| Any other failure | "That file would not open. Try another PDF, or the sample deck." |
| Hint | "Aim at the centre and tap re-centre." + small "(this tells the spirits which way is straight ahead)" + "No phone: press R." |
| Phone status | none: "No phone" · pairing: "Scan to summon your phone." · connected: "It moves." · reconnecting: "The spirits wandered off. Hold on — calling them back." · closed: "No answer from the other side. Scan again, or use the virtual phone." (the last four are `design.md`'s own lines) |
| Pairing layer | "Esc to present with the keyboard and mouse" |
| Notes panel | "Notes for slide 3" · "Shown on your phone. Saved in this browser only." |

## Correctness properties

Each is a fast-check test with `{ numRuns: 200 }` in `tests/property/clicker-view.property.test.ts`, with a comment naming the property and the requirement.

- **Property 1: The slide rectangle is inside the stage.** For any stage width and height in 1..8000 and any aspect in 0.2..5, `fitRect` returns a rectangle with `x >= 0`, `y >= 0`, `x + width <= stage.width` and `y + height <= stage.height` (within 1e-6), whose `width / height` equals the aspect (within 1e-6), which touches two opposite stage edges, and which is centred. For any double inputs at all (NaN, infinities, negatives) the result is finite. *Validates: 2.1, 2.7.*
- **Property 2: Ink points never leave the slide.** For any stage, any aspect and any stage point with coordinates drawn from all doubles, `stageUnitToSlideUnit` returns `x` and `y` in 0..1, and `slideUnitToStage` of that result lies inside the slide rectangle (within 1e-6). *Validates: 5.3, 3.9.*
- **Property 3: Stage and slide mappings agree.** For any stage point that falls inside the slide rectangle, `slideUnitToStage(stageUnitToSlideUnit(p))` equals `unitToStage(p)` (within 1e-6). For any double inputs `unitToStage` stays within the stage. *Validates: 3.1, 3.9, 5.3.*
- **Property 4: The trail is bounded and fresh.** For any sequence of `pushTrail` calls with non-decreasing times and arbitrary points, the trail has at most `TRAIL_MAX_POINTS` points, every point is at most `TRAIL_MS` older than the newest, times are non-decreasing, and every coordinate is in 0..1. Points or times that are not finite leave the trail unchanged. *Validates: 3.3, 3.4.*
- **Property 5: The trail fades in order.** `trailAlpha` is in 0..1, never increases as age grows, is 1 at age 0 and 0 from `TRAIL_MS` on. For any trail, the `alpha` and `width` of `trailSegments` never decrease from the oldest segment to the newest and stay in 0..1. *Validates: 3.3.*
- **Property 6: Laser size and presence stay in range.** For any stage, `laserRadius` is between 6 and 16. For any idle time, `laserOpacity` is in 0..1, never increases as idle time grows, is 1 up to `LASER_IDLE_MS` and 0 from `LASER_IDLE_MS + LASER_FADE_MS` on. *Validates: 3.7, 3.8.*
- **Property 7: The spotlight radius stays within bounds.** For any stage and any double scale, `spotlightRadius` is finite, at least `SPOTLIGHT_MIN_PX` and at most `max(SPOTLIGHT_MIN_PX, shorter side / 2)`, and does not decrease as the scale grows. For any sequence of steps, `stepSpotlightScale` stays in 0.5..2.5. *Validates: 4.3, 4.4.*
- **Property 8: Ink never sticks.** For any sequence of hold events, `isInking` is true exactly when the last zone-ink event was a press (and no `pad-lost` followed it) or the last mouse event was a press. After releasing both sources it is false. After `pad-lost`, no zone hold is down and the latched spotlight is unchanged. `applyHold` never modifies its input. *Validates: 5.1, 5.2, 5.7, 6.8.*
- **Property 9: Key and zone mapping are total and safe.** For any string key and any flags, `keyAction` does not throw; with `ctrlKey`, `altKey` or `metaKey` it returns `null`; in a text field it returns `null` unless the key is `Escape`. For any strings, `zoneAction` does not throw and returns `null` unless the pair is one of the seven in Requirement 6.2 and 6.3. *Validates: 6.4, 8.2.*
- **Property 10: The slide label is always in range.** For any doubles `index` and `pageCount`, `slideLabel` matches `/^\d+ \/ \d+$/` with `1 <= n <= count`. For an integer index inside an integer count it is exactly `${index + 1} / ${count}`. *Validates: 6.5.*
- **Property 11: Chrome visibility.** `chromeVisible` is true whenever focus is inside, a panel is open, the pointer is within `CHROME_EDGE` of the bottom, or less than `CHROME_AWAKE_MS` has passed since the last wake; it is false when none of those hold. *Validates: 10.1, 10.2.*
- **Property 12: The hint goes away for good and never throws.** For any stored string `shouldShowHint` returns a boolean; after `markHintDone` on a working storage it returns false; with a storage that throws on every call both functions return without throwing. *Validates: 7.3, 7.4.*
- **Property 13: Colour strings are well formed.** For any `r`, `g`, `b` in 0..255, `parseHex` of the six-digit hex gives the same numbers back, and for any double alpha `rgba` matches `/^rgba\(\d+, \d+, \d+, (0|1|0\.\d+)\)$/`. For any string `parseHex` does not throw. *Validates: 11.1.*

## Error handling

- Pure helpers never throw; bad numbers are clamped or ignored.
- Opening a deck: a failure keeps the start screen, shows one sentence (`deckErrorMessage`), and re-enables the controls.
- Rendering a slide: a failure keeps the last slide and writes one `[planchette]` warning (2.8).
- `connect()`: any failure sets the status to `none`, removes the pairing layer and writes one `[planchette]` warning, once (6.7).
- Storage: `localStorage` is reached through `try`; without it the hint shows each session and notes are kept in memory.
- Fullscreen: `requestFullscreen` rejections are swallowed; the control hides where the API is missing.

## Assumptions about code that has not landed

About issue #8 (`origin/task/8-clicker-logic`, read on 4 December; spec, deck, notes, notes storage, timer, clock and ink were pushed, `logic/index.ts` and all of `pdf/` were not):

1. `apps/clicker/src/logic/index.ts` will re-export every function named in `LogicApi` with the signatures in that branch's `design.md`.
2. `apps/clicker/src/pdf/index.ts` will export `loadPdf(source): Promise<LoadedPdf>` and `PdfLoadError`, and `renderPage` will set the canvas's backing size and CSS size to the fitted slide (their requirement 7.3), so the view can centre the canvas with CSS and read the aspect from it.
3. The sample deck will be at `apps/clicker/public/sample-deck.pdf`.
4. `extendStroke` on a slide with no open stroke begins one (their requirement 5.4), so the view only calls `extendStroke` and `endStroke`.

About issue #4 (`connect()`, not pushed when this was written):

5. `connect()` draws its pairing overlay inside `mount` and removes it itself when a pad connects. The view gives it a dedicated, positioned element that covers the stage.
6. Hiding that element (`hidden`) is enough to get the overlay out of the way when the presenter presses `Esc`; the pending promise is kept, so a phone that scans later still connects.
7. An `image` display accepts an empty string to mean "no picture".
8. The virtual phone uses the number keys `1` to `5` for the zones and the mouse for `point`; the view therefore uses no number keys, and treats mouse and `point` as the same laser.

## Testing strategy

- Unit tests (`tests/unit/clicker-view.test.ts`): worked examples for every pure helper, the exact `CLICKER_LAYOUT` of issue #9, every key in Requirement 8.1, and a text scan of `apps/clicker/src/view/*.ts` and `clicker.css` that fails on a colour literal outside `tokens.ts`, on `console.log`, on `@ts-ignore`, and on an import of `../logic` or `../pdf` outside `adapter.ts`.
- Property tests: Properties 1 to 13 above.
- Not unit-tested (DOM and canvas): `start-screen.ts`, `slides.ts`, `overlay.ts`, `presenter.ts`, `phone.ts`, `tokens.ts`. They are kept thin and are checked by hand in the browser, with pictures, before the pull request.
