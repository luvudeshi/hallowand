// The laser's soft trail, its size and its idle fade. Pure: time is passed in.

import { clamp01, type Size, type UnitPoint } from './geometry';

export interface TrailPoint {
  readonly x: number;
  readonly y: number;
  /** Milliseconds, any monotonic clock. */
  readonly t: number;
}

export type Trail = readonly TrailPoint[];

export interface TrailSegment {
  readonly from: TrailPoint;
  readonly to: TrailPoint;
  /** 0..1 */
  readonly alpha: number;
  /** 0..1 of the laser dot's diameter. */
  readonly width: number;
}

export const TRAIL_MS = 420;
export const TRAIL_MAX_POINTS = 64;
export const LASER_IDLE_MS = 3000;
export const LASER_FADE_MS = 400;
export const LASER_MIN_RADIUS = 6;
export const LASER_MAX_RADIUS = 16;
/** Dot radius as a share of the stage's shorter side, before clamping. */
const LASER_RADIUS_SHARE = 0.011;

const EMPTY: Trail = Object.freeze([]);

/** Drop points older than the trail's lifetime. Returns the same array when nothing was dropped. */
export function pruneTrail(trail: Trail, now: number): Trail {
  if (!Number.isFinite(now)) return trail;
  let firstFresh = 0;
  while (firstFresh < trail.length) {
    const point = trail[firstFresh];
    if (point !== undefined && now - point.t <= TRAIL_MS) break;
    firstFresh++;
  }
  if (firstFresh === 0) return trail;
  return firstFresh >= trail.length ? EMPTY : trail.slice(firstFresh);
}

/** Add the laser's newest position. Bad points and times are ignored. */
export function pushTrail(trail: Trail, p: UnitPoint, t: number): Trail {
  if (!Number.isFinite(p.x) || !Number.isFinite(p.y) || !Number.isFinite(t)) return trail;
  const last = trail[trail.length - 1];
  // Time ran backwards (a new clock, a reconnect): start again.
  const base = last !== undefined && t < last.t ? EMPTY : pruneTrail(trail, t);
  const next = [...base, { x: clamp01(p.x), y: clamp01(p.y), t }];
  return next.length > TRAIL_MAX_POINTS ? next.slice(next.length - TRAIL_MAX_POINTS) : next;
}

/** How strong a trail point of this age is: 1 when new, 0 from TRAIL_MS on, never rising with age. */
export function trailAlpha(ageMs: number): number {
  if (Number.isNaN(ageMs)) return 0;
  const left = clamp01(1 - Math.max(0, ageMs) / TRAIL_MS);
  return left * left;
}

/** The trail as line segments, oldest first. Alpha and width grow towards the newest point. */
export function trailSegments(trail: Trail, now: number): TrailSegment[] {
  const segments: TrailSegment[] = [];
  for (let i = 1; i < trail.length; i++) {
    const from = trail[i - 1];
    const to = trail[i];
    if (from === undefined || to === undefined) continue;
    const alpha = trailAlpha(now - to.t);
    segments.push({ from, to, alpha, width: Math.sqrt(alpha) });
  }
  return segments;
}

/** 1 while the laser has moved recently, then a short fade to 0. */
export function laserOpacity(idleMs: number): number {
  if (Number.isNaN(idleMs)) return 0;
  if (idleMs <= LASER_IDLE_MS) return 1;
  return clamp01(1 - (idleMs - LASER_IDLE_MS) / LASER_FADE_MS);
}

/** The dot's radius in CSS pixels: scales with the stage, stays readable and never huge. */
export function laserRadius(stage: Size): number {
  const shorter = Math.min(stage.width, stage.height);
  if (!Number.isFinite(shorter)) return LASER_MIN_RADIUS;
  return Math.min(LASER_MAX_RADIUS, Math.max(LASER_MIN_RADIUS, shorter * LASER_RADIUS_SHARE));
}
