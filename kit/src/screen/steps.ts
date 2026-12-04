// Where a person is in "scan, tilt, done" for each state of the pairing overlay.
// Pure: no DOM. Spec: .kiro/specs/kit-screen/ (requirements 11.1, 11.4, 13.1).

import type { PadLayout } from '../types';
import { COPY } from './copy';

export type OverlayState = 'pairing' | 'linked' | 'lost';
export type StepState = 'done' | 'now' | 'next';

/**
 * The three steps are scan, tilt, done. While the code is up the person is on "scan".
 * The moment a phone joins, "scan" is done and "tilt" is the next thing to do.
 * "Done" is never ticked here: the overlay has left by then.
 */
export function stepStates(state: OverlayState): [StepState, StepState, StepState] {
  return state === 'linked' ? ['done', 'now', 'next'] : ['now', 'next', 'next'];
}

/** What a step's round mark shows: its number, or a tick once it is done. */
export function stepMark(state: StepState, index: number): string {
  return state === 'done' ? '✓' : String(index + 1);
}

/** Step 2: the motion the layout uses, in the order tilt, point, shake. None: "Move the phone." */
export function motionStep(gestures: PadLayout['gestures']): { name: string; does: string } {
  const steps = COPY.motionSteps;
  return steps.find((step) => gestures.some((g) => g === step.motion)) ?? steps[3];
}
