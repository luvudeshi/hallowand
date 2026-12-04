// Speaker notes: one pasted text per slide. Pure and immutable.

import { sanitisePageCount } from './deck';

export interface Notes {
  readonly pageCount: number;
  /** Only slides that have a non-blank note appear here. */
  readonly bySlide: Readonly<Record<number, string>>;
}

export function createNotes(pageCount: number): Notes {
  return { pageCount: sanitisePageCount(pageCount), bySlide: {} };
}

export function isSlideInRange(pageCount: number, slide: number): boolean {
  return Number.isInteger(slide) && slide >= 0 && slide < pageCount;
}

export function getNote(notes: Notes, slide: number): string {
  if (!isSlideInRange(notes.pageCount, slide)) return '';
  return notes.bySlide[slide] ?? '';
}

/** Set a slide's note. Blank text removes it. Slides outside the deck are ignored. */
export function setNote(notes: Notes, slide: number, text: string): Notes {
  if (!isSlideInRange(notes.pageCount, slide)) return notes;
  const blank = text.trim() === '';
  const current = notes.bySlide[slide];
  if (blank && current === undefined) return notes;
  if (!blank && current === text) return notes;

  const bySlide: Record<number, string> = { ...notes.bySlide };
  if (blank) delete bySlide[slide];
  else bySlide[slide] = text;
  return { pageCount: notes.pageCount, bySlide };
}
