// Property tests for the bone arch and the obstacles.
// Spec: .kiro/specs/last-ride-3d-models/design.md, Properties 7 and 8.

import { describe, expect, it, vi } from 'vitest';
import fc from 'fast-check';
import { Mesh } from 'three';
import type { BufferGeometry, Object3D } from 'three';
import { buildArch } from '../../apps/last-ride/src/view3d/models/arch';
import { buildObstacle } from '../../apps/last-ride/src/view3d/models/obstacles';
import { triangles } from '../../apps/last-ride/src/view3d/models/kit';

const RUNS = { numRuns: 200 };
// Each run builds a whole model, so these get more time than the default 5 seconds.
const SLOW = 60_000;

function meshesOf(root: Object3D): Mesh[] {
  const meshes: Mesh[] = [];
  root.traverse((child) => {
    if (child instanceof Mesh) meshes.push(child);
  });
  return meshes;
}

// Building models for every case is slow on a busy CI runner; the number of cases stays the same.
vi.setConfig({ testTimeout: 30_000 });

describe('the bone arch (Property 7)', () => {
  // Property 7: the arch fits any road. Validates requirements 4.1, 4.3 and 4.6.
  it('for any road width from 4 m to 30 m, nothing hangs below 3 m over the road', () => {
    fc.assert(
      fc.property(fc.double({ min: 4, max: 30, noNaN: true }), (width) => {
        const arch = buildArch(width);
        expect(triangles(arch)).toBeLessThanOrEqual(4000);
        let lowest = Infinity;
        let finite = true;
        for (const mesh of meshesOf(arch)) {
          const position = (mesh.geometry as BufferGeometry).getAttribute('position');
          for (let i = 0; i < position.count; i += 1) {
            const x = position.getX(i);
            const y = position.getY(i);
            const z = position.getZ(i);
            if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) finite = false;
            if (Math.abs(x) < width / 2 && y < lowest) lowest = y;
          }
        }
        expect(finite).toBe(true);
        expect(lowest).toBeGreaterThanOrEqual(3);
      }),
      RUNS,
    );
  }, SLOW);

  // Property 7, the error half: a bad width never throws. Validates requirement 4.6.
  it('for any number at all, the arch builds, stays finite and stays under its limit', () => {
    const anyNumber = fc.oneof(
      fc.double(),
      fc.constantFrom(Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, 0, -0, -12, 1e-9, 1e12),
    );
    fc.assert(
      fc.property(anyNumber, (width) => {
        const arch = buildArch(width);
        expect(triangles(arch)).toBeLessThanOrEqual(4000);
        let finite = true;
        for (const mesh of meshesOf(arch)) {
          const array = (mesh.geometry as BufferGeometry).getAttribute('position').array;
          for (let i = 0; i < array.length; i += 1) if (!Number.isFinite(array[i])) finite = false;
        }
        expect(finite).toBe(true);
      }),
      RUNS,
    );
  }, SLOW);
});

describe('the obstacles (Property 8)', () => {
  // Property 8: unknown names fall back. Validates requirement 5.4.
  it('for any string, buildObstacle gives a model with a mesh and does not throw', () => {
    const anyKind = fc.oneof(
      fc.string(),
      fc.constantFrom('pumpkin', 'headstone', 'ghost', 'lantern', 'constructor', '__proto__', 'hasOwnProperty', ''),
    );
    fc.assert(
      fc.property(anyKind, (kind) => {
        const model = buildObstacle(kind);
        const meshes = meshesOf(model);
        expect(meshes.length).toBeGreaterThanOrEqual(1);
        expect(triangles(model)).toBeGreaterThan(0);
        expect(triangles(model)).toBeLessThanOrEqual(1500);
      }),
      RUNS,
    );
  }, SLOW);
});
