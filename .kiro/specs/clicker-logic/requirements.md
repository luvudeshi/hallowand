# Clicker logic — Requirements

Everything Clicker needs that is not the presenter screen: pure deck state, speaker notes, a presentation timer, ink strokes, local PDF loading and rendering, and a sample deck.

Source: GitHub issue #8; `product.md` (principle 2: nothing leaves the room; principle 3: works with no phone), `structure.md` (pure logic in `src/logic/`, DOM code in thin modules), `tech.md` (testing rules), `design.md` (voice, tokens).

## Glossary

- **Deck**: the loaded PDF's page count plus the current slide index. Slides are 0-based in code and 1-based only in text shown to people.
- **Slide coordinates**: `x`, `y` in 0..1 measured from the top-left of a slide, the same space as the kit's `point` event.
- **Stroke**: a polyline of slide coordinates drawn while the ink zone is held.
- **PDF hash**: a short string derived from the PDF's bytes that identifies the document for note storage.

## Requirement 1 — Navigate the deck

**User story:** As a presenter, I want next, previous and jump-to-slide to never leave the deck, so that a stray tap at the last slide cannot break the presentation.

1. WHEN `createDeck(pageCount)` is called with a finite number of at least 1, THE deck SHALL have `pageCount` equal to that number rounded down and `index` equal to 0.
2. IF `createDeck` is called with a value that is not a finite number of at least 1, THEN THE deck SHALL be created with `pageCount` 1.
3. WHEN `next` is applied, THE deck SHALL increase `index` by 1, unless `index` is already the last slide, in which case it SHALL stay unchanged.
4. WHEN `prev` is applied, THE deck SHALL decrease `index` by 1, unless `index` is already 0, in which case it SHALL stay unchanged.
5. WHEN `goTo(deck, n)` is applied with a finite `n`, THE deck SHALL set `index` to `n` rounded towards zero and clamped to `0 .. pageCount - 1`.
6. IF `goTo` is applied with `NaN`, THEN THE deck SHALL stay unchanged.
7. THE deck functions SHALL return a new object and SHALL NOT change their input.
8. THE deck functions SHALL leave `pageCount` unchanged.
9. WHEN a deck function leaves `index` unchanged, THE deck functions SHALL return the same object they were given.

## Requirement 2 — Speaker notes per slide

**User story:** As a presenter, I want to paste notes for each slide, so that my phone shows them while I present.

1. THE notes store SHALL hold at most one text per slide index in `0 .. pageCount - 1`.
2. WHEN `setNote(notes, slide, text)` is applied, THE store SHALL return that text for `getNote(notes, slide)` and leave every other slide's note unchanged.
3. WHEN `getNote` is asked for a slide with no note, THE store SHALL return the empty string.
4. WHEN `setNote` is applied with the empty string or whitespace only, THE store SHALL remove that slide's note.
5. IF `setNote` or `getNote` is given a slide outside `0 .. pageCount - 1` or a non-integer slide, THEN THE store SHALL ignore a write and return the empty string for a read.
6. THE notes store SHALL NOT change its input; every write SHALL return a new store.

## Requirement 3 — Notes persist, keyed by document

**User story:** As a presenter, I want my notes to still be there when I reload or reopen the same PDF, and not to leak onto a different PDF.

1. WHEN `hashBytes(bytes)` is called, THE function SHALL return the same string for the same bytes on every call and every platform, and it SHALL return a string of lowercase hexadecimal digits and `-` only.
2. WHEN two byte sequences differ in length, THE hashes SHALL differ.
3. WHEN `saveNotes(storage, hash, notes)` is called, THE function SHALL write one entry under the key `planchette.clicker.notes.<hash>`.
4. WHEN `loadNotes(storage, hash, pageCount)` is called after `saveNotes` with the same hash and a store of the same page count, THE returned store SHALL equal the saved store.
5. WHEN `loadNotes` is called for a hash that has no entry, THE function SHALL return an empty store.
6. IF the stored text is missing, is not valid JSON, has the wrong shape, or holds entries outside `0 .. pageCount - 1`, THEN `loadNotes` SHALL drop the bad parts and return a valid store without throwing.
7. IF the storage throws on read or write (private mode, quota), THEN `loadNotes` SHALL return an empty store and `saveNotes` SHALL return `false` without throwing.
8. WHEN `saveNotes` is called on an empty store, THE function SHALL remove the entry instead of writing an empty one.
9. THE storage parameter SHALL be an object with `getItem`, `setItem` and `removeItem`, so tests can pass an in-memory fake and the app can pass `localStorage`.

## Requirement 4 — Presentation timer

**User story:** As a presenter, I want a running clock I can start and pause, so that I know how long I have talked.

1. WHEN `createTimer()` is called, THE timer SHALL be paused with 0 elapsed milliseconds.
2. WHEN `startTimer(timer, now)` is applied to a paused timer, THE timer SHALL run, and `elapsedMs(timer, t)` SHALL equal the previously accumulated time plus `t - now` for `t >= now`.
3. WHEN `pauseTimer(timer, now)` is applied to a running timer, THE timer SHALL stop and keep the elapsed time up to `now`.
4. WHEN `startTimer` is applied to a running timer or `pauseTimer` to a paused timer, THE timer SHALL stay unchanged.
5. WHEN `resetTimer()` is applied, THE timer SHALL be paused with 0 elapsed milliseconds.
6. THE `elapsedMs` result SHALL never be negative and SHALL never decrease as `now` increases while the timer's state is unchanged. IF `now` is earlier than the moment the timer started, THEN THE result SHALL be the accumulated time only.
7. THE timer functions SHALL take the current time as a parameter and SHALL NOT read a clock.
8. WHEN `formatClock(seconds)` is called with a finite number, THE function SHALL return the whole seconds (rounded down, at least 0) as `mm:ss`, where `mm` is the total minutes with at least two digits and is not wrapped at 60, and `ss` is two digits from 00 to 59.
9. IF `formatClock` is given a value that is not finite, THEN THE function SHALL return `00:00`.
10. WHEN `parseClock(text)` is called with a string produced by `formatClock`, THE function SHALL return the same whole seconds.
11. IF `parseClock` is given text that is not `mm:ss`, THEN THE function SHALL return `null`.

## Requirement 5 — Ink strokes per slide

**User story:** As a presenter, I want to draw on a slide with my phone and wipe it clean, so that I can underline a point and move on.

1. WHEN `createInk(pageCount)` is called, THE ink state SHALL hold no strokes for any slide.
2. WHEN `beginStroke(ink, slide, x, y)` is applied, THE state SHALL add a new stroke with that single point to that slide and mark it as the open stroke.
3. WHEN `extendStroke(ink, slide, x, y)` is applied while that slide has an open stroke, THE state SHALL append the point to the open stroke.
4. WHEN `extendStroke` is applied while that slide has no open stroke, THE state SHALL begin a new stroke with that point.
5. WHEN `endStroke(ink)` is applied, THE state SHALL have no open stroke and SHALL keep every stroke.
6. WHEN `beginStroke` is applied while a stroke is open, THE state SHALL close the open stroke first.
7. THE state SHALL store every coordinate clamped to 0..1.
8. IF a point has a coordinate that is not a finite number, THEN THE state SHALL ignore that point.
9. IF `slide` is outside `0 .. pageCount - 1` or not an integer, THEN THE state SHALL ignore the call.
10. WHEN `clearSlide(ink, slide)` is applied, THE state SHALL remove every stroke of that slide, close an open stroke on that slide, and leave other slides' strokes unchanged.
11. WHEN `clearAllInk(ink)` is applied, THE state SHALL hold no strokes.
12. WHEN `strokesFor(ink, slide)` is called, THE function SHALL return that slide's strokes, oldest first, or an empty list.
13. THE ink functions SHALL NOT change their input.

## Requirement 6 — Load a PDF locally

**User story:** As a presenter, I want to drop in a PDF without it leaving my computer, so that confidential slides stay confidential.

1. WHEN `loadPdf(source)` is given a `File`, `Blob`, `ArrayBuffer` or `Uint8Array` holding a PDF, THE loader SHALL resolve with the page count, the PDF hash and functions to render and release the document.
2. THE loader SHALL read and parse the bytes in the browser and SHALL NOT send them over the network.
3. THE PDF worker SHALL be bundled with the app by Vite, not fetched from a CDN.
4. IF the bytes are not a readable PDF or the PDF has no pages, THEN THE loader SHALL reject with a `PdfLoadError` whose message says what happened and what to do, in the voice of `design.md`, without blame.
5. WHEN `destroy()` is called, THE loader SHALL release the document and its worker resources.
6. THE PDF hash SHALL be computed with `hashBytes` over the same bytes that were parsed.

## Requirement 7 — Render a slide at screen resolution

**User story:** As a presenter, I want each slide sharp on the projector, so that text is readable from the back of the room.

1. WHEN `renderPage(index, canvas, box)` is called, THE renderer SHALL draw page `index` (0-based) onto the canvas so that the page fits entirely inside `box.width × box.height` CSS pixels with its aspect ratio kept.
2. THE canvas backing size SHALL be the fitted size multiplied by `box.pixelRatio` (default 1), rounded to whole pixels, at least 1 × 1.
3. THE canvas CSS size SHALL be set to the fitted size.
4. WHEN a render is requested on a canvas that already has a render in progress, THE renderer SHALL cancel the earlier render and the cancelled call SHALL resolve without throwing.
5. IF `index` is outside `0 .. pageCount - 1`, THEN `renderPage` SHALL reject with a `RangeError`.
6. THE fit calculation SHALL be a pure function that returns finite, positive dimensions for any positive page and box size.

## Requirement 8 — Thumbnail for the phone

**User story:** As a presenter, I want the phone to show a small picture of the next slide, so that I know what is coming without looking up.

1. WHEN `renderThumbnail(index)` is called, THE renderer SHALL resolve with a `data:image/jpeg;base64,` URL of that page.
2. THE returned data URL SHALL be at most 40 000 characters long.
3. THE renderer SHALL try a fixed ladder of widths and JPEG qualities, from largest to smallest, and SHALL return the first result that fits the limit.
4. THE ladder SHALL be a pure data structure whose every step has a positive width and a quality in (0, 1], ordered so that neither width nor quality ever increases.
5. IF `index` is outside `0 .. pageCount - 1`, THEN `renderThumbnail` SHALL reject with a `RangeError`.

## Requirement 9 — Sample deck

**User story:** As a judge with no PDF to hand, I want a "Try the sample deck" button, so that I can try Clicker in ten seconds.

1. WHEN `npm run deck` is run, THE script SHALL write `apps/clicker/public/sample-deck.pdf` using `pdf-lib` only.
2. THE sample deck SHALL have exactly 6 pages, all 16:9.
3. THE sample deck SHALL be about Planchette and SHALL follow `design.md`: `--ink` background, `--bone` text, `--ember` and `--spectral` accents, sentence case, no emoji, no exclamation mark except "It moves."
4. THE script SHALL produce identical bytes on every run (fixed document dates and producer), so that the notes hash stays stable and the committed file shows no spurious diffs.
5. THE generated PDF SHALL be committed.
6. THE sample deck SHALL use only text that the standard PDF fonts can encode.
7. THE app SHALL expose `loadSampleDeck()`, which loads the committed sample deck through `loadPdf`. Because Vite's `publicDir` is the repository's `public/` folder and not `apps/clicker/public/`, THE sample deck SHALL be reached through a Vite asset import (`?url`), which hashes and emits it in the build, and THE only network request SHALL be a same-origin fetch of that bundled file.

## Requirement 10 — Structure and purity

1. THE modules in `apps/clicker/src/logic/` SHALL NOT import from the DOM, `pdfjs-dist`, `planchette` or `apps/last-ride`, and SHALL run in Node.
2. THE `pdf/load-pdf.ts` module SHALL be the only place that imports `pdfjs-dist`, and the calculation parts of `pdf/` (fit, thumbnail ladder) SHALL be separate pure files.
3. THE code SHALL NOT use `any`, `@ts-ignore` or `console.log`.
4. THE logic and pdf folders SHALL each export their public surface from an `index.ts`, so the presenter screen imports from one place.
5. THE app folder SHALL NOT import from `kit/src/*` internals or from another app.
