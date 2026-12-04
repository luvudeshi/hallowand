# Clicker sample notes — Tasks

Implement in order. After each task: tick it, run `npm run typecheck` and `npm test`, then commit with a message ending in `(#26)`.

- [ ] 1. Notes data: `apps/clicker/src/pdf/sample-notes.ts` exporting `SAMPLE_NOTES` (six entries, voice per `design.md`). _Requirements: 1.2, 1.3, 2.1–2.6_
- [ ] 2. Companion: add `sampleDeckNotes(): Notes` to `apps/clicker/src/pdf/sample-deck.ts`; leave `loadSampleDeck` and `SAMPLE_DECK_URL` as they are. _Requirements: 3.1–3.6, 4.1, 4.2, 4.4_
- [ ] 3. Unit tests in `tests/unit/clicker-sample-notes.test.ts`: Property 1 (page count read from the generated PDF), Property 2 (blank, trim, `!`, emoji, length), seeding examples, and Property 4 (isolation). _Requirements: 1.1, 1.4, 2.1–2.5, 3.1–3.5_
- [ ] 4. Property test, in the same file: Property 3 (seeding preserves position, with arbitrary slide numbers, `numRuns: 200`). _Requirements: 3.2–3.4_
- [ ] 5. Decide whether the generator needs to change (slide text vs notes). If not, record why; confirm the PDF is byte-identical (`git diff --stat` shows no change to `sample-deck.pdf`). _Requirements: 2.6, 4.3_
- [ ] 6. Handover: comment on #9 with the one-line seeding code. _Requirements: 5.1_
- [ ] 7. Final pass: `npm run typecheck`, `npm test`, `npm run build`; confirm no `console.log`, no `any`, only owned files changed. _Requirements: 4.1–4.4_
