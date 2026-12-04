import { describe, expect, it } from 'vitest';
import { createNotes, getNote, setNote } from '../../apps/clicker/src/logic/notes';
import {
  hashBytes,
  loadNotes,
  notesKey,
  saveNotes,
  type NotesStorage,
} from '../../apps/clicker/src/logic/notes-storage';

function fakeStorage(): NotesStorage & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
    removeItem: (k) => void data.delete(k),
  };
}

const bytes = (...n: number[]) => Uint8Array.from(n);

describe('clicker notes storage', () => {
  it('hashes known inputs to fixed values', () => {
    expect(hashBytes(bytes())).toBe('0-811c9dc5');
    expect(hashBytes(bytes(97))).toBe('1-e40c292c'); // FNV-1a("a")
    expect(hashBytes(new TextEncoder().encode('foobar'))).toBe('6-bf9cf968'); // FNV-1a("foobar")
  });

  it('uses a namespaced key', () => {
    expect(notesKey('6-bf9cf968')).toBe('planchette.clicker.notes.6-bf9cf968');
  });

  it('saves and loads notes', () => {
    const s = fakeStorage();
    const notes = setNote(setNote(createNotes(4), 0, 'Hi'), 3, 'Bye');
    expect(saveNotes(s, 'h', notes)).toBe(true);
    expect(s.data.size).toBe(1);
    expect(loadNotes(s, 'h', 4)).toEqual(notes);
  });

  it('keeps documents apart', () => {
    const s = fakeStorage();
    saveNotes(s, 'a', setNote(createNotes(2), 0, 'A'));
    expect(getNote(loadNotes(s, 'b', 2), 0)).toBe('');
  });

  it('returns an empty store when nothing is saved', () => {
    expect(loadNotes(fakeStorage(), 'h', 3)).toEqual(createNotes(3));
  });

  it('removes the entry when the notes become empty', () => {
    const s = fakeStorage();
    saveNotes(s, 'h', setNote(createNotes(2), 0, 'x'));
    saveNotes(s, 'h', createNotes(2));
    expect(s.data.size).toBe(0);
  });

  it.each([
    ['not json', '{oops'],
    ['null', 'null'],
    ['array', '[1,2]'],
    ['number', '5'],
    ['notes is a string', '{"v":1,"notes":"x"}'],
    ['notes is an array', '{"v":1,"notes":["a"]}'],
  ])('survives bad stored data: %s', (_name, raw) => {
    const s = fakeStorage();
    s.data.set(notesKey('h'), raw);
    expect(loadNotes(s, 'h', 3)).toEqual(createNotes(3));
  });

  it('drops bad entries and keeps good ones', () => {
    const s = fakeStorage();
    s.data.set(
      notesKey('h'),
      JSON.stringify({ v: 1, notes: { '0': 'ok', '1': 5, '2': '  ', '9': 'too far', '-1': 'neg', '1.5': 'frac', x: 'nan', '01': 'padded' } }),
    );
    expect(loadNotes(s, 'h', 3).bySlide).toEqual({ 0: 'ok' });
  });

  it('survives a storage that throws', () => {
    const broken: NotesStorage = {
      getItem: () => {
        throw new Error('denied');
      },
      setItem: () => {
        throw new Error('quota');
      },
      removeItem: () => {
        throw new Error('denied');
      },
    };
    expect(loadNotes(broken, 'h', 2)).toEqual(createNotes(2));
    expect(saveNotes(broken, 'h', setNote(createNotes(2), 0, 'x'))).toBe(false);
    expect(saveNotes(broken, 'h', createNotes(2))).toBe(false);
  });
});
