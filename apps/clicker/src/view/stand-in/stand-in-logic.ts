// STAND-IN. Not the real deck logic.
// The real code is issue #8 (apps/clicker/src/logic/). This file only lets the
// presenter screen run before that lands, and is deleted once it is on main
// (clicker-view tasks.md, task 17). Notes are kept in memory only.

import type { Deck, InkState, LogicApi, Notes, Stroke, Timer } from '../adapter';

function pages(pageCount: number): number {
  return Number.isFinite(pageCount) && pageCount >= 1 ? Math.floor(pageCount) : 1;
}

function inDeck(pageCount: number, slide: number): boolean {
  return Number.isInteger(slide) && slide >= 0 && slide < pageCount;
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function at(deck: Deck, index: number): Deck {
  const clamped = Math.min(Math.max(index, 0), deck.pageCount - 1);
  return clamped === deck.index ? deck : { pageCount: deck.pageCount, index: clamped };
}

const NO_STROKES: readonly Stroke[] = [];
const remembered = new Map<string, Notes>();

function running(timer: Timer, now: number): number {
  return timer.startedAt === null || !Number.isFinite(now) ? 0 : Math.max(0, now - timer.startedAt);
}

function addPoint(ink: InkState, slide: number, x: number, y: number, fresh: boolean): InkState {
  if (!inDeck(ink.pageCount, slide) || !Number.isFinite(x) || !Number.isFinite(y)) return ink;
  const point = { x: clamp01(x), y: clamp01(y) };
  const strokes = ink.strokes[slide] ?? NO_STROKES;
  const last = strokes[strokes.length - 1];
  const list =
    fresh || ink.open !== slide || last === undefined
      ? [...strokes, { points: [point] }]
      : [...strokes.slice(0, -1), { points: [...last.points, point] }];
  return { pageCount: ink.pageCount, strokes: { ...ink.strokes, [slide]: list }, open: slide };
}

export const standInLogic: LogicApi = {
  createDeck: (pageCount) => ({ pageCount: pages(pageCount), index: 0 }),
  next: (deck) => at(deck, deck.index + 1),
  prev: (deck) => at(deck, deck.index - 1),
  goTo: (deck, n) => (Number.isNaN(n) ? deck : at(deck, Math.trunc(n))),

  createNotes: (pageCount) => ({ pageCount: pages(pageCount), bySlide: {} }),
  setNote: (notes, slide, text) => {
    if (!inDeck(notes.pageCount, slide)) return notes;
    const bySlide: Record<number, string> = { ...notes.bySlide };
    if (text.trim() === '') delete bySlide[slide];
    else bySlide[slide] = text;
    return { pageCount: notes.pageCount, bySlide };
  },
  getNote: (notes, slide) => notes.bySlide[slide] ?? '',
  loadNotes: (_storage, hash, pageCount) => remembered.get(hash) ?? { pageCount: pages(pageCount), bySlide: {} },
  saveNotes: (_storage, hash, notes) => {
    remembered.set(hash, notes);
    return true;
  },

  createTimer: () => ({ running: false, accumulatedMs: 0, startedAt: null }),
  startTimer: (timer, now) =>
    timer.running || !Number.isFinite(now) ? timer : { running: true, accumulatedMs: timer.accumulatedMs, startedAt: now },
  pauseTimer: (timer, now) =>
    timer.running ? { running: false, accumulatedMs: timer.accumulatedMs + running(timer, now), startedAt: null } : timer,
  elapsedMs: (timer, now) => timer.accumulatedMs + running(timer, now),
  formatClock: (seconds) => {
    const whole = Number.isFinite(seconds) ? Math.max(0, Math.floor(seconds)) : 0;
    return `${String(Math.floor(whole / 60)).padStart(2, '0')}:${String(whole % 60).padStart(2, '0')}`;
  },

  createInk: (pageCount) => ({ pageCount: pages(pageCount), strokes: {}, open: null }),
  beginStroke: (ink, slide, x, y) => addPoint(ink, slide, x, y, true),
  extendStroke: (ink, slide, x, y) => addPoint(ink, slide, x, y, false),
  endStroke: (ink) => (ink.open === null ? ink : { pageCount: ink.pageCount, strokes: ink.strokes, open: null }),
  clearSlide: (ink, slide) => {
    if (ink.strokes[slide] === undefined) return ink;
    const strokes: Record<number, readonly Stroke[]> = { ...ink.strokes };
    delete strokes[slide];
    return { pageCount: ink.pageCount, strokes, open: ink.open === slide ? null : ink.open };
  },
  strokesFor: (ink, slide) => ink.strokes[slide] ?? NO_STROKES,
};
