// Roadside scenery (issue #42): every kind and variant builds in Node, stays inside its
// limits and glows where the contract says it glows.
// Spec: .kiro/specs/last-ride-3d-models, Requirements 3.1 to 3.8 and 6.1 to 6.7.

import { describe, expect, it } from 'vitest';
import { MeshStandardMaterial } from 'three';
import { triangles } from '../../apps/last-ride/src/view3d/models/kit';
import { SCENERY_KINDS, SCENERY_VARIANTS, buildScenery } from '../../apps/last-ride/src/view3d/models/scenery';
import type { SceneryKind, SceneryModel } from '../../apps/last-ride/src/view3d/models/types';

const TRIANGLE_LIMIT = 1200;
const GLOWING: readonly SceneryKind[] = ['pumpkin', 'lamp-post', 'candles'];

// Rough size limits in metres, [least height, most height, most radius], so a kind cannot
// quietly come out the size of another one.
const SIZES: Readonly<Record<SceneryKind, readonly [number, number, number]>> = {
  tombstone: [0.9, 1.8, 1.1],
  cross: [1.6, 2.5, 1.2],
  'dead-tree': [5, 7.5, 4.5],
  pumpkin: [0.45, 1.0, 1.0],
  'lamp-post': [3.6, 4.3, 1.3],
  fence: [1.2, 2.5, 2.2],
  mausoleum: [4, 5.2, 3.6],
  scarecrow: [2.1, 2.7, 1.2],
  candles: [0.3, 1.2, 0.6],
  coffins: [0.7, 2.3, 1.7],
};

const cases: { kind: SceneryKind; variant: number }[] = [];
for (const kind of SCENERY_KINDS) {
  for (let variant = 0; variant < SCENERY_VARIANTS; variant += 1) cases.push({ kind, variant });
}

function positionsOf(model: SceneryModel): Float32Array[] {
  return model.parts.map((part) => part.geometry.getAttribute('position').array as Float32Array);
}

function totalTriangles(model: SceneryModel): number {
  return model.parts.reduce((sum, part) => sum + triangles(part.geometry), 0);
}

describe('scenery kinds', () => {
  it('lists the ten kinds of the contract, in order, with four variants each', () => {
    expect(SCENERY_KINDS).toEqual([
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
    ]);
    expect(SCENERY_VARIANTS).toBe(4);
  });
});

describe.each(cases)('scenery $kind variant $variant', ({ kind, variant }) => {
  const model = buildScenery(kind, variant);

  it('has 1 to 3 parts, each a geometry with a standard material', () => {
    expect(model.parts.length).toBeGreaterThanOrEqual(1);
    expect(model.parts.length).toBeLessThanOrEqual(3);
    for (const part of model.parts) {
      expect(part.material).toBeInstanceOf(MeshStandardMaterial);
      expect(part.geometry.getAttribute('position').count % 3).toBe(0);
      expect(part.geometry.getAttribute('normal').count).toBe(part.geometry.getAttribute('position').count);
    }
    const first = model.parts[0];
    expect(first?.castShadow).toBe(true);
    expect((first?.material as MeshStandardMaterial).vertexColors).toBe(true);
    expect(first?.geometry.getAttribute('color').count).toBe(first?.geometry.getAttribute('position').count);
  });

  it('has no NaN in any position or normal', () => {
    for (const part of model.parts) {
      for (const name of ['position', 'normal']) {
        const values = part.geometry.getAttribute(name).array;
        for (let i = 0; i < values.length; i += 1) {
          if (!Number.isFinite(values[i] as number)) throw new Error(`${name}[${i}] is ${String(values[i])}`);
        }
      }
    }
    expect(Number.isFinite(model.radius)).toBe(true);
    expect(Number.isFinite(model.height)).toBe(true);
  });

  it('stays at or under 1,200 triangles and is more than a box', () => {
    const count = totalTriangles(model);
    expect(count).toBeLessThanOrEqual(TRIANGLE_LIMIT);
    expect(count).toBeGreaterThan(30);
  });

  it('sits on the ground inside its radius and height', () => {
    let low = Infinity;
    let high = -Infinity;
    let reach = 0;
    for (const values of positionsOf(model)) {
      for (let i = 0; i < values.length; i += 3) {
        const x = values[i] as number;
        const y = values[i + 1] as number;
        const z = values[i + 2] as number;
        low = Math.min(low, y);
        high = Math.max(high, y);
        reach = Math.max(reach, Math.hypot(x, z));
      }
    }
    expect(low).toBeGreaterThanOrEqual(-0.02);
    expect(low).toBeLessThan(0.1);
    expect(high).toBeLessThanOrEqual(model.height);
    expect(reach).toBeLessThanOrEqual(model.radius);
    // The reported box is tight, not a guess far outside the shape.
    expect(model.height - high).toBeLessThan(0.05);
    expect(model.radius - reach).toBeLessThan(0.05);
  });

  it('is the size its kind should be', () => {
    const [least, most, radius] = SIZES[kind];
    expect(model.height).toBeGreaterThanOrEqual(least);
    expect(model.height).toBeLessThanOrEqual(most);
    expect(model.radius).toBeLessThanOrEqual(radius);
  });

  it('glows where the contract says it glows, and says where its light is', () => {
    const glowParts = model.parts.filter((part) => {
      const material = part.material as MeshStandardMaterial;
      return material.emissiveIntensity >= 2 && material.emissive.getHex() !== 0;
    });
    if (GLOWING.includes(kind)) {
      expect(glowParts.length).toBeGreaterThanOrEqual(1);
      expect(model.light).not.toBeNull();
    }
    for (const part of glowParts) expect(part.castShadow).toBe(false);
    // A glow and a light always come together.
    expect(model.light !== null).toBe(glowParts.length > 0);
    if (model.light) {
      expect(model.light.height).toBeGreaterThan(0);
      expect(model.light.height).toBeLessThanOrEqual(model.height);
      expect(model.light.strength).toBeGreaterThan(0);
    }
  });
});

describe.each(SCENERY_KINDS.map((kind) => ({ kind })))('scenery $kind', ({ kind }) => {
  it('has four variants with different shapes', () => {
    const shapes = [0, 1, 2, 3].map((variant) => positionsOf(buildScenery(kind, variant))[0] as Float32Array);
    for (let a = 0; a < shapes.length; a += 1) {
      for (let b = a + 1; b < shapes.length; b += 1) {
        const one = shapes[a] as Float32Array;
        const two = shapes[b] as Float32Array;
        const same = one.length === two.length && one.every((value, i) => value === two[i]);
        expect(same).toBe(false);
      }
    }
  });

  it('has four variants with different outlines, not only different sizes', () => {
    // Width over height of the solid part: two variants that were the same shape scaled
    // would share it.
    const ratios = [0, 1, 2, 3].map((variant) => {
      const model = buildScenery(kind, variant);
      const box = model.parts[0]?.geometry.boundingBox;
      if (!box) throw new Error('no bounding box');
      return [(box.max.x - box.min.x) / (box.max.y - box.min.y), (box.max.z - box.min.z) / (box.max.y - box.min.y)];
    });
    for (let a = 0; a < ratios.length; a += 1) {
      for (let b = a + 1; b < ratios.length; b += 1) {
        const one = ratios[a] as number[];
        const two = ratios[b] as number[];
        const gap = Math.abs((one[0] as number) - (two[0] as number)) + Math.abs((one[1] as number) - (two[1] as number));
        expect(gap).toBeGreaterThan(0.001);
      }
    }
  });
});

describe('buildScenery', () => {
  it('gives the same geometry for the same input', () => {
    const one = positionsOf(buildScenery('dead-tree', 2));
    const two = positionsOf(buildScenery('dead-tree', 2));
    expect(one.length).toBe(two.length);
    one.forEach((values, i) => expect(Array.from(values)).toEqual(Array.from(two[i] as Float32Array)));
  });

  it('wraps a variant outside 0 to 3 and does not throw on odd numbers', () => {
    const base = positionsOf(buildScenery('tombstone', 1))[0] as Float32Array;
    for (const variant of [5, -3, 1.9, 9.2]) {
      const wrapped = positionsOf(buildScenery('tombstone', variant))[0] as Float32Array;
      expect(Array.from(wrapped)).toEqual(Array.from(base));
    }
    const zero = positionsOf(buildScenery('tombstone', 0))[0] as Float32Array;
    for (const variant of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      const wrapped = positionsOf(buildScenery('tombstone', variant))[0] as Float32Array;
      expect(Array.from(wrapped)).toEqual(Array.from(zero));
    }
  });

  it('gives a tombstone for a kind it does not know', () => {
    const unknown = buildScenery('nope' as SceneryKind, 0);
    const stone = buildScenery('tombstone', 0);
    expect(Array.from(positionsOf(unknown)[0] as Float32Array)).toEqual(Array.from(positionsOf(stone)[0] as Float32Array));
  });

  it('shares one solid material between every kind, so the world can batch them', () => {
    const materials = new Set(SCENERY_KINDS.map((kind) => buildScenery(kind, 0).parts[0]?.material));
    expect(materials.size).toBe(1);
  });
});
