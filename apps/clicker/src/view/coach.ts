// One small lesson at a time: which control to teach next, and what counts as having used it.
// Pure: storage is passed in.

import type { Action } from './actions';

export type LessonId = 'next' | 'draw' | 'spotlight' | 'notes';

/** The order the lessons are offered in. */
export const LESSONS: readonly LessonId[] = ['next', 'draw', 'spotlight', 'notes'];

export interface Lesson {
  /** Key caps shown at the start of the card. */
  readonly keys: readonly string[];
  readonly text: string;
}

export const LESSON_COPY: Readonly<Record<LessonId, Lesson>> = {
  next: { keys: ['→'], text: 'The right arrow moves to the next slide. The left one goes back.' },
  draw: { keys: ['Drag'], text: 'Hold the mouse button and drag to draw on the slide. C wipes it clean.' },
  spotlight: { keys: ['S'], text: 'S dims the room and leaves a spotlight where you point.' },
  notes: { keys: ['N'], text: 'N opens your speaker notes. They show on your phone as you talk.' },
};

export const COACH_KEY = 'planchette.clicker.taught';

/** The part of `localStorage` the lessons use. */
export interface CoachStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function isLesson(value: string): value is LessonId {
  return (LESSONS as readonly string[]).includes(value);
}

/** The first lesson, in order, that has not been done. Null when all are done. */
export function nextLesson(done: ReadonlySet<LessonId>): LessonId | null {
  for (const id of LESSONS) if (!done.has(id)) return id;
  return null;
}

/** The lesson an action completes, or null. Using a control once is the whole lesson. */
export function lessonForAction(action: Action): LessonId | null {
  switch (action.type) {
    case 'next':
    case 'prev':
    case 'first':
    case 'last':
      return 'next';
    case 'spotlight-toggle':
      return 'spotlight';
    case 'hold':
      if (!action.down) return null;
      return action.hold === 'ink' ? 'draw' : 'spotlight';
    case 'notes':
      return 'notes';
    default:
      return null;
  }
}

/** The same set when the lesson was already done, so callers can tell if anything changed. */
export function markTaught(done: ReadonlySet<LessonId>, id: LessonId): ReadonlySet<LessonId> {
  if (done.has(id)) return done;
  return new Set([...done, id]);
}

/** The lessons done in this browser. Never throws; anything it cannot read counts as nothing done. */
export function readTaught(storage: CoachStorage | null): ReadonlySet<LessonId> {
  if (storage === null) return new Set();
  try {
    const raw = storage.getItem(COACH_KEY) ?? '';
    return new Set(raw.split(',').filter(isLesson));
  } catch {
    return new Set();
  }
}

/** Remember the lessons done. Returns false if storage refused. Never throws. */
export function writeTaught(storage: CoachStorage | null, done: ReadonlySet<LessonId>): boolean {
  if (storage === null) return false;
  try {
    storage.setItem(COACH_KEY, LESSONS.filter((id) => done.has(id)).join(','));
    return true;
  } catch {
    return false;
  }
}
