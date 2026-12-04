// How the ghost hand holds the preview phone, and when the preview must take a new
// neutral pose. The hand jumps from one hold to another when the design changes; a real
// phone never does, so this lives in the Workshop and not in the kit. Pure: no DOM.
// Spec: .kiro/specs/kit-workshop/ (requirement 14; property 9).

import type { PadLayout } from '../types';

/** Flat like a remote when the layout points; upright like a wheel otherwise, by orientation. */
export type Hold = 'remote' | 'wheel-portrait' | 'wheel-landscape';

type Held = Pick<PadLayout, 'gestures' | 'orientation'>;

/** The hold the ghost pose maths uses for a layout. */
export function holdFor(layout: Held): Hold {
  if (layout.gestures.includes('point')) return 'remote';
  return layout.orientation === 'landscape' ? 'wheel-landscape' : 'wheel-portrait';
}

/** True when the hand holds the phone differently for the two layouts. */
export function holdChanged(before: Held, after: Held): boolean {
  return holdFor(before) !== holdFor(after);
}

/**
 * Frames to let pass after the hold changes. A frame from the old hold may still be on its
 * way, and it must not become the neutral pose.
 */
export const SETTLE_FRAMES = 3;

/** The wait after a hold change: how many frames are still to come. */
export interface Settle {
  readonly left: number;
}

/** No wait is running. */
export const SETTLED: Settle = { left: 0 };

/** The hold just changed: start the wait. */
export function startSettle(): Settle {
  return { left: SETTLE_FRAMES };
}

/** One frame arrived. The flag is true once, on the frame that ends the wait: re-centre now. */
export function settleStep(state: Settle): [Settle, boolean] {
  if (state.left <= 0) return [state, false];
  const left = state.left - 1;
  return [{ left }, left === 0];
}
