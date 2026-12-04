// Steering the hero by hand: the maths that turns a mouse position or a real
// phone's tilt into a place on the board. Pure, no DOM, so it is tested in
// Node. See .kiro/specs/site/design.md, "The live hero".

import { BOARD, boardGlyphs, type Glyph, type Point } from './board';
import type { Pose } from './seance';

/** How the phone is held. Both run -1..1. Plus is right for `steer` and down the board for `pitch`. */
export interface Tilt {
  steer: number;
  pitch: number;
}

/** Degrees of real left and right tilt that count as full `steer`. */
export const DEVICE_STEER_DEG = 30;
/** Degrees of real front and back tilt, from where the phone was first held, that count as full `pitch`. */
export const DEVICE_PITCH_DEG = 25;
/** How far the planchette leans at full `steer`, in degrees. */
export const LEAN_DEG = 14;
/** The follow step covers about 63 percent of the way in this many milliseconds. */
export const FOLLOW_MS = 110;
/** How long the window must rest on a letter before the read-out takes it. */
export const DWELL_MS = 350;
/** The read-out keeps this many letters. */
export const READOUT_LENGTH = 8;

const clamp = (n: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, n));
/** NaN and infinities count as the middle. */
const unit = (n: number): number => (Number.isFinite(n) ? clamp(n, -1, 1) : 0);

/** A pointer anywhere in the window. The left edge is full left, the top edge is the top of the board. */
export function tiltFromPointer(x: number, y: number, width: number, height: number): Tilt {
  if (!(width > 0) || !(height > 0)) return { steer: 0, pitch: 0 };
  return { steer: unit((2 * x) / width - 1), pitch: unit((2 * y) / height - 1) };
}

/**
 * A real phone. `gamma` is its left and right tilt and `beta` its front and
 * back tilt, both in degrees, as the browser reports them. `restBeta` is how
 * it was held at first, so pitch is measured from there. Missing readings
 * count as level.
 */
export function tiltFromDevice(beta: number | null, gamma: number | null, restBeta: number): Tilt {
  const rest = Number.isFinite(restBeta) ? restBeta : 0;
  return {
    steer: unit((gamma ?? 0) / DEVICE_STEER_DEG),
    pitch: unit(((beta ?? rest) - rest) / DEVICE_PITCH_DEG),
  };
}

/** How far the planchette's outline reaches from the middle of its window (the shape drawn in render.ts). */
export const PLANCHETTE_REACH = { up: 68, side: 40, down: 47 } as const;

/**
 * The rectangle the middle of the window may visit. The whole planchette,
 * not only its window, stays inside the board's border. The top is a little
 * lower than it could be: the letters sit in the middle band, so the
 * planchette stays where there is something to point at.
 */
export const STEER_AREA = {
  left: BOARD.inset + PLANCHETTE_REACH.side,
  right: BOARD.width - BOARD.inset - PLANCHETTE_REACH.side,
  top: 130,
  bottom: BOARD.height - BOARD.inset - PLANCHETTE_REACH.down,
} as const;

/** Where on the board a tilt puts the planchette. Always inside the border. */
export function targetPose(tilt: Tilt): Pose {
  const steer = unit(tilt.steer);
  const pitch = unit(tilt.pitch);
  return {
    x: BOARD.width / 2 + (steer * (STEER_AREA.right - STEER_AREA.left)) / 2,
    y: STEER_AREA.top + ((pitch + 1) / 2) * (STEER_AREA.bottom - STEER_AREA.top),
    rotate: steer * LEAN_DEG,
  };
}

/**
 * One eased step from `from` towards `to`. It covers a fraction of the gap
 * that depends only on the time passed, so it never overshoots and a long
 * frame is as safe as a short one.
 */
export function follow(from: Pose, to: Pose, dtMs: number): Pose {
  const part = dtMs > 0 ? 1 - Math.exp(-dtMs / FOLLOW_MS) : 0;
  const step = (a: number, b: number): number => a + (b - a) * part;
  return { x: step(from.x, to.x), y: step(from.y, to.y), rotate: step(from.rotate, to.rotate) };
}

/** True once a pose is close enough to another that the eye cannot tell. */
export function arrived(from: Pose, to: Pose): boolean {
  return Math.hypot(from.x - to.x, from.y - to.y) < 0.4 && Math.abs(from.rotate - to.rotate) < 0.2;
}

/** The letter closest to a point of the board. Used to place the planchette with no glide. */
export function nearestLetter(point: Point): Glyph {
  const glyphs = boardGlyphs();
  let best = glyphs[0] as Glyph;
  let bestGap = Number.POSITIVE_INFINITY;
  for (const glyph of glyphs) {
    const gap = Math.hypot(glyph.x - point.x, glyph.y - point.y);
    if (gap < bestGap) {
      best = glyph;
      bestGap = gap;
    }
  }
  return best;
}

/** The letter whose middle is inside the window at `point`, or null. */
export function letterUnder(point: Point): string | null {
  if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) return null;
  const glyph = nearestLetter(point);
  return Math.hypot(glyph.x - point.x, glyph.y - point.y) <= BOARD.windowRadius ? glyph.char : null;
}

/** What the read-out remembers between frames. */
export interface Dwell {
  /** The letter under the window now, or null. */
  letter: string | null;
  /** How long it has been there. */
  sinceMs: number;
  /** True once this rest has been written down, so one rest adds one letter. */
  taken: boolean;
  /** The letters rested on so far, newest last, eight at most. */
  text: string;
}

export const NO_DWELL: Dwell = { letter: null, sinceMs: 0, taken: false, text: '' };

/** One frame of the read-out: a letter is added after the window has rested on it for `DWELL_MS`. */
export function dwell(state: Dwell, letter: string | null, dtMs: number): Dwell {
  const dt = dtMs > 0 && Number.isFinite(dtMs) ? dtMs : 0;
  if (letter !== state.letter) return { letter, sinceMs: 0, taken: false, text: state.text };
  const sinceMs = state.sinceMs + dt;
  if (letter === null || state.taken || sinceMs < DWELL_MS) return { ...state, sinceMs };
  return { letter, sinceMs, taken: true, text: (state.text + letter).slice(-READOUT_LENGTH) };
}
