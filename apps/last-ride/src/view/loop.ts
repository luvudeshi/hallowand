// Fixed-step accumulator. The race always advances in steps of STEP seconds,
// however long a frame took.

export const STEP = 1 / 60;
export const MAX_STEPS = 5;
/** Longest frame the loop will believe. Anything longer is a stalled tab. */
export const MAX_FRAME = 0.25;

export interface Advance {
  steps: number; // race steps owed for this frame, 0..MAX_STEPS
  carry: number; // time left over, 0 <= carry < STEP
  blend: number; // carry / STEP, for drawing between two states
}

export function advance(carry: number, frameSeconds: number): Advance {
  const before = Number.isFinite(carry) && carry > 0 ? Math.min(carry, STEP) : 0;
  const frame = Number.isFinite(frameSeconds) && frameSeconds > 0 ? Math.min(frameSeconds, MAX_FRAME) : 0;
  let total = before + frame;
  let steps = Math.floor(total / STEP);
  if (steps > MAX_STEPS) {
    // Too far behind: run what we may and drop the rest.
    steps = MAX_STEPS;
    total = 0;
  } else {
    total -= steps * STEP;
  }
  // Floating point can leave the remainder a hair outside the range.
  if (total < 0) total = 0;
  if (total >= STEP) total = STEP * 0.999999;
  return { steps, carry: total, blend: total / STEP };
}
