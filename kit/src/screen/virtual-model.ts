// The ghost phone's body: keys and mouse in, MotionFrames out. Pure: no DOM, no timers.
// The frames go through the same protocol and recognisers as a real phone's.
// Poses and signs: .kiro/steering/sensors.md. Spec: .kiro/specs/kit-screen/ (requirement 9;
// properties 11 to 13).

import type { MotionFrame, PadLayout, Tuning, ZoneSpec } from '../types';
import { upVector } from './deps';
import { COPY } from './copy';

export interface GhostInput {
  left: boolean;
  right: boolean;
  /** Mouse position over the mount, 0..1 from the top-left. Null = the centre. */
  aim: { x: number; y: number } | null;
  /** True for the one frame that carries the shake. */
  shake: boolean;
}

export interface GhostState {
  /** Steer angle in degrees. + = right side lower. */
  readonly steerDeg: number;
  /** `seq` of the next frame. */
  readonly seq: number;
}

/** Time from centre to full lock while a key is held, and back when it is let go. */
export const GHOST_RAMP_MS = 160;

/** How far past the edge of the mount the ghost phone can aim, as a share of its size. */
const AIM_MARGIN = 0.5;

const RAD = Math.PI / 180;

export const NO_GHOST_INPUT: GhostInput = { left: false, right: false, aim: null, shake: false };

export function freshGhost(): GhostState {
  return { steerDeg: 0, seq: 0 };
}

function finiteOr(value: number, fallback: number): number {
  return Number.isFinite(value) ? value : fallback;
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

/**
 * How far the ghost phone turns with a key held. A little past the angle that reads as
 * full lock, so rounding cannot leave `steer` just short of 1. Never above 85, so the
 * pose stays well defined and a landscape phone keeps its top edge clearly to the left.
 */
function fullLock(tuning: Tuning): number {
  return clamp(finiteOr(tuning.steerMaxDeg, 40) * 1.05 + 0.5, 1, 85);
}

/** Move the steer angle towards where the keys say, at a steady rate. */
export function ghostStep(state: GhostState, input: GhostInput, dtMs: number, tuning: Tuning): GhostState {
  const lock = fullLock(tuning);
  const target = (input.right ? lock : 0) - (input.left ? lock : 0);
  const maxMove = (lock * clamp(finiteOr(dtMs, 0), 0, 1000)) / GHOST_RAMP_MS;
  const steerDeg = clamp(state.steerDeg + clamp(target - state.steerDeg, -maxMove, maxMove), -lock, lock);
  return { steerDeg, seq: state.seq };
}

function buildFrame(
  steerDeg: number,
  aim: { x: number; y: number },
  shake: boolean,
  layout: PadLayout,
  tuning: Tuning,
  seq: number,
  t: number,
): MotionFrame {
  let alpha = 0;
  let beta: number;
  let gamma: number;
  let up: [number, number, number];

  if (layout.gestures.includes('point')) {
    // Remote pose: flat, top edge towards the screen. Yaw and pitch aim; roll steers.
    const x = clamp(finiteOr(aim.x, 0.5), -AIM_MARGIN, 1 + AIM_MARGIN);
    const y = clamp(finiteOr(aim.y, 0.5), -AIM_MARGIN, 1 + AIM_MARGIN);
    alpha = (0.5 - x) * 2 * clamp(finiteOr(tuning.pointYawDeg, 22), 0.1, 80);
    beta = (0.5 - y) * 2 * clamp(finiteOr(tuning.pointPitchDeg, 13), 0.1, 40);
    gamma = steerDeg;
    up = upVector(beta, gamma);
  } else {
    // Wheel pose: upright, turned like a steering wheel.
    const s = Math.sin(steerDeg * RAD);
    const c = Math.cos(steerDeg * RAD);
    // Landscape: top edge to the user's left. Portrait: top edge up.
    const wheel: [number, number, number] = layout.orientation === 'landscape' ? [c, s, 0] : [-s, c, 0];
    // The inverse of upVector, so beta and gamma say the same thing as `up`.
    beta = Math.asin(clamp(wheel[1], -1, 1)) / RAD;
    gamma = Math.atan2(-wheel[0], wheel[2]) / RAD;
    up = upVector(beta, gamma);
  }

  const spike = shake ? Math.max(finiteOr(tuning.shakeThreshold, 14), 1) * 1.75 : 0;
  return { seq, t, alpha, beta, gamma, ax: spike, ay: 0, az: 0, up };
}

/** The frame for the ghost phone's present pose. Does not advance `seq`; see `ghostSent`. */
export function ghostFrame(state: GhostState, input: GhostInput, layout: PadLayout, tuning: Tuning, t: number): MotionFrame {
  return buildFrame(state.steerDeg, input.aim ?? { x: 0.5, y: 0.5 }, input.shake, layout, tuning, state.seq, finiteOr(t, 0));
}

/** The state after a frame went out. */
export function ghostSent(state: GhostState): GhostState {
  return { steerDeg: state.steerDeg, seq: state.seq + 1 };
}

/** No key down, mouse at the centre. This is the pose the screen treats as neutral. */
export function neutralGhostFrame(layout: PadLayout, tuning: Tuning, seq: number, t: number): MotionFrame {
  return buildFrame(0, { x: 0.5, y: 0.5 }, false, layout, tuning, seq, finiteOr(t, 0));
}

/** Number keys press zones in layout order: '1' is the first zone. */
export function zoneForKey(layout: PadLayout, key: string): ZoneSpec | null {
  if (!/^[1-9]$/.test(key)) return null;
  return layout.zones[Number(key) - 1] ?? null;
}

/** The key for a zone, or null for the tenth zone onwards. */
export function keyForZone(layout: PadLayout, index: number): string | null {
  return index >= 0 && index < 9 && index < layout.zones.length ? String(index + 1) : null;
}

/**
 * The length of the longest piece of a zone label that cannot wrap. A label may wrap at
 * a space and after a hyphen. kit.css sizes the label from this, never under 12 px.
 */
export function longestPiece(label: string): number {
  const pieces = label.replace(/-/g, '- ').split(/\s+/);
  return Math.max(1, ...pieces.map((piece) => [...piece].length));
}

/** The controls the ghost phone has besides the zone numbers. */
export type GhostControl = 'steer' | 'aim' | 'shake';

export interface GhostKeyHint {
  /** Which control this teaches. */
  id: GhostControl;
  /** Key caps to draw. Empty for the mouse. */
  keys: string[];
  does: string;
}

/** The keys the ghost phone listens to for this layout, besides the zone numbers. */
export function ghostHints(layout: PadLayout): GhostKeyHint[] {
  const hints: GhostKeyHint[] = [];
  if (layout.gestures.includes('tilt')) hints.push({ id: 'steer', keys: ['←', '→'], does: COPY.hintSteer });
  if (layout.gestures.includes('point')) hints.push({ id: 'aim', keys: [], does: COPY.hintAim });
  if (layout.gestures.includes('shake')) hints.push({ id: 'shake', keys: ['Space'], does: COPY.hintShake });
  return hints;
}

/**
 * The hints still worth showing on the card under the ghost phone: a hint is dropped
 * once its control has been used. The phone's own screen keeps every key in view.
 */
export function hintsLeft(hints: GhostKeyHint[], used: ReadonlySet<GhostControl>): GhostKeyHint[] {
  return hints.filter((hint) => !used.has(hint.id));
}
