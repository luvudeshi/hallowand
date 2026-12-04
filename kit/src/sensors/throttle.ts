export interface ThrottleState {
  /** Earliest time the next frame may be emitted, or null before the first. */
  readonly due: number | null;
}

export const INITIAL_THROTTLE: ThrottleState = { due: null };

/**
 * Rate cap with jitter tolerance. Frames are allowed on a fixed schedule of one
 * per `intervalMs`; a frame that arrives a little late does not push the whole
 * schedule back, so 60 Hz sensors with jittery timestamps are not halved to 30.
 * From the first frame, a span of D ms holds at most floor(D / intervalMs) + 1 frames.
 * In any other span at most floor(D / intervalMs) + 2 (a late frame can be followed
 * closely by the next scheduled one).
 * If time goes backwards (phone clock restart) the schedule restarts.
 */
export function throttleStep(state: ThrottleState, t: number, intervalMs: number): [ThrottleState, boolean] {
  const due = state.due;
  if (due === null || t < due - intervalMs) return [{ due: t + intervalMs }, true];
  if (t < due) return [state, false];
  const next = t - due > intervalMs ? t + intervalMs : due + intervalMs;
  return [{ due: next }, true];
}
