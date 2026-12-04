// What the Workshop page and the preview phone (the same page, in a frame, with
// ?frame=phone) say to each other. Both are on one origin, so they call each other
// directly through one property on the page's window. Types only, plus the lookup.
// Spec: .kiro/specs/kit-workshop/design.md ("How the preview phone is wired").

import type { Channel, MotionFrame } from '../types';

/** What the frame offers the page. */
export interface FrameApi {
  /** Join the preview pad on this channel, starting the pad page afresh. */
  attach(channel: Channel, room: string): void;
  /** A motion frame from the ghost pose maths, as the sensors would give it. */
  frame(frame: MotionFrame): void;
  /** Press or let go of the zone at this place in the layout, as a finger would. */
  press(index: number, down: boolean): void;
}

/** What the page offers the frame. */
export interface PageApi {
  ready(api: FrameApi): void;
  /** A key pressed while the frame had focus. True when the page used it. */
  key(key: string, down: boolean, repeat: boolean): boolean;
  /** The pad asked to vibrate. */
  vibrate(pattern: number[]): void;
}

export const BRIDGE_KEY = '__hallowandWorkshop';

/** The page's side of the bridge, from inside the frame. Null when there is none. */
export function pageApiFrom(win: Window): PageApi | null {
  try {
    const parent = win.parent;
    if (parent === win) return null;
    const api: unknown = Reflect.get(parent, BRIDGE_KEY);
    return typeof api === 'object' && api !== null ? (api as PageApi) : null;
  } catch {
    return null;
  }
}

/** Offer the page's side of the bridge. */
export function offerPageApi(win: Window, api: PageApi): void {
  Reflect.set(win, BRIDGE_KEY, api);
}
