// How far along a deck is while it opens. Pure: the stage and the time in it are passed in.
// The PDF reader gives no byte counts, so the ring fills by stage and creeps while a stage runs.

export type LoadStage = 'reader' | 'file' | 'slide' | 'done';

/** One line per stage, in the product's voice. */
export const LOAD_STATUS: Readonly<Record<LoadStage, string>> = {
  reader: 'Waking the reader.',
  file: 'Reading your pages.',
  slide: 'Setting the first slide.',
  done: 'Ready.',
};

/** The marks round the loader's ring. */
export const LOAD_MARKS = 24;

/** Where each stage starts and the most it may reach, as shares of the whole. */
const SPAN: Readonly<Record<LoadStage, readonly [from: number, to: number]>> = {
  reader: [0, 0.34],
  file: [0.34, 0.8],
  slide: [0.8, 0.98],
  done: [1, 1],
};

/** After this long in a stage, the ring has covered half of what the stage may cover. */
const HALF_MS: Readonly<Record<LoadStage, number>> = { reader: 500, file: 800, slide: 350, done: 1 };

/**
 * 0..1. It starts where the stage starts, creeps towards the stage's end without reaching past it,
 * and is 1 only when the deck is open. It never goes down as time passes or as stages move on.
 */
export function loadProgress(stage: LoadStage, msInStage: number): number {
  if (stage === 'done') return 1;
  const [from, to] = SPAN[stage];
  const ms = Number.isFinite(msInStage) ? Math.max(0, msInStage) : 0;
  const creep = 1 - Math.pow(0.5, ms / HALF_MS[stage]);
  return from + (to - from) * creep;
}

/** A whole percent for the read-out. 100 only when the deck is open. */
export function loadPercent(stage: LoadStage, msInStage: number): number {
  if (stage === 'done') return 100;
  return Math.min(99, Math.floor(loadProgress(stage, msInStage) * 100));
}

/** How many of the ring's marks are lit. All of them only when the deck is open. */
export function litMarks(stage: LoadStage, msInStage: number, marks: number = LOAD_MARKS): number {
  const count = Number.isFinite(marks) ? Math.max(0, Math.floor(marks)) : 0;
  if (stage === 'done') return count;
  return Math.min(Math.max(0, count - 1), Math.floor(loadProgress(stage, msInStage) * count));
}
