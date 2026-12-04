// Which "hold" sources are down right now. Pure and immutable.
// Spotlight can be latched (S) or held (phone zone); ink is held by the phone zone or the mouse button.

import type { HoldName } from './actions';

export interface Holds {
  /** Toggled by S or the Spotlight control. */
  readonly spotlightLatched: boolean;
  readonly spotlightZone: boolean;
  readonly inkZone: boolean;
  /** Primary mouse button held on the stage. */
  readonly inkMouse: boolean;
}

export type HoldEvent =
  | { readonly kind: 'spotlight-toggle' }
  | { readonly kind: 'zone'; readonly hold: HoldName; readonly down: boolean }
  | { readonly kind: 'mouse'; readonly down: boolean }
  /** The phone dropped: anything it was holding is released. */
  | { readonly kind: 'pad-lost' };

export const NO_HOLDS: Holds = Object.freeze({
  spotlightLatched: false,
  spotlightZone: false,
  inkZone: false,
  inkMouse: false,
});

/** Apply one event. Returns the same object when nothing changed. */
export function applyHold(holds: Holds, event: HoldEvent): Holds {
  switch (event.kind) {
    case 'spotlight-toggle':
      return { ...holds, spotlightLatched: !holds.spotlightLatched };
    case 'zone':
      if (event.hold === 'spotlight') {
        return holds.spotlightZone === event.down ? holds : { ...holds, spotlightZone: event.down };
      }
      return holds.inkZone === event.down ? holds : { ...holds, inkZone: event.down };
    case 'mouse':
      return holds.inkMouse === event.down ? holds : { ...holds, inkMouse: event.down };
    case 'pad-lost':
      return holds.spotlightZone || holds.inkZone ? { ...holds, spotlightZone: false, inkZone: false } : holds;
  }
}

export function isSpotlight(holds: Holds): boolean {
  return holds.spotlightLatched || holds.spotlightZone;
}

export function isInking(holds: Holds): boolean {
  return holds.inkZone || holds.inkMouse;
}

/** Where a laser point came from: the mouse on the stage, or the phone. */
export type PointSource = 'mouse' | 'phone';

export interface PointContext {
  readonly holds: Holds;
  /** The connected phone is the virtual one, which only repeats the mouse, a little late. */
  readonly virtualPad: boolean;
  /** The mouse pointer is over the stage. */
  readonly mouseOnStage: boolean;
}

/**
 * May this source move the laser (and the ink) right now? Two sources at once make the dot
 * and a stroke jump between two places, so while one is drawing the other waits, and the
 * virtual phone gives way to the mouse it copies. For any context at least one source may.
 */
export function pointAllowed(source: PointSource, context: PointContext): boolean {
  const { holds, virtualPad, mouseOnStage } = context;
  if (source === 'phone') {
    if (holds.inkMouse) return false;
    return !(virtualPad && mouseOnStage);
  }
  // The mouse waits only while a real phone is the one drawing.
  return !(holds.inkZone && !holds.inkMouse && !virtualPad);
}
