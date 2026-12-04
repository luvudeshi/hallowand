// Roadside scenery: ten kinds, four variants each. `buildScenery` turns a builder's sculpts
// into 1 to 3 parts the world can instance, and measures the footprint and height from the
// geometry itself, so `radius` and `height` always contain every vertex.

import type { BufferGeometry } from 'three';
import { glowMaterial, matte } from '../kit';
import type { SceneryKind, SceneryModel, SceneryPart } from '../types';
import { mausoleum } from './buildings';
import { candles } from './candles';
import { coffins } from './coffins';
import { scarecrow } from './figures';
import { fence, lampPost } from './ironwork';
import { pumpkin } from './pumpkins';
import type { Built } from './shared';
import { cross, tombstone } from './stones';
import { deadTree } from './trees';

export const SCENERY_KINDS: readonly SceneryKind[] = [
  'tombstone',
  'cross',
  'dead-tree',
  'pumpkin',
  'lamp-post',
  'fence',
  'mausoleum',
  'scarecrow',
  'candles',
  'coffins',
];

/** How many variants each scenery kind has. */
export const SCENERY_VARIANTS = 4;

const BUILDERS: Readonly<Record<SceneryKind, (variant: number) => Built>> = {
  tombstone,
  cross,
  'dead-tree': deadTree,
  pumpkin,
  'lamp-post': lampPost,
  fence,
  mausoleum,
  scarecrow,
  candles,
  coffins,
};

/** Any number to a variant 0 to 3: floored and wrapped. NaN and infinities give 0. */
function wrapVariant(variant: number): number {
  if (!Number.isFinite(variant)) return 0;
  const whole = Math.floor(variant) % SCENERY_VARIANTS;
  return (whole + SCENERY_VARIANTS) % SCENERY_VARIANTS;
}

interface Extent {
  radius: number;
  top: number;
  low: number;
  high: number;
}

/** Push anything under the ground up to it, then measure the geometry. */
function settle(geometry: BufferGeometry): Extent {
  const position = geometry.getAttribute('position');
  let radius = 0;
  let top = 0;
  let low = Infinity;
  let high = -Infinity;
  for (let i = 0; i < position.count; i += 1) {
    let y = position.getY(i);
    if (y < 0) {
      y = 0;
      position.setY(i, 0);
    }
    const out = Math.hypot(position.getX(i), position.getZ(i));
    if (out > radius) radius = out;
    if (y > top) top = y;
    if (y < low) low = y;
    if (y > high) high = y;
  }
  position.needsUpdate = true;
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return { radius, top, low, high };
}

function roundUp(value: number): number {
  return Math.ceil(value * 100 + 1) / 100;
}

/** `variant` 0 to 3 gives a different shape of the same kind. Same input, same output. */
export function buildScenery(kind: SceneryKind, variant: number): SceneryModel {
  const known = Object.prototype.hasOwnProperty.call(BUILDERS, kind) ? kind : 'tombstone';
  const built = BUILDERS[known](wrapVariant(variant));
  const parts: SceneryPart[] = [];
  let radius = 0;
  let height = 0;

  const solid = built.solid.build();
  const solidExtent = settle(solid);
  radius = solidExtent.radius;
  height = solidExtent.top;
  parts.push({ geometry: solid, material: matte(), castShadow: true });

  let glowLow = Infinity;
  let glowHigh = -Infinity;
  for (const glow of built.glows.slice(0, 2)) {
    if (glow.sculpt.count === 0) continue;
    const geometry = glow.sculpt.build();
    const extent = settle(geometry);
    radius = Math.max(radius, extent.radius);
    height = Math.max(height, extent.top);
    glowLow = Math.min(glowLow, extent.low);
    glowHigh = Math.max(glowHigh, extent.high);
    parts.push({ geometry, material: glowMaterial(glow.color), castShadow: false });
  }

  const lit = built.light !== null && glowHigh >= glowLow;
  return {
    parts,
    radius: roundUp(radius),
    height: roundUp(height),
    light:
      lit && built.light
        ? { color: built.light.color, height: Math.round(((glowLow + glowHigh) / 2) * 100) / 100, strength: Math.round(built.light.strength * 100) / 100 }
        : null,
  };
}
