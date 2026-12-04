import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { createNotes, getNote, setNote, type Notes } from '../../apps/clicker/src/logic/notes';
import {
  hashBytes,
  loadNotes,
  notesKey,
  saveNotes,
  type NotesStorage,
} from '../../apps/clicker/src/logic/notes-storage';

const RUNS = { numRuns: 200 };

function fakeStorage(): NotesStorage & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
    removeItem: (k) => void data.delete(k),
  };
}

const textArb = fc.oneof(fc.string(), fc.string({ unit: 'binary' }), fc.constantFrom('', ' ', '\n\t'));
const writesArb = fc.array(fc.tuple(fc.integer({ min: -3, max: 60 }), textArb), { maxLength: 30 });
const pagesArb = fc.integer({ min: 1, max: 50 });

function build(pageCount: number, writes: Array<[number, string]>): Notes {
  return writes.reduce((n, [slide, text]) => setNote(n, slide, text), createNotes(pageCount));
}

describe('clicker notes properties', () => {
  // Property 4 (clicker-logic 2.2, 2.3, 2.4): a write is visible to reads and touches nothing else
  it('setNote then getNote returns the text and leaves other slides alone', () => {
    fc.assert(
      fc.property(pagesArb, writesArb, fc.nat(), textArb, (pages, writes, raw, text) => {
        const before = build(pages, writes);
        const slide = raw % pages;
        const after = setNote(before, slide, text);
        expect(getNote(after, slide)).toBe(text.trim() === '' ? '' : text);
        for (let i = 0; i < pages; i++) {
          if (i !== slide) expect(getNote(after, i)).toBe(getNote(before, i));
        }
        for (const v of Object.values(after.bySlide)) expect(v.trim()).not.toBe('');
      }),
      RUNS,
    );
  });

  // Property 4 (clicker-logic 2.5, 2.6): out-of-range writes change nothing, and no write mutates its input
  it('ignores slides outside the deck and never mutates', () => {
    fc.assert(
      fc.property(pagesArb, writesArb, fc.integer(), fc.double(), textArb, (pages, writes, big, frac, text) => {
        const n = build(pages, writes);
        const snapshot = JSON.stringify(n);
        Object.freeze(n.bySlide);
        Object.freeze(n);
        const outside = big >= 0 ? pages + big : big < 0 ? big : -1;
        expect(setNote(n, outside, text)).toBe(n);
        if (!Number.isInteger(frac)) expect(setNote(n, frac, text)).toBe(n);
        expect(getNote(n, outside)).toBe('');
        setNote(n, 0, text);
        expect(JSON.stringify(n)).toBe(snapshot);
      }),
      RUNS,
    );
  });

  // Property 5 (clicker-logic 3.3, 3.4, 3.8): notes survive save then load, per document
  it('loadNotes returns what saveNotes stored, and other hashes are unaffected', () => {
    fc.assert(
      fc.property(pagesArb, writesArb, fc.string({ minLength: 1 }), (pages, writes, hash) => {
        const storage = fakeStorage();
        const notes = build(pages, writes);
        expect(saveNotes(storage, hash, notes)).toBe(true);
        expect(loadNotes(storage, hash, pages)).toEqual(notes);
        expect(loadNotes(storage, hash + 'x', pages)).toEqual(createNotes(pages));
        if (Object.keys(notes.bySlide).length === 0) expect(storage.data.size).toBe(0);
        else expect(storage.data.has(notesKey(hash))).toBe(true);
      }),
      RUNS,
    );
  });

  // Property 6 (clicker-logic 3.6): any stored text yields a valid store
  it('loadNotes never throws and always returns a valid store', () => {
    const junkArb = fc.oneof(
      fc.string(),
      fc.json(),
      fc.jsonValue().map((v) => JSON.stringify(v)),
      fc
        .dictionary(fc.oneof(fc.integer({ min: -5, max: 80 }).map(String), fc.string()), fc.jsonValue())
        .map((notes) => JSON.stringify({ v: 1, notes })),
    );
    fc.assert(
      fc.property(pagesArb, junkArb, (pages, junk) => {
        const storage = fakeStorage();
        storage.data.set(notesKey('h'), junk);
        const loaded = loadNotes(storage, 'h', pages);
        expect(loaded.pageCount).toBe(pages);
        for (const [key, value] of Object.entries(loaded.bySlide)) {
          const slide = Number(key);
          expect(Number.isInteger(slide)).toBe(true);
          expect(slide).toBeGreaterThanOrEqual(0);
          expect(slide).toBeLessThan(pages);
          expect(typeof value).toBe('string');
          expect(value.trim()).not.toBe('');
        }
      }),
      RUNS,
    );
  });

  // Property 6 (clicker-logic 3.7): a storage that throws is survivable
  it('survives a storage that throws on every call', () => {
    const boom = () => {
      throw new Error('storage is unavailable');
    };
    const broken: NotesStorage = { getItem: boom, setItem: boom, removeItem: boom };
    fc.assert(
      fc.property(pagesArb, writesArb, (pages, writes) => {
        const notes = build(pages, writes);
        expect(loadNotes(broken, 'h', pages)).toEqual(createNotes(pages));
        expect(saveNotes(broken, 'h', notes)).toBe(false);
      }),
      RUNS,
    );
  });

  // Property 7 (clicker-logic 3.1): the hash is deterministic and well formed
  it('hashBytes is stable and has the expected shape', () => {
    fc.assert(
      fc.property(fc.uint8Array({ maxLength: 2000 }), (bytes) => {
        const h = hashBytes(bytes);
        expect(hashBytes(bytes.slice())).toBe(h);
        expect(h).toMatch(/^[0-9a-f]+-[0-9a-f]{8}$/);
      }),
      RUNS,
    );
  });

  // Property 7 (clicker-logic 3.2): different lengths never share a hash
  it('hashBytes differs when lengths differ', () => {
    fc.assert(
      fc.property(fc.uint8Array({ maxLength: 500 }), fc.uint8Array({ maxLength: 500 }), (a, b) => {
        fc.pre(a.length !== b.length);
        expect(hashBytes(a)).not.toBe(hashBytes(b));
      }),
      RUNS,
    );
  });
});
