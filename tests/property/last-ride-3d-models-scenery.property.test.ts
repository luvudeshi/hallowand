// Property tests for the roadside scenery (issue #42).
// Spec: .kiro/specs/last-ride-3d-models/design.md, Properties 5 and 6.

import { describe, expect, it, vi } from 'vitest';
import * as fc from 'fast-check';
import { SCENERY_KINDS, SCENERY_VARIANTS, buildScenery } from '../../apps/last-ride/src/view3d/models/scenery';
import type { SceneryModel } from '../../apps/last-ride/src/view3d/models/types';

const RUNS = { numRuns: 200 };

const kindArb = fc.constantFrom(...SCENERY_KINDS);

// Any number a caller might pass as a variant: whole, negative, a fraction, huge, NaN or infinite.
const variantArb = fc.oneof(
  fc.integer({ min: -1000, max: 1000 }),
  fc.double({ min: -1e6, max: 1e6, noNaN: true }),
  fc.double(),
  fc.constantFrom(Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, -0, 0.999999, -0.000001, 3.5, 4, -4),
);

function expected(variant: number): number {
  if (!Number.isFinite(variant)) return 0;
  const whole = Math.floor(variant) % SCENERY_VARIANTS;
  return (whole + SCENERY_VARIANTS) % SCENERY_VARIANTS;
}

function samePositions(a: SceneryModel, b: SceneryModel): boolean {
  if (a.parts.length !== b.parts.length) return false;
  return a.parts.every((part, i) => {
    const one = part.geometry.getAttribute('position').array;
    const two = b.parts[i]?.geometry.getAttribute('position').array;
    if (!two || one.length !== two.length) return false;
    for (let k = 0; k < one.length; k += 1) if (one[k] !== two[k]) return false;
    return true;
  });
}

// Building models for every case is slow on a busy CI runner; the number of cases stays the same.
vi.setConfig({ testTimeout: 30_000 });

describe('scenery properties', () => {
  // Property 5: same in, same out. For any scenery kind and any variant number, two builds
  // give equal position arrays, and the variant wraps into 0 to 3.
  // Validates: Requirements 3.7, 3.8
  it('Property 5: the same kind and variant always give the same geometry, and any number wraps into 0 to 3', () => {
    fc.assert(
      fc.property(kindArb, variantArb, (kind, variant) => {
        const first = buildScenery(kind, variant);
        const second = buildScenery(kind, variant);
        const wrapped = buildScenery(kind, expected(variant));
        expect(samePositions(first, second)).toBe(true);
        expect(samePositions(first, wrapped)).toBe(true);
        expect(first.radius).toBe(wrapped.radius);
        expect(first.height).toBe(wrapped.height);
        expect(first.light).toEqual(wrapped.light);
      }),
      RUNS,
    );
  });

  // Property 6: models stay in their box. For any scenery kind and variant, every vertex is
  // within `radius` of the Y axis (in the ground plane) and between 0 and `height`.
  // Validates: Requirement 3.4
  it('Property 6: every vertex is inside the radius and between the ground and the height', () => {
    fc.assert(
      fc.property(kindArb, variantArb, (kind, variant) => {
        const model = buildScenery(kind, variant);
        expect(model.radius).toBeGreaterThan(0);
        expect(model.height).toBeGreaterThan(0);
        for (const part of model.parts) {
          const values = part.geometry.getAttribute('position').array;
          for (let i = 0; i < values.length; i += 3) {
            const x = values[i] as number;
            const y = values[i + 1] as number;
            const z = values[i + 2] as number;
            if (!(Math.hypot(x, z) <= model.radius) || !(y >= 0) || !(y <= model.height)) {
              throw new Error(`${kind} ${String(variant)}: vertex (${x}, ${y}, ${z}) is outside radius ${model.radius}, height ${model.height}`);
            }
          }
        }
      }),
      RUNS,
    );
  });
});
