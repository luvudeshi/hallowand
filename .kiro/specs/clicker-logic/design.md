# Clicker logic — Design

## Overview

Two small folders plus one script. Nothing here draws the presenter screen; the Clicker screen issue imports from `apps/clicker/src/logic` and `apps/clicker/src/pdf` and wires the results to the kit's events (`point`, `zone`) and to `Pad.display`.

```
apps/clicker/
├── public/sample-deck.pdf          generated, committed
└── src/
    ├── logic/                      pure, runs in Node, property-tested
    │   ├── deck.ts                 createDeck, next, prev, goTo
    │   ├── notes.ts                createNotes, setNote, getNote
    │   ├── notes-storage.ts        hashBytes, notesKey, loadNotes, saveNotes
    │   ├── timer.ts                createTimer, startTimer, pauseTimer, resetTimer, elapsedMs
    │   ├── clock.ts                formatClock, parseClock
    │   ├── ink.ts                  createInk, beginStroke, extendStroke, endStroke, clearSlide, clearAllInk, strokesFor
    │   └── index.ts                re-exports
    └── pdf/                        thin DOM + pdfjs code, with pure helpers split out
        ├── fit.ts                  pure: fitBox
        ├── thumbnail-ladder.ts     pure: THUMBNAIL_LADDER, THUMBNAIL_MAX_CHARS
        ├── pdf-load-error.ts       PdfLoadError and its messages
        ├── load-pdf.ts             loadPdf (the only file that imports pdfjs-dist)
        ├── sample-deck.ts          SAMPLE_DECK_URL, loadSampleDeck
        └── index.ts                re-exports
scripts/make-sample-deck.mjs        pdf-lib, deterministic
```

Rules applied from the steering docs:

- `structure.md`: pure logic separate from the DOM; each app has `src/logic/` and, for canvas/DOM, a thin view layer. The `pdf/` folder is the thin layer, with its arithmetic pulled into pure files so it can be tested without a canvas.
- `tech.md`: no network, no DOM and no real timers in tests, so the timer takes `now` as a parameter, storage is injected, and canvas code is not unit-tested (checked by hand instead).
- `product.md` principle 2: PDFs are parsed and rendered in the page; the worker comes from the Vite bundle.
- `design.md` voice: `PdfLoadError` messages are short, say what to do, and never blame.

All state is immutable. Every function returns a new object, or the same object when nothing changed (so a UI can use `===` to skip redraws).

## Interfaces

### `logic/deck.ts`

```ts
export interface Deck {
  readonly pageCount: number;   // integer >= 1
  readonly index: number;       // integer, 0 .. pageCount - 1
}
export function createDeck(pageCount: number): Deck;
export function next(deck: Deck): Deck;
export function prev(deck: Deck): Deck;
export function goTo(deck: Deck, n: number): Deck;   // trunc, clamp; NaN leaves the deck unchanged
```

### `logic/notes.ts`

```ts
export interface Notes {
  readonly pageCount: number;
  readonly bySlide: Readonly<Record<number, string>>;   // only non-blank entries
}
export function createNotes(pageCount: number): Notes;
export function setNote(notes: Notes, slide: number, text: string): Notes;
export function getNote(notes: Notes, slide: number): string;
```

### `logic/notes-storage.ts`

```ts
export interface NotesStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}
export function hashBytes(bytes: Uint8Array): string;           // `${length.toString(16)}-${fnv1a32.toString(16).padStart(8, '0')}`
export function notesKey(hash: string): string;                  // `planchette.clicker.notes.${hash}`
export function loadNotes(storage: NotesStorage, hash: string, pageCount: number): Notes;
export function saveNotes(storage: NotesStorage, hash: string, notes: Notes): boolean;
```

Stored format, version 1: `{"v":1,"notes":{"0":"Welcome everyone","3":"Pause here"}}`. `loadNotes` accepts anything: it parses inside `try`, then keeps only entries whose key is an integer string in range and whose value is a non-blank string.

The hash is FNV-1a (32 bit) over the bytes, prefixed with the byte length in hex. It is not cryptographic and does not need to be: it only separates one of the presenter's decks from another. Using `crypto.subtle.digest` would be stronger but is asynchronous and needs a secure context, and it would make the logic folder depend on a platform API.

### `logic/timer.ts` and `logic/clock.ts`

```ts
export interface Timer {
  readonly running: boolean;
  readonly accumulatedMs: number;      // time banked while paused, >= 0
  readonly startedAt: number | null;   // `now` at last start; null when paused
}
export function createTimer(): Timer;
export function startTimer(timer: Timer, now: number): Timer;
export function pauseTimer(timer: Timer, now: number): Timer;
export function resetTimer(): Timer;
export function elapsedMs(timer: Timer, now: number): number;

export function formatClock(seconds: number): string;      // 0 -> "00:00", 3725 -> "62:05"
export function parseClock(text: string): number | null;   // "62:05" -> 3725
```

`elapsedMs` for a running timer is `accumulatedMs + max(0, now - startedAt)`. Pausing banks `max(0, now - startedAt)`. A non-finite `now` is ignored by `startTimer` (the timer stays paused) and counts as "no time passed" in `pauseTimer` and `elapsedMs`. The screen calls `formatClock(elapsedMs(t, Date.now()) / 1000)`; the logic never reads a clock.

### `logic/ink.ts`

```ts
export interface InkPoint { readonly x: number; readonly y: number }          // 0..1
export interface Stroke   { readonly points: readonly InkPoint[] }
export interface InkState {
  readonly pageCount: number;
  readonly strokes: Readonly<Record<number, readonly Stroke[]>>;
  readonly open: number | null;     // slide that currently has an open stroke
}
export function createInk(pageCount: number): InkState;
export function beginStroke(ink: InkState, slide: number, x: number, y: number): InkState;
export function extendStroke(ink: InkState, slide: number, x: number, y: number): InkState;
export function endStroke(ink: InkState): InkState;
export function clearSlide(ink: InkState, slide: number): InkState;
export function clearAllInk(ink: InkState): InkState;
export function strokesFor(ink: InkState, slide: number): readonly Stroke[];
```

An open stroke is always the last stroke of slide `open`. Coordinates are clamped on the way in, so no later code needs to re-check them. Ink is not persisted (it is a presentation-time scribble).

### `pdf/fit.ts`

```ts
export interface FitResult {
  readonly cssWidth: number;      // fitted size in CSS px
  readonly cssHeight: number;
  readonly pixelWidth: number;    // canvas backing size, integer >= 1
  readonly pixelHeight: number;
  readonly scale: number;         // pdf.js viewport scale: pixelWidth / pageWidth
}
export function fitBox(pageWidth: number, pageHeight: number, boxWidth: number, boxHeight: number, pixelRatio?: number): FitResult;
```

Non-positive or non-finite inputs fall back to 1, and every input is held to 0.001..1 000 000 so nothing can overflow or underflow. The function therefore always returns usable numbers. The scale is derived from `pixelWidth` so the page fills the canvas exactly.

### `pdf/thumbnail-ladder.ts`

```ts
export interface ThumbnailStep { readonly width: number; readonly quality: number }
export const THUMBNAIL_MAX_CHARS = 40_000;
export const THUMBNAIL_LADDER: readonly ThumbnailStep[];
// 320@0.7, 320@0.5, 240@0.5, 240@0.35, 180@0.35, 120@0.3, 80@0.3
```

The limit is on the length of the data URL string, which is what travels to the phone. 40 000 characters is below 40 KB under either definition of KB.

### `pdf/load-pdf.ts`

```ts
export type PdfSource = File | Blob | ArrayBuffer | Uint8Array;

export interface RenderBox { width: number; height: number; pixelRatio?: number }

export interface LoadedPdf {
  readonly pageCount: number;
  readonly hash: string;
  renderPage(index: number, canvas: HTMLCanvasElement, box: RenderBox): Promise<void>;
  renderThumbnail(index: number): Promise<string>;       // data URL, <= THUMBNAIL_MAX_CHARS
  destroy(): Promise<void>;
}
export function loadPdf(source: PdfSource): Promise<LoadedPdf>;

export class PdfLoadError extends Error {}               // in pdf-load-error.ts
```

Implementation notes:

- Worker: `import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'` and assign it to `GlobalWorkerOptions.workerSrc` once. Vite emits the worker as a hashed asset in the build, so nothing is fetched from a CDN.
- Bytes: `File`/`Blob` are read with `arrayBuffer()`. The bytes are copied before they are given to pdf.js, because pdf.js transfers (detaches) the buffer it receives; the copy is what `hashBytes` reads first.
- A `WeakMap<HTMLCanvasElement, RenderTask>` tracks the render in progress per canvas. A new render cancels the old one and the old call swallows pdf.js's `RenderingCancelledException`.
- Thumbnails render to a detached `<canvas>`, encode with `toDataURL('image/jpeg', quality)`, and walk `THUMBNAIL_LADDER` until the result fits. If even the last step is too big (not expected), it is returned anyway rather than failing the presentation.
- Page 0-based in our API; pdf.js `getPage(index + 1)`.
- Errors: pdf.js failures and zero-page documents become `PdfLoadError` with the messages below.

| Case | Message |
|---|---|
| Unreadable or not a PDF | "That file is not a PDF the spirits can read. Try another one." |
| Password-protected | "This PDF is locked. Remove the password and drop it in again." |
| Zero pages | "This PDF has no pages. Try another one." |

### `pdf/sample-deck.ts`

```ts
export const SAMPLE_DECK_URL: string;           // Vite asset URL of apps/clicker/public/sample-deck.pdf
export function loadSampleDeck(): Promise<LoadedPdf>;
```

`vite.config.ts` leaves `publicDir` at its default (`<repo>/public`), so a file in `apps/clicker/public/` is neither served at `/sample-deck.pdf` in dev nor copied to `dist`. The module therefore imports the PDF with `import url from '../../public/sample-deck.pdf?url'`, which Vite resolves in dev and hashes into the build. `loadSampleDeck` fetches that URL (same origin, a file we shipped) and passes the bytes to `loadPdf`. A failed fetch becomes a `PdfLoadError` ("The sample deck did not come through. Reload the page and try again.").

### `scripts/make-sample-deck.mjs`

Run with `npm run deck`. Uses `pdf-lib` and its standard fonts (Times Roman for display, Helvetica for text, Courier for codes) because `design.md`'s Fraunces and IBM Plex would need `@pdf-lib/fontkit`, which is not an approved dependency. Page size 960 × 540 pt. Fixed `creationDate`, `modificationDate`, producer and creator, `useObjectStreams: false`, so output is byte-identical between runs.

| # | Slide | Content |
|---|---|---|
| 1 | Title | "Planchette", "Turn any phone into a motion controller for any web page.", "Scan, tilt, done." with a planchette teardrop glyph |
| 2 | The problem | "A projector, a laptop, and no clicker." |
| 3 | How it works | Three steps: Scan, Tap, Move |
| 4 | What the phone does | Laser pointer, slide clicker, spotlight and ink, speaker notes |
| 5 | Nothing leaves the room | Direct phone to screen, PDF stays in the browser, no accounts, no analytics |
| 6 | Close | "It moves." and "One kit. Two apps: Last Ride and Clicker." |

All text is chosen from characters WinAnsi can encode (checked by the script, which throws on an unencodable string). Colours come from the `design.md` tokens.

## Correctness properties

Each property is a fast-check test with `{ numRuns: 200 }`, in `tests/property/clicker-*.property.test.ts`, with a comment naming the property and requirement.

- **Property 1: The slide index stays in range.** For any page count 1..500 and any sequence of `next`, `prev` and `goTo(n)` with `n` any double (including ±Infinity, NaN and huge values), `0 <= index <= pageCount - 1` and `pageCount` is unchanged. *Validates: Requirements 1.1, 1.3, 1.4, 1.5, 1.6, 1.8.*
- **Property 2: Navigation does what it says.** For `n` in range, `goTo(d, n).index === n`; `goTo` is idempotent; if `index < pageCount - 1` then `prev(next(d))` equals `d`; if `index > 0` then `next(prev(d))` equals `d`; `next` at the last slide and `prev` at slide 0 return the same object. *Validates: 1.3, 1.4, 1.5, 1.9.*
- **Property 3: Page counts are sanitised.** For any double `p`, `createDeck(p)` has an integer `pageCount >= 1` and `index === 0`. *Validates: 1.1, 1.2.*
- **Property 4: Notes write and read.** After `setNote(n, s, text)` with `s` in range and non-blank `text`, `getNote` returns `text` for `s` and the old values for every other slide; with blank text the slide reads as empty; out-of-range slides leave the store unchanged. The input store is never modified. *Validates: 2.2, 2.3, 2.4, 2.5, 2.6.*
- **Property 5: Notes survive a save and load.** For any notes store built from random `setNote` calls and any hash, `loadNotes(storage, hash, pageCount)` after `saveNotes` equals the store; a second hash is unaffected. *Validates: 3.3, 3.4, 3.8.*
- **Property 6: Loading notes never throws and always returns a valid store.** For any string placed under the notes key, `loadNotes` returns a store whose keys are all integers in `0 .. pageCount - 1` and whose values are non-blank strings. With a storage that throws on every call, it returns an empty store and `saveNotes` returns `false`. *Validates: 3.6, 3.7.*
- **Property 7: The hash is stable and distinguishes lengths.** `hashBytes(b)` called twice gives the same string, matches `/^[0-9a-f]+-[0-9a-f]{8}$/`, and differs for byte arrays of different length. *Validates: 3.1, 3.2.*
- **Property 8: The timer adds up.** For any increasing sequence of timestamps and any alternation of start and pause, `elapsedMs` equals the sum of the running intervals, is never negative, and does not decrease as `now` increases without a state change. Repeated start or pause returns the same timer. Timestamps earlier than `startedAt` give the accumulated time only. *Validates: 4.2, 4.3, 4.4, 4.6.*
- **Property 9: The clock formats and round-trips.** For any integer `s` in 0 .. 10⁷, `parseClock(formatClock(s)) === s` and the output matches `/^\d{2,}:[0-5]\d$/`. For any double (including negative, fractional, NaN), the output is a well-formed clock and equals `formatClock(Math.floor(max(0, s)))` when `s` is finite. *Validates: 4.8, 4.9, 4.10.*
- **Property 10: Ink stays in the unit square.** For any sequence of ink operations with coordinates drawn from any double (including NaN, ±Infinity, huge values) and slides from any integer, every stored point has `0 <= x <= 1` and `0 <= y <= 1`, and every stored stroke has at least one point. *Validates: 5.7, 5.8, 5.9.*
- **Property 11: Clearing touches only what it should.** `clearSlide(ink, s)` leaves `strokesFor(ink, t)` unchanged (same array) for `t !== s` and returns `[]` for `s`; `clearAllInk` leaves nothing; `endStroke` keeps every stroke; no operation modifies its input. *Validates: 5.5, 5.10, 5.11, 5.13.*
- **Property 12: Fitting a page.** For any positive page and box sizes and pixel ratio 0.5..4, `fitBox` returns finite positive numbers, `cssWidth <= boxWidth` and `cssHeight <= boxHeight` (within 1e-9), the aspect ratio matches the page's within 1e-9, and `pixelWidth`/`pixelHeight` are integers >= 1. *Validates: 7.1, 7.2, 7.6.*
- **Property 13: The thumbnail ladder only gets smaller.** Every step has positive width and quality in (0, 1], and along the ladder neither width nor quality increases. *Validates: 8.4.* (A fixed array, so this is a single example test as well as a property over its adjacent pairs.)

## Example and manual checks

- Unit tests: edge cases for each module (`createDeck(0)`, a 1-page deck, `formatClock(59)`/`(60)`/`(3599)`/`(6000)`, notes JSON samples, ink clamping examples), and `tests/unit/clicker-sample-deck.test.ts` which parses the committed PDF with `pdf-lib` and checks page count, page size and determinism of the generator output.
- Manual: render all 6 sample slides and a thumbnail in headless Chrome through a throwaway page, and confirm each thumbnail is at most 40 000 characters. Results go in the PR notes.

## Error handling summary

- Logic functions never throw; bad input is clamped, ignored, or returns `null`/`false`.
- `loadPdf` rejects with `PdfLoadError`; `renderPage` and `renderThumbnail` reject with `RangeError` for a bad index. A cancelled render resolves quietly.
