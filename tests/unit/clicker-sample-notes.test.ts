import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import fc from 'fast-check';
import { PDFDocument } from 'pdf-lib';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getNote, setNote } from '../../apps/clicker/src/logic/notes';
import { sampleDeckNotes } from '../../apps/clicker/src/pdf/sample-deck';
import { SAMPLE_NOTES } from '../../apps/clicker/src/pdf/sample-notes';

// Requirements 1-3 (clicker-sample-notes): the sample deck ships one friendly note per slide,
// and sampleDeckNotes() hands them over in the shape the notes store uses.

const root = join(import.meta.dirname, '../..');
const scratch = mkdtempSync(join(tmpdir(), 'planchette-notes-'));
let pageCount = 0;

beforeAll(async () => {
  // Read the page count from a freshly generated deck, the same way clicker-sample-deck.test.ts does.
  const out = join(scratch, 'deck.pdf');
  execFileSync(process.execPath, [join(root, 'scripts/make-sample-deck.mjs'), out], { stdio: 'pipe' });
  pageCount = (await PDFDocument.load(new Uint8Array(readFileSync(out)))).getPageCount();
});

afterAll(() => rmSync(scratch, { recursive: true, force: true }));

describe('SAMPLE_NOTES', () => {
  // Property 1 (clicker-sample-notes 1.1, 1.4): one note per page.
  it('has exactly one note per page of the generated sample deck', () => {
    expect(pageCount).toBeGreaterThan(0);
    expect(SAMPLE_NOTES).toHaveLength(pageCount);
  });

  // Property 2 (clicker-sample-notes 2.1-2.5): every note is usable on a phone.
  it('has no empty notes', () => {
    SAMPLE_NOTES.forEach((note, i) => expect(note.trim().length, `slide ${i + 1}`).toBeGreaterThan(0));
  });

  it('has no exclamation marks', () => {
    SAMPLE_NOTES.forEach((note, i) => expect(note, `slide ${i + 1}`).not.toContain('!'));
  });

  it('keeps each note under 400 characters', () => {
    SAMPLE_NOTES.forEach((note, i) => expect(note.length, `slide ${i + 1}`).toBeLessThan(400));
  });

  it('has no emoji and no surrounding whitespace', () => {
    SAMPLE_NOTES.forEach((note, i) => {
      expect(note, `slide ${i + 1}`).not.toMatch(/\p{Extended_Pictographic}/u);
      expect(note, `slide ${i + 1}`).toBe(note.trim());
    });
  });

  it('is plain ASCII, so it is safe in a display patch', () => {
    SAMPLE_NOTES.forEach((note, i) => expect(note, `slide ${i + 1}`).toMatch(/^[\x20-\x7e]+$/));
  });

  it('does not repeat itself', () => {
    expect(new Set(SAMPLE_NOTES).size).toBe(SAMPLE_NOTES.length);
  });
});

describe('sampleDeckNotes', () => {
  it('seeds a notes store with one note per sample slide', () => {
    const notes = sampleDeckNotes();
    expect(notes.pageCount).toBe(pageCount);
    for (let i = 0; i < pageCount; i++) expect(getNote(notes, i)).toBe(SAMPLE_NOTES[i]);
  });

  it('returns the empty string just outside the deck', () => {
    const notes = sampleDeckNotes();
    expect(getNote(notes, -1)).toBe('');
    expect(getNote(notes, pageCount)).toBe('');
  });

  // Property 4 (clicker-sample-notes 3.5): seeding is isolated.
  it('returns an independent store on every call', () => {
    const a = sampleDeckNotes();
    const b = sampleDeckNotes();
    expect(a).toEqual(b);
    expect(a).not.toBe(b);
    expect(a.bySlide).not.toBe(b.bySlide);

    const before = [...SAMPLE_NOTES];
    const edited = setNote(a, 0, 'My own words');
    expect(getNote(edited, 0)).toBe('My own words');
    expect(getNote(b, 0)).toBe(SAMPLE_NOTES[0]);
    expect(getNote(sampleDeckNotes(), 0)).toBe(SAMPLE_NOTES[0]);
    expect([...SAMPLE_NOTES]).toEqual(before);
  });
});

describe('sampleDeckNotes properties', () => {
  // Property 3 (clicker-sample-notes 3.2-3.4): seeding preserves position.
  it('returns the note at the same position for any slide number, and nothing outside the deck', () => {
    const slide = fc.oneof(
      fc.integer({ min: -20, max: 20 }),
      fc.double({ noDefaultInfinity: false, noNaN: false }),
      fc.constantFrom(0, 1, 2, 3, 4, 5, 6, -0, 0.5, 5.5, Number.NaN, Infinity, -Infinity),
    );
    const notes = sampleDeckNotes();
    fc.assert(
      fc.property(slide, (x) => {
        const inRange = Number.isInteger(x) && x >= 0 && x < SAMPLE_NOTES.length;
        expect(getNote(notes, x)).toBe(inRange ? SAMPLE_NOTES[x] : '');
      }),
      { numRuns: 200 },
    );
  });
});
