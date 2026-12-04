import { describe, expect, it } from 'vitest';
import { createNotes, getNote, setNote } from '../../apps/clicker/src/logic/notes';

describe('clicker notes', () => {
  it('starts empty', () => {
    const n = createNotes(3);
    expect([0, 1, 2].map((i) => getNote(n, i))).toEqual(['', '', '']);
  });

  it('stores a note per slide', () => {
    const n = setNote(setNote(createNotes(3), 0, 'Hello'), 2, 'Bye');
    expect(getNote(n, 0)).toBe('Hello');
    expect(getNote(n, 1)).toBe('');
    expect(getNote(n, 2)).toBe('Bye');
  });

  it('keeps text exactly as pasted, including inner whitespace', () => {
    const text = '  line one\n\n  line two  ';
    expect(getNote(setNote(createNotes(2), 1, text), 1)).toBe(text);
  });

  it('removes a note when the text is blank', () => {
    const n = setNote(setNote(createNotes(2), 0, 'Hello'), 0, ' \n\t');
    expect(getNote(n, 0)).toBe('');
    expect(n.bySlide).toEqual({});
  });

  it('ignores slides outside the deck', () => {
    const n = createNotes(2);
    expect(setNote(n, 2, 'x')).toBe(n);
    expect(setNote(n, -1, 'x')).toBe(n);
    expect(setNote(n, 0.5, 'x')).toBe(n);
    expect(setNote(n, NaN, 'x')).toBe(n);
    expect(getNote(n, 5)).toBe('');
    expect(getNote(n, NaN)).toBe('');
  });

  it('returns a new store and leaves the old one alone', () => {
    const a = createNotes(2);
    const b = setNote(a, 0, 'x');
    expect(b).not.toBe(a);
    expect(a.bySlide).toEqual({});
  });

  it('returns the same store when nothing changes', () => {
    const a = setNote(createNotes(2), 0, 'x');
    expect(setNote(a, 0, 'x')).toBe(a);
    expect(setNote(a, 1, '')).toBe(a);
  });
});
