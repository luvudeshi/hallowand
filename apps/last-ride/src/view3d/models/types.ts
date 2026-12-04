// The public types of the models folder. `index.ts` exports them again, and that is
// where the world (issue #41) imports them from.
//
// Axes: metres, +Y up, +Z forward (the way a kart drives), so the driver's right hand is -X.
// A model's origin is on the ground, under its centre.
// Scenery, the arch and the mansion show their front to +Z. A fence runs along X.
// Obstacles show their face to -Z, towards the kart that is driving at them.

import type { BufferGeometry, Group, Material } from 'three';

export interface KartPose {
  time: number; // seconds on the wall clock, for idle motion
  speed: number; // metres per second along the road
  steer: number; // -1 (left) to 1 (right)
  drift: number; // -1 to 1, 0 when not drifting
  boost: number; // 0 to 1, how strong the soul boost glow is
  brake: boolean;
  hit: number; // 1 just after a hit, falling to 0
  reduced: boolean; // prefers-reduced-motion: no bob, no flicker
}

export interface KartModel {
  root: Group; // the world adds it to the scene and sets its position and quaternion
  /** Spins and steers the wheels, leans the body, bobs the rider, drives the boost flame and brake glow. */
  tick(pose: KartPose, dt: number): void;
  dispose(): void;
}

export type SceneryKind =
  | 'tombstone'
  | 'cross'
  | 'dead-tree'
  | 'pumpkin'
  | 'lamp-post'
  | 'fence'
  | 'mausoleum'
  | 'scarecrow'
  | 'candles'
  | 'coffins';

export interface SceneryPart {
  geometry: BufferGeometry;
  material: Material;
  castShadow: boolean;
}

export interface SceneryModel {
  parts: SceneryPart[]; // 1 to 3 parts; each one can go straight into an InstancedMesh
  radius: number; // footprint radius, metres
  height: number; // metres
  light: { color: number; height: number; strength: number } | null; // where its glow sits, or null
}
