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
        ├── forget.ts           pure  "Forget my notes" (storage injected)
        ├── adapter.ts          the only file that touches ../logic and ../pdf
        ├── tokens.ts           reads tokens.css variables once (getComputedStyle)
        ├── dom.ts              tiny element helper
        ├── decor.ts            start screen dressing: moon, bats, cobweb, fog, candle (SVG in code)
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
export function toRgba(colour: Rgb, alpha: number): string;              // "rgba(125, 255, 200, 0.5)"

export interface KeyedStorage { readonly length: number; key(index: number): string | null; removeItem(key: string): void }
export interface ForgetResult { readonly removed: number; readonly ok: boolean }
export function forgetNotes(storage: KeyedStorage | null, prefix: string): ForgetResult;   // never throws; '' removes nothing
```

### `view/adapter.ts` (the only touch point with issue #8)

```ts
export * as logic from '../logic';                         // deck, notes, notes storage, timer, clock, ink
export type { Deck, InkPoint, InkState, Notes, NotesStorage, Stroke, Timer } from '../logic';
export type LoadedDeck = LoadedPdf;                        // type-only import from '../pdf'
export type DeckSource = PdfSource;

export class DeckOpenError extends Error {}                // a message that is safe to show
export const MESSAGE_NOT_A_PDF: string;
export const MESSAGE_WOULD_NOT_OPEN: string;
export const MESSAGE_NO_READER: string;                    // the lazy chunk did not load
export function openDeck(source: DeckSource): Promise<LoadedDeck>;      // (await import('../pdf')).loadPdf
export function openSampleDeck(): Promise<LoadedDeck>;                  // (await import('../pdf')).loadSampleDeck
export function builtInNotes(deck: LoadedDeck): Notes | null;           // sampleDeckNotes() for the sample deck, else null
export function startingNotes(saved: Notes, withDeck: Notes | null): Notes;   // saved notes win
export function deckErrorMessage(error: unknown): string;
export function looksLikePdf(file: { name: string; type: string }): boolean;
export function phoneThumbnail(url: string): string;       // '' when longer than THUMBNAIL_MAX_CHARS
export const NOTES_KEY_PREFIX: string;                     // notesKey('')
```

Issue #8 is on `main`, so the adapter uses plain imports and the compiler checks every call.

- `../logic` is pure and small: it is imported directly and re-exported as `logic`.
- The `../pdf` barrel pulls in pdf.js, so it is only reached through `await import('../pdf')`, when a deck is opened. Types come from it with `import type`, which leaves no code behind. A unit test reads `adapter.ts` and fails if a value import of the barrel appears.
- `THUMBNAIL_MAX_CHARS` comes from `../pdf/thumbnail-ladder`, a pure file, so the import stays cheap.
- The sample deck is opened with `loadSampleDeck()`. No path to the PDF is written here. Its built-in notes (`sampleDeckNotes()`, issue #26) are remembered for that deck object; the presenter starts with them only when nothing is saved for the deck (9.10). They are written to storage only once the presenter edits a note.
- The stand-in that filled in while issue #8 was on another branch (`view/stand-in/`) has been deleted.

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
export interface StageBox extends Size { readonly pixelRatio: number }
export function createSlideLayer(deck: LoadedDeck, stage: () => StageBox, reducedMotion: () => boolean): SlideLayer;
```

Two stacked canvases. A request renders into the hidden canvas, then swaps the `is-shown` class; CSS fades opacity in 240 ms with `var(--ease)`. A request counter makes the last request win (2.6). If a request arrives while the last fade is still running, `settle()` adds `is-instant` and forces a style flush first: the canvas on show becomes solid and the other one hidden at once, so the one about to be redrawn is never visible. `rerender` draws into the hidden canvas and swaps with no fade, so a resize never flashes an empty slide. The presenter passes `pixelRatio: min(devicePixelRatio, 2)` and redraws only when the stage's width, height or pixel ratio really changed.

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

One canvas over the whole stage, backing size = stage × device pixel ratio. Draw order: ink strokes (ink under-stroke, then spectral), spotlight (one radial gradient: clear inside 80% of the radius, `--ink` at 90% alpha from the radius outward, and a thin `--spectral` rim so the circle reads on a dark slide; the radius starts at 22% of the stage's shorter side; no compositing tricks, so ink outside the circle is dimmed too), laser trail (a will-o'-the-wisp: three `--spectral` layers from wide and faint to narrow and bright over one faint `--ink` layer, fading over 420 ms; segments have flat ends so the faint layers do not pile up into a solid line), laser dot (soft glow, a solid 3 px `--ink` outline, `--spectral` core, small `--bone` centre). The frame loop runs only while something is moving (trail not empty, laser fading, pulse running) or dirty; otherwise it sleeps.

### `view/phone.ts`

```ts
// pairing: the kit's overlay is up. waiting: the presenter put it away; a phone can still join.
// failed: connect() said no; summon() tries again.
export type PhoneStatus = 'none' | 'pairing' | 'waiting' | 'failed' | 'connected' | 'reconnecting' | 'closed';
export interface PhoneHandlers {
  onAction(action: Action): void;
  onPoint(point: UnitPoint | null): void;        // null when the phone points off screen
  onStatus(status: PhoneStatus): void;
}
export interface Phone {
  readonly status: PhoneStatus;
  summon(): void;                                // call connect() if no pad (or the pad gave up) and not already pairing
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

The start screen fits 1280 × 720 with no scroll: the key list is two keys to a row (key, label, key, label), vertical padding is `clamp(20px, 4vh, 48px)`, the headline is `clamp(2rem, 3.6vw, 3.25rem)`. Key caps and labels stay at 18 px; labels are `--bone`, not `--bone-dim`, because fog passes behind them.

**Start screen dressing** (`decor.ts`, styles in `clicker.css`; the owner asked for a heavy Halloween feel): a full moon behind the heading (a `--bone` disc at 15 to 17% over `--ink`, which keeps the headline above 10:1) with three `--ink` bats across its top, clear of the text; a cobweb in the top right corner (`cobwebPath`, `--bone-dim` threads at 40%); two layers of low fog along the bottom 190 px (`--bone-dim` at 7 to 9%); a lit candle in the bottom right corner of the drop area (`--bone` wax, `--ember` flame). Motion: fog drifts sideways (70 s and 110 s loops), bats bob, the flame flickers; all are `transform` and `opacity` only and all sit inside `prefers-reduced-motion: no-preference`, so reduced motion gets the same picture standing still. Under 860 px the moon and bats step out; under 520 px the candle does too. The presenter stage has none of this.

**Presenter view**: the stage is `100dvh`. The chrome is one bar, 64 px tall, on `--ink` at 92% with a 1 px `--ink-3` top border; text 18 px, numbers in mono with tabular figures. Keep-clear rule: when hidden, the chrome covers nothing; when shown it covers at most the bottom 64 px. The hint card sits in the bottom right corner, 16 px from the edge and above the bar, at most 400 px wide, and only while a phone is connected; the target mark is 72 px at the stage centre and shows only with the card. The notes panel is 400 px wide on the right edge (full width on a narrower stage): the title with previous and next slide steps, the text area, one help line, a status line, then "Done" and "Forget my notes". "Forget my notes" swaps the two buttons for one question with "Forget them" and "Keep them"; focus lands on "Keep them".

States drawn: start (idle, drag-over, opening, error), presenter (chrome shown, chrome hidden, spotlight, inking, notes open, hint, pairing layer, fullscreen), phone status (none, pairing, waiting, failed, connected, reconnecting, closed), notes (typing, not stored, forget asked, forgotten), focus on every control.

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
| The PDF reader did not load | "The PDF reader did not load. Reload the page and try again." |
| Hint (only with a phone connected) | "Aim at the centre and tap re-centre." + small "(this tells the spirits which way is straight ahead)" + "Got it" |
| Phone status in the chrome | pairing: "Waiting for a phone" · connected: "Phone connected" · reconnecting: "Calling the phone back" · failed: "No phone found" · none, waiting, closed: nothing, only the "Summon a phone" control. The longer lines of `design.md` ("Scan to summon your phone.", "It moves.", "The spirits wandered off...", "No answer from the other side...") are the kit's to show in its overlay and toasts, so the chrome does not repeat them. |
| Pairing layer | "Present with the keyboard and mouse" + key cap `Esc` |
| Notes panel | "Notes for slide 3" · placeholder "Type or paste what you want to say on this slide." · "Shown on your phone. Saved in this browser only." |
| Notes cannot be stored | "This browser will not store notes. They last until you close this deck." · "These notes could not be saved in this browser. They last until you close this deck." |
| Forget my notes | "Forget my notes" · "Forget every note saved in this browser, for every deck?" · "Forget them" · "Keep them" · "Notes forgotten." · "The browser would not clear the notes. Remove the data for this site in the browser settings to be sure." |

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
- **Property 13: Colour strings are well formed.** For any `r`, `g`, `b` in 0..255, `parseHex` of the six-digit hex gives the same numbers back, and for any double alpha `toRgba` matches `/^rgba\(\d+, \d+, \d+, (0|1|0\.\d+)\)$/`. For any string `parseHex` does not throw. *Validates: 11.1.*
- **Property 14: Forgetting removes the notes and nothing else.** For any non-empty prefix and any set of stored keys, after `forgetNotes` no key starts with the prefix, every other key and its value are unchanged and in the same order, `removed` is the number of keys that went, and a second call removes nothing. *Validates: 9.7, 9.8.*
- **Property 15: The loader never goes back.** For any stage and any two times `a <= b`, `loadProgress(stage, a) <= loadProgress(stage, b)`; every value of an earlier stage is at most every value of a later one; `loadPercent` is a whole number in 0..99 until the stage is `done` and 100 then; `litMarks` is in 0..`marks`, and equals `marks` only when done. (13.1)
- **Property 16: Lessons come once and in order.** For any set of lessons already taught, `nextLesson` is the first of `LESSONS` not in the set, or `null` when all are; `markTaught` never removes a lesson; what `writeTaught` stores, `readTaught` gives back. A storage that throws is covered by a unit test. (13.9)
- **Property 17: The spotlight eases inside its ends.** For any `from` and `to` in 0..1 and any time, `spotlightAmount` is between `from` and `to`, equals `from` at 0 ms and `to` from `SPOTLIGHT_EASE_MS` on, and never moves away from `to` as time grows. (13.6)
- **Property 18: Ink is thin at its ends and whole.** For any point count, `inkWidth` is in `INK_MIN_WIDTH`..1 and is the same from either end; `inkRuns` covers every point from the first to the last with no gap, each run starting on the last point of the one before. (13.12)
- **Property 19: One source leads the laser.** For any holds, any kind of phone and the mouse on or off the stage, `pointAllowed` lets at least one of `mouse` and `phone` through; while something is drawing and the mouse is on the stage it never lets both through; the mouse always keeps a stroke it started; the virtual phone never competes with the mouse it copies. (13.12)

## Round 2: look and feel (issue #46)

Requirement 13. Nothing here changes the layout the phone gets or what a key does; it changes how the screen shows it.

- **New pure files.** `view/loader.ts` (stages `reader`, `file`, `slide`, `done`; each has a span of the ring and creeps towards its end, so the ring moves while a slow step runs and never goes back), `view/coach.ts` (the lesson order `next`, `draw`, `spotlight`, `notes`, their copy, and the set kept in `localStorage` under `planchette.clicker.taught`), `view/ink-shape.ts` (stroke width by place along the stroke, and the runs the canvas draws). `view/spotlight.ts` gains `spotlightAmount`. `view/actions.ts` gains the `?` key and the `keys` action.
- **Loader.** `view/loader-view.ts` builds one element: the planchette mark inside a ring of 24 marks, a status line and a percentage. Marks are lit by a class; only opacity changes. The start screen swaps the drop area's idle face for it while a deck opens, and `adapter.ts` reports the stage (`reader` before the lazy import, `file` before the PDF is read). The stage shows the same loader, at `slide`, until the first slide is drawn.
- **Start screen.** One hero: the drop area, a raised plaque with a seal, one filled button ("Choose a PDF") and one quiet one ("Try the sample deck"). The left column says what happens in three numbered steps and one line for a presenter with no phone. Depth is four layers behind the content: a warm pool of light, fog, grain (browser noise, drawn once) and a vignette. Dragging a file over the window lifts the plaque and swaps its title.
- **Changes of state.** A slide change sets `data-dir` on `.ck-slides`; CSS brings the new canvas in from that side over 300 ms. Panels and cards (notes, hint, lesson card, keys sheet) come in over 260 ms; to leave, `presenter.ts` adds `is-leaving` for 180 ms and then hides the element. The spotlight eases on the canvas with `spotlightAmount`. Every animation and transition sits inside `@media (prefers-reduced-motion: no-preference)`, and the script side checks the same query, so with reduced motion each change is instant and complete.
- **The bar.** Three plaques, each a `role="group"` with a name: "Slides and time", "Tools", "Phone and screen". The timer is the largest text in the bar; a small "paused" word sits beside it while it is stopped. The phone read-out has a dot that changes with the status.
- **Teaching.** One lesson card at a time, the first not yet taught, shown 1.4 s after the screen is quiet and never over an open panel or the pairing layer. Doing the thing, or "Got it", teaches it. The `?` key and the "Keys" button open a sheet with every key; it shares the one-panel-at-a-time rule with the notes panel.
- **The connect moment.** The kit shows "It moves." on its own layer. When that lifts, the stage draws one wide ring from its middle, the bar's phone mark rings once, and the first point from the phone lands with two rings. The canvas keeps a short list of rings in flight, one of each kind at most, so the wide ring and the landing rings can show together. The first mouse move of a session lands the same way.
- **Ink and trail.** A stroke is drawn as runs of one width each, thin at both ends (down to 0.42 of the full width over 7 points), with a dark under-stroke so it reads on any slide. `view/holds.ts` gains `pointAllowed(source, context)`: every point from the mouse or the phone asks it first. Seen in the browser before this rule: with the virtual phone connected, a mouse stroke took points from the mouse and from the phone's smoothed copy of it, and came out jagged.
- **Hooks.** Every button label, aria label and data attribute from round 1 is kept, except that the start screen's static key list (`section.ck-keys-block`) is gone: the keys sheet replaces it.


## Error handling

- Pure helpers never throw; bad numbers are clamped or ignored.
- Opening a deck: a failure keeps the start screen, shows one sentence (`deckErrorMessage`), and re-enables the controls.
- Rendering a slide: a failure keeps the last slide and writes one `[planchette]` warning (2.8).
- `connect()`: any failure sets the status to `failed` (the chrome says "No phone found" and keeps "Summon a phone"), removes the pairing layer and writes one `[planchette]` warning, once (6.7).
- Storage: `localStorage` is reached through `try`; without it the hint shows each session and notes are kept in memory, and the notes panel says so (9.6). `saveNotes` returning false shows the same kind of line. `forgetNotes` never throws and reports a refusal (9.9).
- A thumbnail that is too long for one message is not sent (6.5).
- A file dropped on the presenter view is swallowed, so the browser does not open it in place of the app (1.10).
- Fullscreen: `requestFullscreen` rejections are swallowed; the control hides where the API is missing.

## What this relies on in other issues

Issue #8 (deck logic and PDF, on `main` since 895c819). Read from the code, not assumed:

1. `renderPage` sets the canvas's backing size and CSS size to the fitted slide, so the view centres the canvas with CSS and reads the aspect from it. It clears the canvas, which is why the new slide is drawn on the second canvas.
2. `extendStroke` on a slide with no open stroke begins one, so the view only calls `extendStroke` and `endStroke`.
3. `saveNotes` with no notes left removes the stored entry, and every key starts with `notesKey('')`; "Forget my notes" relies on that prefix.
4. `renderThumbnail` rejects for an index outside the deck, so the view asks only when a next slide exists.

Issue #4 (`connect()`), still assumed: its branch held only the spec when this was written, and `connect()` on `main` rejects.

5. `connect()` draws its pairing overlay inside `mount` and removes it itself when a pad connects. The view gives it a dedicated, positioned element that covers the stage.
6. Hiding that element (`hidden`) is enough to get the overlay out of the way when the presenter presses `Esc`; the pending promise is kept, so a phone that scans later still connects.
7. An `image` display accepts an empty string to mean "no picture".
8. The virtual phone uses the number keys `1` to `5` for the zones and the mouse for `point`; the view therefore uses no number keys, and treats mouse and `point` as the same laser.
9. The virtual phone is an element with class `pl-ghost` inside the mount, 208 px wide and 368 px tall, 20 px from the right edge, and the kit reads `--pl-ghost-right`, `--pl-ghost-bottom`, `--pl-ghost-left` and `--pl-ghost-top` from the mount (read on `origin/task/4-kit-screen`, `kit/styles/kit.css`). `clicker.css` sets `--pl-ghost-bottom: 84px` on `.ck-pairing`: the 64 px bar plus 20 px. A custom property does nothing until the kit reads it. The bar has no extra padding. The kit's class is only read, in `:has()` selectors and only while the mount is not hidden: while the phone is there the hint sits at `right: 246px`, and the notes panel opens on the left edge, because a 400 px panel on the right would sit under the phone (10.6).
10. When the pad reports `closed`, `phone.ts` keeps the pad and its three handlers and only forgets which read-outs it has sent. If the kit's "Scan again" brings the same pad back, its `connected` status flows through as before. `summon()` with a pad that reports `closed` unsubscribes, calls `close()` on it and calls `connect()` again (6.12).
11. `keyAction` takes `handled` (`event.defaultPrevented`) and maps a handled key to nothing. The virtual phone listens in the capture phase and prevents the default for the number keys it uses, so the view never acts on a key the phone took (8.2).

## Testing strategy

- Unit tests (`tests/unit/clicker-view.test.ts`): worked examples for every pure helper, the exact `CLICKER_LAYOUT` of issue #9, every key in Requirement 8.1, and a text scan of `apps/clicker/src/view/*.ts` and `clicker.css` that fails on a colour literal outside `tokens.ts`, on `console.log`, on `@ts-ignore`, and on an import of `../logic` or `../pdf` outside `adapter.ts`. Also: `forgetNotes` against what `saveNotes` really wrote, the adapter's messages and thumbnail limit, and a scan that keeps the `pdf` barrel behind the lazy import.
- Property tests: Properties 1 to 19 above.
- Not unit-tested (DOM and canvas): `start-screen.ts`, `slides.ts`, `overlay.ts`, `presenter.ts`, `phone.ts`, `tokens.ts`. They are kept thin and are checked by hand in the browser, with pictures, before the pull request.

## Back to the kit (issue #85, requirement 15)

```ts
// view/kit-line.ts: pure, no DOM
export const KIT_LINE_LEAD = 'Built with the Hallowand kit.';
export const KIT_LINE_LINK = 'Open this controller in the Workshop';
export const KIT_LINE_HREF = '/kit/workshop/?start=remote';
```

- `start-screen.ts` builds `p.ck-kit` from these: the lead, a space, then `a.ck-kit-link`. It sits in the left column, right after `p.ck-nophone`, so it is read after the steps and far from the drop area's two buttons.
- `.ck-kit` is 1rem in `--bone-dim`; `.ck-kit-link` is `--bone`, underlined like `.ck-button-quiet`, at least 44 px tall, with the spectral focus ring.
- The start screen is removed (`screen.remove()`) when a deck opens, so the line is never on the page while presenting. `presenter.ts` does not import `kit-line.ts`; a test checks that.
- `?start=remote` names the Workshop's slide remote preset (issue #81). Until that lands the Workshop opens on its default.

## The notes help line (issue #100)

The words move into a small pure module, `view/notes-copy.ts` (`NOTES_HELP`), so a test can read them without a DOM, the same way as `kit-line.ts`. `presenter.ts` uses the constant. The text does not change with the phone state: one sentence that is true in both states is simpler than a line that has to keep in step with pairing.
