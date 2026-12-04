# Clicker logic — Tasks

Implement in order. After each task: tick it, run `npm run typecheck` and `npm test`, then commit with a message ending in `(#8)`.

- [x] 1. Deck state: `apps/clicker/src/logic/deck.ts` with `createDeck`, `next`, `prev`, `goTo`, plus unit tests in `tests/unit/clicker-deck.test.ts`. _Requirements: 1.1–1.9, 10.1, 10.3_
- [x] 2. Property tests for the deck in `tests/property/clicker-deck.property.test.ts`: Property 1, Property 2, Property 3. _Requirements: 1.1–1.9_
- [x] 3. Speaker notes store: `logic/notes.ts` with `createNotes`, `setNote`, `getNote`, plus unit tests in `tests/unit/clicker-notes.test.ts`. _Requirements: 2.1–2.6_
- [x] 4. Notes persistence: `logic/notes-storage.ts` with `hashBytes`, `notesKey`, `loadNotes`, `saveNotes`, plus unit tests in `tests/unit/clicker-notes-storage.test.ts` using an in-memory fake storage. _Requirements: 3.1–3.9_
- [x] 5. Property tests for notes in `tests/property/clicker-notes.property.test.ts`: Property 4, Property 5, Property 6, Property 7. _Requirements: 2.2–2.6, 3.1–3.8_
- [x] 6. Timer and clock: `logic/timer.ts` and `logic/clock.ts`, plus unit tests in `tests/unit/clicker-timer.test.ts`. _Requirements: 4.1–4.11_
- [x] 7. Property tests for timer and clock in `tests/property/clicker-timer.property.test.ts`: Property 8, Property 9. _Requirements: 4.2–4.6, 4.8–4.10_
- [x] 8. Ink strokes: `logic/ink.ts`, plus unit tests in `tests/unit/clicker-ink.test.ts`. _Requirements: 5.1–5.13_
- [x] 9. Property tests for ink in `tests/property/clicker-ink.property.test.ts`: Property 10, Property 11. _Requirements: 5.5, 5.7–5.11, 5.13_
- [x] 10. Logic barrel `logic/index.ts` and a test that `logic/` imports nothing from the DOM, `pdfjs-dist`, `planchette` or the other app (reads the source files and checks their import lines) in `tests/unit/clicker-purity.test.ts`. _Requirements: 10.1, 10.4, 10.5_
- [x] 11. PDF pure helpers: `pdf/fit.ts` and `pdf/thumbnail-ladder.ts`, plus unit tests in `tests/unit/clicker-pdf-helpers.test.ts`. _Requirements: 7.1–7.3, 7.6, 8.3, 8.4_
- [x] 12. Property tests for the PDF helpers in `tests/property/clicker-pdf.property.test.ts`: Property 12, Property 13. _Requirements: 7.1, 7.2, 7.6, 8.4_
- [x] 13. PDF loader and renderer: `pdf/pdf-load-error.ts`, `pdf/load-pdf.ts` (worker bundled by Vite, local only, render with cancellation, thumbnail ladder), and `pdf/index.ts`. Typecheck must pass. _Requirements: 6.1–6.6, 7.1–7.5, 8.1–8.3, 8.5, 10.2–10.4_
- [x] 14. Sample deck generator `scripts/make-sample-deck.mjs`; run `npm run deck`; commit `apps/clicker/public/sample-deck.pdf`; add `tests/unit/clicker-sample-deck.test.ts` (6 pages, 16:9, WinAnsi-safe text, two generator runs give identical bytes). _Requirements: 9.1–9.6_
- [x] 15. Sample deck loader: `pdf/sample-deck.ts` (`SAMPLE_DECK_URL` via Vite `?url`, `loadSampleDeck`), exported from `pdf/index.ts`; the folder-rules test allows `fetch` only in this file. _Requirements: 9.7, 6.4, 10.2_
- [ ] 16. Manual check in headless Chrome with a throwaway page (not committed): load the sample deck through `loadPdf`, render every page, produce thumbnails, confirm sizes and that a non-PDF is rejected with `PdfLoadError`. Record the results for the PR notes. _Requirements: 6.1–6.4, 7.1–7.4, 8.1–8.2_
- [ ] 17. Final pass: `npm run typecheck`, `npm test`, `npm run build`; confirm no `console.log`, no `any`, only owned files changed. _Requirements: 10.1–10.5_
