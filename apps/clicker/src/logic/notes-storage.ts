// Persist speaker notes, keyed by a hash of the PDF. Storage is injected so this runs in Node.

import { createNotes, isSlideInRange, type Notes } from './notes';

/** The part of `localStorage` we use. */
export interface NotesStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

const KEY_PREFIX = 'planchette.clicker.notes.';
const FORMAT_VERSION = 1;

/**
 * Identify a document by its bytes: the length in hex, then FNV-1a (32 bit).
 * Not cryptographic. It only has to tell one of a presenter's decks from another.
 */
export function hashBytes(bytes: Uint8Array): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < bytes.length; i++) {
    h ^= bytes[i] ?? 0;
    h = Math.imul(h, 0x01000193);
  }
  return `${bytes.length.toString(16)}-${(h >>> 0).toString(16).padStart(8, '0')}`;
}

export function notesKey(hash: string): string {
  return KEY_PREFIX + hash;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Read notes for a document. Never throws; anything unreadable is dropped. */
export function loadNotes(storage: NotesStorage, hash: string, pageCount: number): Notes {
  const empty = createNotes(pageCount);
  let raw: string | null;
  try {
    raw = storage.getItem(notesKey(hash));
  } catch {
    return empty;
  }
  if (raw === null) return empty;

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return empty;
  }
  if (!isRecord(parsed) || !isRecord(parsed['notes'])) return empty;

  const bySlide: Record<number, string> = {};
  for (const [key, value] of Object.entries(parsed['notes'])) {
    const slide = Number(key);
    if (String(slide) !== key || !isSlideInRange(empty.pageCount, slide)) continue;
    if (typeof value !== 'string' || value.trim() === '') continue;
    bySlide[slide] = value;
  }
  return { pageCount: empty.pageCount, bySlide };
}

/** Write notes for a document. Returns false if storage refused. An empty store removes the entry. */
export function saveNotes(storage: NotesStorage, hash: string, notes: Notes): boolean {
  try {
    if (Object.keys(notes.bySlide).length === 0) {
      storage.removeItem(notesKey(hash));
    } else {
      storage.setItem(notesKey(hash), JSON.stringify({ v: FORMAT_VERSION, notes: notes.bySlide }));
    }
    return true;
  } catch {
    return false;
  }
}
