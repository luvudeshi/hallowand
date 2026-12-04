// mm:ss formatting for the presentation timer.

/** Whole seconds as `mm:ss`. Minutes are not wrapped at 60. Anything that is not a finite number is `00:00`. */
export function formatClock(seconds: number): string {
  if (!Number.isFinite(seconds)) return '00:00';
  const whole = Math.min(Math.max(Math.floor(seconds), 0), Number.MAX_SAFE_INTEGER);
  const minutes = Math.floor(whole / 60);
  const rest = whole - minutes * 60;
  return `${String(minutes).padStart(2, '0')}:${String(rest).padStart(2, '0')}`;
}

/** The inverse of `formatClock`: `"62:05"` gives 3725. Returns null for anything else. */
export function parseClock(text: string): number | null {
  const match = /^(\d{2,}):([0-5]\d)$/.exec(text);
  if (match === null) return null;
  const seconds = Number(match[1]) * 60 + Number(match[2]);
  return Number.isSafeInteger(seconds) ? seconds : null;
}
