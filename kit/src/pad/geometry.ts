// Rectangles, the side a sideways phone is held, and the quarter turn of the stage. Pure.
// Spec: .kiro/specs/kit-pad/ (requirement 7). Sensor rule: .kiro/steering/sensors.md point 7.

import type { PadLayout } from '../types';

export interface Size {
  w: number;
  h: number;
}

export interface Point {
  x: number;
  y: number;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Insets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

/** Degrees the stage is turned, clockwise, as in CSS `rotate()`. */
export type Rotation = 0 | 90 | -90;

/** 1: the phone's top edge points to the user's left (`up[0] > 0`). -1: to the right. */
export type Side = 1 | -1;

/** About 20 degrees. Below this the phone is too flat or too upright to say which side is up. */
export const SIDE_THRESHOLD = 0.35;

/** The side only changes on a clear reading, so a flat phone does not flip the page. */
export function nextSide(side: Side, up0: number): Side {
  if (!Number.isFinite(up0) || Math.abs(up0) < SIDE_THRESHOLD) return side;
  return up0 > 0 ? 1 : -1;
}

/**
 * Landscape layouts on a tall viewport (rotation lock) are turned so they read upright.
 * With the top edge to the user's left, the device's +x edge points up, so the content
 * needs a clockwise quarter turn.
 */
export function rotationFor(orientation: PadLayout['orientation'], viewport: Size, side: Side): Rotation {
  if (orientation !== 'landscape' || viewport.w >= viewport.h) return 0;
  return side === 1 ? 90 : -90;
}

export function stageSize(viewport: Size, rotation: Rotation): Size {
  return rotation === 0 ? { w: viewport.w, h: viewport.h } : { w: viewport.h, h: viewport.w };
}

/** Viewport point (clientX, clientY) to stage point. The stage is centred on the viewport. */
export function toStage(p: Point, viewport: Size, rotation: Rotation): Point {
  if (rotation === 90) return { x: p.y, y: viewport.w - p.x };
  if (rotation === -90) return { x: viewport.h - p.y, y: p.x };
  return { x: p.x, y: p.y };
}

/** The reverse of `toStage`. */
export function toViewport(p: Point, viewport: Size, rotation: Rotation): Point {
  if (rotation === 90) return { x: viewport.w - p.y, y: p.x };
  if (rotation === -90) return { x: p.y, y: viewport.h - p.x };
  return { x: p.x, y: p.y };
}

/** Safe-area insets measured on the viewport, re-expressed on the turned stage. */
export function rotateInsets(insets: Insets, rotation: Rotation): Insets {
  if (rotation === 90) {
    return { left: insets.top, top: insets.right, right: insets.bottom, bottom: insets.left };
  }
  if (rotation === -90) {
    return { left: insets.bottom, top: insets.left, right: insets.top, bottom: insets.right };
  }
  return { top: insets.top, right: insets.right, bottom: insets.bottom, left: insets.left };
}

/** Half-open, so two rectangles that share an edge never both contain a point. */
export function contains(r: Rect, p: Point): boolean {
  return p.x >= r.x && p.x < r.x + r.w && p.y >= r.y && p.y < r.y + r.h;
}

/** A number that is safe to lay out with: finite and not negative. */
export function px(value: number): number {
  return Number.isFinite(value) && value > 0 ? value : 0;
}
