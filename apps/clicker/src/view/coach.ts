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
  next: { keys: ['←', '→'], text: 'The arrow keys change slides.' },
  draw: { keys: ['Drag'], text: 'Drag to draw. C wipes it clean.' },
  spotlight: { keys: ['S'], text: 'S dims the room round your pointer.' },
  notes: { keys: ['N'], text: 'N opens your speaker notes.' },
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

/**
 * "Got it" on a card: that lesson and every one after it are put away, so the cards
 * do not come one after another. The same set when nothing changes.
 */
export function putAwayFrom(done: ReadonlySet<LessonId>, id: LessonId): ReadonlySet<LessonId> {
  const from = LESSONS.indexOf(id);
  const rest = LESSONS.slice(from < 0 ? LESSONS.length : from);
  if (rest.every((lesson) => done.has(lesson))) return done;
  return new Set([...done, ...rest]);
}

/** What the card corner needs to know. */
export interface CardState {
  /** This browser has not re-centred yet. */
  readonly hintOwed: boolean;
  /** A pad is connected. */
  readonly connected: boolean;
  /** The pad is the kit's virtual phone. The mouse aims it, so there is nothing to re-centre. */
  readonly virtualPad: boolean;
  /** A pad is pairing: its overlay owns the screen. */
  readonly pairing: boolean;
  /** The pause before a lesson card is over. */
  readonly coachReady: boolean;
  /** The keys sheet is open. */
  readonly keysOpen: boolean;
  readonly taught: ReadonlySet<LessonId>;
}

/** True while the re-centre hint and its target should show: a real phone is connected and it is still owed. */
export function hintWanted(state: Pick<CardState, 'hintOwed' | 'connected' | 'virtualPad'>): boolean {
  return state.hintOwed && state.connected && !state.virtualPad;
}

/** The one card to show, or null. The re-centre hint comes before any lesson; never two at once. */
export function cardToShow(state: CardState): 'hint' | LessonId | null {
  if (hintWanted(state)) return 'hint';
  if (!state.coachReady || state.keysOpen || state.pairing) return null;
  return nextLesson(state.taught);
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
