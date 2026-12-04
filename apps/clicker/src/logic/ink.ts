// Ink: strokes drawn on slides, in slide coordinates (0..1 from the top-left). Pure and immutable.

import { sanitisePageCount } from './deck';
import { isSlideInRange } from './notes';

export interface InkPoint {
  readonly x: number;
  readonly y: number;
}

export interface Stroke {
  readonly points: readonly InkPoint[];
}

export interface InkState {
  readonly pageCount: number;
  readonly strokes: Readonly<Record<number, readonly Stroke[]>>;
  /** The slide whose last stroke is still being drawn, or null. */
  readonly open: number | null;
}

const NO_STROKES: readonly Stroke[] = Object.freeze([]);

export function createInk(pageCount: number): InkState {
  return { pageCount: sanitisePageCount(pageCount), strokes: {}, open: null };
}

function clamp01(v: number): number {
  // `<=` (not `<`) so that -0 becomes +0.
  return v <= 0 ? 0 : v >= 1 ? 1 : v;
}

function acceptable(ink: InkState, slide: number, x: number, y: number): boolean {
  return isSlideInRange(ink.pageCount, slide) && Number.isFinite(x) && Number.isFinite(y);
}

export function strokesFor(ink: InkState, slide: number): readonly Stroke[] {
  return ink.strokes[slide] ?? NO_STROKES;
}

/** Start a new stroke. Closes whichever stroke was open. Bad points and slides are ignored. */
export function beginStroke(ink: InkState, slide: number, x: number, y: number): InkState {
  if (!acceptable(ink, slide, x, y)) return ink;
  const stroke: Stroke = { points: [{ x: clamp01(x), y: clamp01(y) }] };
  return {
    pageCount: ink.pageCount,
    strokes: { ...ink.strokes, [slide]: [...strokesFor(ink, slide), stroke] },
    open: slide,
  };
}

/** Add a point to the open stroke on `slide`, or start a stroke if there is none. */
export function extendStroke(ink: InkState, slide: number, x: number, y: number): InkState {
  if (!acceptable(ink, slide, x, y)) return ink;
  if (ink.open !== slide) return beginStroke(ink, slide, x, y);

  const strokes = strokesFor(ink, slide);
  const last = strokes[strokes.length - 1];
  if (last === undefined) return beginStroke(ink, slide, x, y);
  const extended: Stroke = { points: [...last.points, { x: clamp01(x), y: clamp01(y) }] };
  return {
    pageCount: ink.pageCount,
    strokes: { ...ink.strokes, [slide]: [...strokes.slice(0, -1), extended] },
    open: slide,
  };
}

/** Close the open stroke. Every stroke is kept. */
export function endStroke(ink: InkState): InkState {
  return ink.open === null ? ink : { pageCount: ink.pageCount, strokes: ink.strokes, open: null };
}

/** Remove every stroke on one slide. */
export function clearSlide(ink: InkState, slide: number): InkState {
  if (!isSlideInRange(ink.pageCount, slide)) return ink;
  if (ink.strokes[slide] === undefined && ink.open !== slide) return ink;
  const strokes: Record<number, readonly Stroke[]> = { ...ink.strokes };
  delete strokes[slide];
  return { pageCount: ink.pageCount, strokes, open: ink.open === slide ? null : ink.open };
}

/** Remove every stroke on every slide. */
export function clearAllInk(ink: InkState): InkState {
  return { pageCount: ink.pageCount, strokes: {}, open: null };
}
