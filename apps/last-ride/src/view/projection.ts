// Pseudo-3D projection. Pure maths: where a point of the road lands on screen.
// World units are the logic's: metres along the road (z), metres from the road
// centre (x). Screen units are CSS pixels. See .kiro/specs/last-ride-view/design.md.

import { clamp, finite } from './ride';

export const SEGMENT_LENGTH = 2; // metres between slice lines
export const DRAW_DISTANCE = 170; // metres ahead of the camera
export const NEAR = 2.5; // nearest depth that is drawn
export const KART_DEPTH = 7.5; // the player's kart is this far ahead of the camera
export const CAMERA_HEIGHT = 2.6; // metres above the road: high enough to see the road over the kart
export const CAMERA_FOLLOW = 0.8; // share of the kart's sideways position the camera takes
export const CURVE_VISUAL = 0.01; // sideways metres per metre squared, per unit of logic curvature
export const HORIZON = 0.42; // horizon line as a share of the height
export const FOG_START = 36;
export const FOG_FULL = 165;

export interface Viewport {
  width: number; // CSS pixels
  height: number;
}

export interface Camera {
  x: number; // metres from the road centre
  z: number; // metres along the road
  height: number; // metres above the road
  focal: number; // pixels per metre at a depth of one metre
  horizonY: number; // pixels from the top
  centreX: number; // pixels from the left
}

/** A chase camera behind a kart at sideways position `kartX` that has driven `distance` metres. */
export function makeCamera(view: Viewport, kartX: number, distance: number): Camera {
  const width = Math.max(1, finite(view.width, 1));
  const height = Math.max(1, finite(view.height, 1));
  return {
    x: finite(kartX) * CAMERA_FOLLOW,
    z: finite(distance) - KART_DEPTH,
    height: CAMERA_HEIGHT,
    // Wide enough to show the road, and never so narrow that the road line at NEAR is above the bottom edge.
    focal: Math.max(0.62 * Math.min(width, height * 2.1), 0.73 * height),
    horizonY: height * HORIZON,
    centreX: width / 2,
  };
}

/** Pixels per metre at `depth` metres ahead of the camera. */
export function scaleAt(camera: Camera, depth: number): number {
  return camera.focal / Math.max(NEAR, finite(depth, DRAW_DISTANCE));
}

/** Screen y of a point `height` metres above the road, `depth` metres ahead. */
export function screenY(camera: Camera, depth: number, height = 0): number {
  return camera.horizonY + (camera.height - height) * scaleAt(camera, depth);
}

/** How much fog hides a thing at `depth` metres: 0 is clear, 1 is gone. Never falls as depth grows. */
export function fogAt(depth: number): number {
  const t = clamp((finite(depth, FOG_FULL) - FOG_START) / (FOG_FULL - FOG_START), 0, 1);
  return t * t * (3 - 2 * t);
}

export interface RoadSlice {
  index: number; // which segment starts at this line: floor(z / SEGMENT_LENGTH)
  z: number; // world metres
  depth: number; // metres ahead of the camera
  offset: number; // sideways metres the bend has moved the road centre here
  x: number; // road centre on screen
  y: number; // road line on screen
  halfWidth: number; // half the road width on screen
  scale: number; // pixels per metre here
  fog: number;
}

/**
 * Project the road from NEAR to DRAW_DISTANCE, near to far. `curvature(z)` is the
 * logic's bend at world position z. The bend is integrated twice from the camera,
 * so the road leaves the bottom of the screen straight and curls towards the horizon.
 */
export function projectRoad(camera: Camera, curvature: (z: number) => number, roadHalfWidth: number): RoadSlice[] {
  const slices: RoadSlice[] = [];
  const half = Math.max(0, finite(roadHalfWidth));
  let slope = 0;
  let offset = 0;
  let last = 0;

  const add = (depth: number): void => {
    const ds = depth - last;
    const mid = camera.z + last + ds / 2;
    slope += finite(curvature(mid)) * CURVE_VISUAL * ds;
    offset += slope * ds;
    last = depth;
    const scale = scaleAt(camera, depth);
    const z = camera.z + depth;
    slices.push({
      index: Math.floor(z / SEGMENT_LENGTH + 1e-9),
      z,
      depth,
      offset,
      x: camera.centreX + (offset - camera.x) * scale,
      y: screenY(camera, depth),
      halfWidth: half * scale,
      scale,
      fog: fogAt(depth),
    });
  };

  add(NEAR);
  const first = Math.floor((camera.z + NEAR) / SEGMENT_LENGTH) + 1;
  for (let k = first; ; k += 1) {
    const depth = k * SEGMENT_LENGTH - camera.z;
    if (depth > DRAW_DISTANCE) break;
    if (depth - last < 1e-6) continue;
    add(depth);
  }
  return slices;
}

/** Sideways metres of bend at `depth`, read from projected slices. */
export function offsetAt(slices: readonly RoadSlice[], depth: number): number {
  const n = slices.length;
  if (n === 0) return 0;
  let lo = 0;
  let hi = n - 1;
  const firstSlice = slices[0];
  const lastSlice = slices[hi];
  if (!firstSlice || !lastSlice) return 0;
  if (depth <= firstSlice.depth) return firstSlice.offset;
  if (depth >= lastSlice.depth) return lastSlice.offset;
  while (hi - lo > 1) {
    const midIndex = (lo + hi) >> 1;
    const mid = slices[midIndex];
    if (mid && mid.depth <= depth) lo = midIndex;
    else hi = midIndex;
  }
  const a = slices[lo];
  const b = slices[hi];
  if (!a || !b) return 0;
  const t = (depth - a.depth) / (b.depth - a.depth);
  return a.offset + (b.offset - a.offset) * t;
}

/** Road centre on screen at `depth` metres ahead. */
export function centreAt(camera: Camera, slices: readonly RoadSlice[], depth: number): number {
  return camera.centreX + (offsetAt(slices, depth) - camera.x) * scaleAt(camera, depth);
}

export interface SpriteBox {
  x: number; // left edge on screen
  y: number; // top edge on screen
  width: number;
  height: number;
  scale: number; // pixels per metre
  fog: number;
  depth: number;
}

/**
 * The screen box of an upright thing `widthM` by `heightM` metres standing at road
 * position (z, x), lifted `liftM` metres off the ground. Null when it is behind the
 * near plane or beyond the draw distance.
 */
export function spriteBox(
  camera: Camera,
  slices: readonly RoadSlice[],
  z: number,
  x: number,
  widthM: number,
  heightM: number,
  liftM = 0,
): SpriteBox | null {
  const depth = z - camera.z;
  if (!(depth >= NEAR) || depth > DRAW_DISTANCE) return null;
  if (!(widthM > 0) || !(heightM > 0) || !Number.isFinite(x)) return null;
  const scale = scaleAt(camera, depth);
  const width = widthM * scale;
  const height = heightM * scale;
  const centre = camera.centreX + (offsetAt(slices, depth) + x - camera.x) * scale;
  return {
    x: centre - width / 2,
    y: screenY(camera, depth) - finite(liftM) * scale - height,
    width,
    height,
    scale,
    fog: fogAt(depth),
    depth,
  };
}
