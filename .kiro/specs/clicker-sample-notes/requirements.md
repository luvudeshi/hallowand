# Clicker sample notes — Requirements

Built-in speaker notes for the sample deck, so a judge who clicks "Try the sample deck" sees the phone's notes panel working without typing anything.

Source: GitHub issue #26 (follow-up from PR #19, `clicker-logic`); `product.md` (principle 3: every app works with no phone, and the demo must show the notes feature), `design.md` (voice), `structure.md` (pure code separate from the DOM; pdf/ is the thin layer).

## Glossary

- **Sample deck**: the six-slide PDF at `apps/clicker/public/sample-deck.pdf`, made by `scripts/make-sample-deck.mjs`.
- **Sample notes**: the list of presenter notes shipped with the sample deck, one per slide, in slide order.
- **Notes store**: the `Notes` value from `apps/clicker/src/logic/notes.ts`.

## Requirement 1 — One note per sample slide

**User story:** As a judge, I want every slide of the sample deck to have a note, so that the notes panel is never empty during the demo.

1. THE sample notes SHALL contain exactly as many entries as the sample deck has pages.
2. THE entry at position `i` SHALL be the note for slide `i` (0-based, the same order as the pages).
3. THE sample notes SHALL be exported as `SAMPLE_NOTES: readonly string[]` from `apps/clicker/src/pdf/sample-notes.ts`.
4. IF the sample deck is regenerated with a different page count, THEN the unit test SHALL fail.

## Requirement 2 — Notes follow the voice and fit a phone

**User story:** As a presenter reading notes on a phone, I want short, plain notes, so that I can glance at them mid-sentence.

1. THE entries SHALL NOT be empty or whitespace only.
2. THE entries SHALL NOT contain an exclamation mark.
3. THE entries SHALL be shorter than 400 characters.
4. THE entries SHALL NOT contain emoji.
5. THE entries SHALL be plain text with no leading or trailing whitespace.
6. THE entries SHALL be about Planchette and agree with what the slide beside them says.

## Requirement 3 — Seeding the notes store

**User story:** As the Clicker view author, I want one call that gives me the sample notes in the shape my notes store uses, so that wiring them takes one line.

1. THE module `apps/clicker/src/pdf/sample-deck.ts` SHALL export `sampleDeckNotes(): Notes`.
2. WHEN `sampleDeckNotes()` is called, THE result SHALL have `pageCount` equal to the number of sample notes.
3. WHEN `getNote(sampleDeckNotes(), i)` is called for `i` in `0 .. pageCount - 1`, THE result SHALL equal `SAMPLE_NOTES[i]`.
4. WHEN `getNote(sampleDeckNotes(), i)` is called for `i` outside that range, THE result SHALL be the empty string.
5. THE function SHALL return a new store on every call and SHALL NOT share mutable state with `SAMPLE_NOTES`.
6. THE function SHALL NOT read storage, the network or a clock.

## Requirement 4 — Nothing existing changes

**User story:** As the author of the view issue (#9), I want the loader I already call to behave as before, so that this work cannot break mine.

1. THE signature and behaviour of `loadSampleDeck(): Promise<LoadedPdf>` SHALL NOT change.
2. THE exported `SAMPLE_DECK_URL` SHALL NOT change.
3. THE committed `sample-deck.pdf` SHALL stay byte-identical unless the generator is changed, and the existing byte-for-byte reproduction test SHALL keep passing. (The PDF hash keys the stored notes, so an unnecessary change would orphan a presenter's saved notes.)
4. THE `pdf/` folder rules in `tests/unit/clicker-purity.test.ts` (no kit internals, no network except the one fetch in `sample-deck.ts`, no `any`, no console) SHALL keep passing.

## Requirement 5 — Handover to the view

**User story:** As the view author, I want to know how to wire the notes, so that I do not have to read this spec.

1. A comment on issue #9 SHALL state the one line that seeds the notes store, and that a presenter's own saved notes for the sample deck should win over the seed.
