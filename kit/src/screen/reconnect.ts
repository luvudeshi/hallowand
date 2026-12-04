// When the screen tries to host again after a drop. Pure.
// Spec: .kiro/specs/kit-screen/ (requirement 8.2, 8.3; property 14).

/** Waits before the first, second and third attempt. After that the last wait repeats. */
export const RETRY_WAITS_MS: readonly number[] = [1000, 2000, 4000];

/** Measured from the drop. With no hello by then, the screen gives up. */
export const GIVE_UP_MS = 20000;

/** Wait before attempt `attempt` (0-based). */
export function retryWait(attempt: number): number {
  const last = RETRY_WAITS_MS.length - 1;
  const index = Number.isFinite(attempt) ? Math.min(last, Math.max(0, Math.floor(attempt))) : last;
  return RETRY_WAITS_MS[index] ?? GIVE_UP_MS;
}

/** Times of every attempt before the give-up time, measured from the drop. */
export function retryTimes(): number[] {
  const times: number[] = [];
  for (let attempt = 0, at = retryWait(0); at < GIVE_UP_MS; attempt++, at += retryWait(attempt)) times.push(at);
  return times;
}
