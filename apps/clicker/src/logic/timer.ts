// Presentation timer. It never reads a clock: the caller passes `now` (milliseconds) in.

export interface Timer {
  readonly running: boolean;
  /** Time banked while paused, in ms, at least 0. */
  readonly accumulatedMs: number;
  /** The `now` at the last start, or null while paused. */
  readonly startedAt: number | null;
}

export function createTimer(): Timer {
  return { running: false, accumulatedMs: 0, startedAt: null };
}

export function resetTimer(): Timer {
  return createTimer();
}

/** Ms since the timer started running, never negative; 0 for a bad `now`. */
function sinceStart(timer: Timer, now: number): number {
  if (timer.startedAt === null || !Number.isFinite(now)) return 0;
  return Math.max(0, now - timer.startedAt);
}

export function startTimer(timer: Timer, now: number): Timer {
  if (timer.running || !Number.isFinite(now)) return timer;
  return { running: true, accumulatedMs: timer.accumulatedMs, startedAt: now };
}

export function pauseTimer(timer: Timer, now: number): Timer {
  if (!timer.running) return timer;
  return { running: false, accumulatedMs: timer.accumulatedMs + sinceStart(timer, now), startedAt: null };
}

export function elapsedMs(timer: Timer, now: number): number {
  return timer.accumulatedMs + sinceStart(timer, now);
}
