// Spotlight size. Pure.

import type { Size } from './geometry';

export const SPOTLIGHT_MIN_PX = 48;
/** Radius as a share of the stage's shorter side at scale 1. */
export const SPOTLIGHT_BASE = 0.22;
export const SPOTLIGHT_SCALE_MIN = 0.5;
export const SPOTLIGHT_SCALE_MAX = 2.5;
export const SPOTLIGHT_SCALE_STEP = 0.25;

function clampScale(scale: number): number {
  if (Number.isNaN(scale)) return 1;
  return Math.min(SPOTLIGHT_SCALE_MAX, Math.max(SPOTLIGHT_SCALE_MIN, scale));
}

/**
 * Radius in CSS pixels. Never below SPOTLIGHT_MIN_PX and never above half the
 * stage's shorter side (or SPOTLIGHT_MIN_PX on a stage too small for both).
 */
export function spotlightRadius(stage: Size, scale: number): number {
  const shorterRaw = Math.min(stage.width, stage.height);
  const shorter = Number.isFinite(shorterRaw) && shorterRaw > 0 ? shorterRaw : 0;
  const upper = Math.max(SPOTLIGHT_MIN_PX, shorter / 2);
  const wanted = shorter * SPOTLIGHT_BASE * clampScale(scale);
  return Math.min(upper, Math.max(SPOTLIGHT_MIN_PX, wanted));
}

/** One step smaller or larger, kept inside the allowed range. */
export function stepSpotlightScale(scale: number, direction: -1 | 1): number {
  const stepped = clampScale(scale) + direction * SPOTLIGHT_SCALE_STEP;
  // Round to the step grid so repeated steps do not drift.
  return clampScale(Math.round(stepped / SPOTLIGHT_SCALE_STEP) * SPOTLIGHT_SCALE_STEP);
}

/** How long the spotlight takes to close in or open out. */
export const SPOTLIGHT_EASE_MS = 280;

/**
 * How far on the spotlight is, 0..1, `ms` after it was told to go from `from` to `to`.
 * It leaves `from` at once, eases out, lands on `to` after SPOTLIGHT_EASE_MS and never goes back.
 */
export function spotlightAmount(from: number, to: number, ms: number): number {
  const start = Number.isFinite(from) ? Math.min(1, Math.max(0, from)) : 0;
  const end = Number.isFinite(to) ? Math.min(1, Math.max(0, to)) : 0;
  if (Number.isNaN(ms)) return end;
  const t = Math.min(1, Math.max(0, ms / SPOTLIGHT_EASE_MS));
  const eased = 1 - (1 - t) * (1 - t) * (1 - t);
  return start + (end - start) * eased;
}
