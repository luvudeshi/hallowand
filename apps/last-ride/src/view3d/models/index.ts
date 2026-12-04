// Every 3D model in Last Ride, built in code. This file is the contract between the
// world (issue #41) and the models (issue #42): the world imports from here and nowhere else
// in this folder. See .kiro/specs/last-ride-3d-models/design.md.
//
// Axes: metres, +Y up, +Z forward (the way a kart drives), so the driver's right hand is -X.
// A model's origin is on the ground, under its centre.
// Scenery, the arch and the mansion show their front to +Z. A fence runs along X.
// Obstacles show their face to -Z, towards the kart that is driving at them.

import type { Group } from 'three';
import { buildArch as archOf } from './arch';
import { buildKart as kartOf } from './karts';
import { buildMansion as mansionOf } from './mansion';
import { buildObstacle as obstacleOf } from './obstacles';
import { buildScenery as sceneryOf } from './scenery';
import type { KartModel, SceneryKind, SceneryModel } from './types';

export type { KartModel, KartPose, SceneryKind, SceneryModel, SceneryPart } from './types';
export { RACER_IDS } from './karts';
export { SCENERY_KINDS, SCENERY_VARIANTS } from './scenery';

/**
 * `racerId` is the player (`'player'` or `'ghost'`) or a rival from ROSTER in apps/last-ride/src/race,
 * given by kind (`'witch'`), by number (`'0'` to `'6'`) or by name. An unknown id gives a plain kart. Never throws.
 */
export function buildKart(racerId: string): KartModel {
  return kartOf(racerId);
}

/** `variant` 0 to 3 gives a different shape of the same kind. Same input, same output. */
export function buildScenery(kind: SceneryKind, variant: number): SceneryModel {
  return sceneryOf(kind, variant);
}

/** The bone arch over the road. Origin at the road centre on the ground; the road runs along Z. */
export function buildArch(roadWidth: number): Group {
  return archOf(roadWidth);
}

/** The mansion: about 30 m wide, front to +Z, lit windows glow. */
export function buildMansion(): Group {
  return mansionOf();
}

/** `kind` is a key of OBSTACLE_SPECS in apps/last-ride/src/logic. An unknown kind gives a tombstone. */
export function buildObstacle(kind: string): Group {
  return obstacleOf(kind);
}
