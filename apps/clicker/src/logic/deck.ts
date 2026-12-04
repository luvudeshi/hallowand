// Deck state: which slide is showing. Pure and immutable.

export interface Deck {
  /** Number of slides, an integer of at least 1. */
  readonly pageCount: number;
  /** Current slide, an integer in 0 .. pageCount - 1. */
  readonly index: number;
}

/** Normalise any number to a usable page count (integer, at least 1). */
export function sanitisePageCount(pageCount: number): number {
  if (!Number.isFinite(pageCount) || pageCount < 1) return 1;
  return Math.floor(pageCount);
}

export function createDeck(pageCount: number): Deck {
  return { pageCount: sanitisePageCount(pageCount), index: 0 };
}

function withIndex(deck: Deck, index: number): Deck {
  return index === deck.index ? deck : { pageCount: deck.pageCount, index };
}

export function next(deck: Deck): Deck {
  return withIndex(deck, Math.min(deck.index + 1, deck.pageCount - 1));
}

export function prev(deck: Deck): Deck {
  return withIndex(deck, Math.max(deck.index - 1, 0));
}

/** Jump to slide `n` (0-based). Fractions round towards zero; out-of-range values clamp; NaN does nothing. */
export function goTo(deck: Deck, n: number): Deck {
  if (Number.isNaN(n)) return deck;
  const target = Math.trunc(n);
  // Math.trunc(-0.5) is -0; normalise so index is never negative zero.
  const clamped = Math.min(Math.max(target, 0), deck.pageCount - 1) + 0;
  return withIndex(deck, clamped);
}
