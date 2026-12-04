# Clicker sample notes — Design

## Overview

Two small additions inside `apps/clicker/src/pdf/`, one test file. The generator and the PDF are not touched: the slides already say what the notes need to say, and leaving the PDF alone keeps its hash, and therefore any notes a presenter saved against it, stable (Requirement 4.3).

```
apps/clicker/src/pdf/
├── sample-notes.ts    NEW   SAMPLE_NOTES (data only)
└── sample-deck.ts     EDIT  adds sampleDeckNotes(); loadSampleDeck and SAMPLE_DECK_URL unchanged
tests/unit/clicker-sample-notes.test.ts   NEW
```

`pdf/index.ts` already has `export * from './sample-deck'`, so `sampleDeckNotes` reaches the view through the existing barrel. `index.ts` is owned by the `clicker-logic` issue and is not edited. `SAMPLE_NOTES` is imported directly from `pdf/sample-notes` by anything that wants the raw strings (the test does).

Why `Notes` and not `string[]` from the companion: the view's notes store is a `Notes` value (`logic/notes.ts`). Returning that makes the wiring a single assignment, and `setNote` already enforces the rules (blank removed, range checked), so the seeding code has no logic of its own.

## Interfaces

```ts
// apps/clicker/src/pdf/sample-notes.ts
export const SAMPLE_NOTES: readonly string[];   // length 6, index = slide index

// apps/clicker/src/pdf/sample-deck.ts  (additions only)
import { createNotes, setNote, type Notes } from '../logic/notes';
import { SAMPLE_NOTES } from './sample-notes';

export function sampleDeckNotes(): Notes;
```

Implementation shape: start from `createNotes(SAMPLE_NOTES.length)` and fold `setNote` over the entries. `Notes.bySlide` is rebuilt by `setNote` on every call, so each call returns a fresh store and the module-level array is never aliased (Requirement 3.5).

`pdf/` importing from `logic/` is allowed (`load-pdf.ts` already does it for `hashBytes`); the reverse is forbidden and stays so.

## The notes

Voice from `design.md`: short, dry, kind, a little mischief, sentence case, no exclamation marks, no emoji. Each note is written to be read aloud in about fifteen seconds and tells the presenter something the slide does not already say. Plain ASCII punctuation, so the text is safe in the JSON that carries `display` patches to the phone.

| Slide | Topic | Note intent |
|---|---|---|
| 1 | Title | Say who and what, and that the notes are on the phone. |
| 2 | The problem | The room everyone has been in; set up the joke. |
| 3 | How it works | Walk the three steps; mention the tap is the only permission. |
| 4 | What the phone does | Name the four things; point at the laser dot. |
| 5 | Privacy | Say where each thing travels; the broker only introduces. |
| 6 | Close | The one allowed exclamation-free "It moves."; thank, point at the repo. |

## Testing

`tests/unit/clicker-sample-notes.test.ts` reads the page count by running `scripts/make-sample-deck.mjs` into a temp directory and loading the result with `pdf-lib`, the same way `clicker-sample-deck.test.ts` does. It then checks the notes against that count and against the style rules. No network, DOM or timers.

The properties below hold for a whole list, so they are written as plain `it` checks over the six entries, plus one fast-check property for the seeding function over arbitrary slide indices (an input space with real range: integers, non-integers, NaN, infinities).

## Correctness properties

**Property 1: one note per page.** The number of sample notes equals the page count of the generated PDF. _Validates: 1.1, 1.4._

**Property 2: every note is usable.** For every sample note: it is not blank, equals its own trim, has no `!`, has no emoji, and has fewer than 400 characters. _Validates: 2.1–2.5._

**Property 3: seeding preserves position.** For every integer `i` in `0 .. n-1`, `getNote(sampleDeckNotes(), i) === SAMPLE_NOTES[i]`; for every other number `x` (out of range, fractional, NaN, infinite), `getNote(sampleDeckNotes(), x) === ''`. _Validates: 3.2–3.4._

**Property 4: seeding is isolated.** Two calls return stores that are deeply equal but not the same object, and writing to one with `setNote` leaves the other and `SAMPLE_NOTES` unchanged. _Validates: 3.5._

Property 3 is the one run under fast-check (`numRuns: 200`), in the same test file as the examples, because the issue names exactly one test file and `tests/**` belongs to the issue that owns the code under test. Properties 1, 2 and 4 are exhaustive over a finite set (six strings), so examples cover them completely.
