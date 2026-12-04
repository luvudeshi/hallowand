// What the phone shows for Clicker, and the text sent to it. Pure.
// The layout is fixed by issue #9; tests pin it.

import type { DisplayPatch, PadLayout } from 'planchette';

export const CLICKER_APP_NAME = 'Clicker';

export const CLICKER_LAYOUT: PadLayout = {
  orientation: 'portrait',
  gestures: ['point'],
  title: CLICKER_APP_NAME,
  theme: 'spectral',
  zones: [
    { id: 'prev', label: 'Back', area: 'left', mode: 'tap' },
    { id: 'next', label: 'Next', area: 'right', mode: 'tap' },
    { id: 'spotlight', label: 'Spotlight', area: 'bottom', mode: 'hold' },
    { id: 'ink', label: 'Ink', area: 'top', mode: 'hold' },
    { id: 'recenter', label: 'Re-centre', area: 'center', mode: 'tap' },
  ],
  display: [
    { id: 'slide', kind: 'text', label: 'Slide' },
    { id: 'timer', kind: 'text', label: 'Time' },
    { id: 'next', kind: 'image', label: 'Next' },
    { id: 'notes', kind: 'notes', label: 'Notes' },
  ],
};

function wholeAtLeastOne(v: number): number {
  // Capped so the number always prints as plain digits.
  return Number.isFinite(v) && v >= 1 ? Math.min(Math.floor(v), Number.MAX_SAFE_INTEGER) : 1;
}

/** "3 / 12" for the 0-based slide `index`. Always a slide that exists. */
export function slideLabel(index: number, pageCount: number): string {
  const count = wholeAtLeastOne(pageCount);
  const zeroBased = Number.isFinite(index) ? Math.trunc(index) : 0;
  const shown = Math.min(count, Math.max(1, zeroBased + 1));
  return `${shown} / ${count}`;
}

export interface SlidePatchInput {
  readonly index: number;
  readonly pageCount: number;
  readonly note: string;
  /** Data URL of the following slide, or '' on the last slide. */
  readonly nextThumbnail: string;
}

/** Everything the phone shows that changes with the slide. */
export function slidePatch(input: SlidePatchInput): DisplayPatch {
  return {
    slide: slideLabel(input.index, input.pageCount),
    notes: input.note,
    next: input.nextThumbnail,
  };
}
