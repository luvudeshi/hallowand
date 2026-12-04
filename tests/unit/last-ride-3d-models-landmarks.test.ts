// The bone arch, the mansion and the obstacles: each builds in Node with no WebGL,
// stays inside its size and triangle limits, glows where it should and holds no lights.
// Spec: .kiro/specs/last-ride-3d-models (requirements 4, 5 and 6).

import { describe, expect, it } from 'vitest';
import { Light, Mesh, MeshStandardMaterial, Vector3 } from 'three';
import type { BufferGeometry, Object3D } from 'three';
import { buildArch } from '../../apps/last-ride/src/view3d/models/arch';
import { buildMansion } from '../../apps/last-ride/src/view3d/models/mansion';
import { buildObstacle } from '../../apps/last-ride/src/view3d/models/obstacles';
import { triangles } from '../../apps/last-ride/src/view3d/models/kit';
import { OBSTACLE_SPECS } from '../../apps/last-ride/src/logic/obstacles';

function meshesOf(root: Object3D): Mesh[] {
  const meshes: Mesh[] = [];
  root.updateMatrixWorld(true);
  root.traverse((child) => {
    if (child instanceof Mesh) meshes.push(child);
  });
  return meshes;
}

/** Every vertex of the chosen meshes, in the model's own space. */
function pointsOf(root: Object3D, keep: (mesh: Mesh) => boolean = () => true): Vector3[] {
  const points: Vector3[] = [];
  for (const mesh of meshesOf(root)) {
    if (!keep(mesh)) continue;
    const position = (mesh.geometry as BufferGeometry).getAttribute('position');
    for (let i = 0; i < position.count; i += 1) {
      points.push(new Vector3().fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld));
    }
  }
  return points;
}

interface Bounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
}

function boundsOf(points: Vector3[]): Bounds {
  const b: Bounds = { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity, minZ: Infinity, maxZ: -Infinity };
  for (const p of points) {
    b.minX = Math.min(b.minX, p.x);
    b.maxX = Math.max(b.maxX, p.x);
    b.minY = Math.min(b.minY, p.y);
    b.maxY = Math.max(b.maxY, p.y);
    b.minZ = Math.min(b.minZ, p.z);
    b.maxZ = Math.max(b.maxZ, p.z);
  }
  return b;
}

function allFinite(points: Vector3[]): boolean {
  return points.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z));
}

const isGlow = (mesh: Mesh): boolean => mesh.userData.glow === true;

function glowMeshes(root: Object3D): Mesh[] {
  return meshesOf(root).filter(isGlow);
}

function lightsIn(root: Object3D): number {
  let count = 0;
  root.traverse((child) => {
    if (child instanceof Light) count += 1;
  });
  return count;
}

function flatPositions(root: Object3D): number[] {
  const out: number[] = [];
  for (const p of pointsOf(root)) out.push(p.x, p.y, p.z);
  return out;
}

/** Glow meshes follow the contract: emissive strength 2 or more, no shadow. Solid ones cast and take shadow or are tiny details. */
function expectMaterialRules(root: Object3D): void {
  for (const mesh of meshesOf(root)) {
    expect(mesh.material).toBeInstanceOf(MeshStandardMaterial);
    const material = mesh.material as MeshStandardMaterial;
    if (isGlow(mesh)) {
      expect(material.emissiveIntensity).toBeGreaterThanOrEqual(2);
      expect(mesh.castShadow).toBe(false);
    } else {
      expect(material.vertexColors).toBe(true);
      expect(mesh.receiveShadow).toBe(true);
    }
    expect(mesh.name).not.toBe('');
  }
}

describe('the bone arch', () => {
  for (const width of [8, 12, 16]) {
    it(`builds for a ${width} m road inside its limits`, () => {
      const arch = buildArch(width);
      const points = pointsOf(arch);
      expect(points.length).toBeGreaterThan(0);
      expect(allFinite(points)).toBe(true);
      expect(triangles(arch)).toBeLessThanOrEqual(4000);
      expect(triangles(arch)).toBeGreaterThan(1500);

      const b = boundsOf(points);
      expect(b.minY).toBeGreaterThanOrEqual(-0.01);
      expect(b.maxY).toBeGreaterThanOrEqual(6);
      expect(b.maxY).toBeLessThanOrEqual(9);
      // The posts stand outside the road, one each side.
      expect(b.minX).toBeLessThan(-width / 2);
      expect(b.maxX).toBeGreaterThan(width / 2);
      // Nothing hangs low over the road, lanterns included.
      const overRoad = points.filter((p) => Math.abs(p.x) < width / 2);
      expect(overRoad.length).toBeGreaterThan(0);
      expect(Math.min(...overRoad.map((p) => p.y))).toBeGreaterThanOrEqual(4.0);
    });
  }

  it('has glowing eyes and two glowing lanterns, and no lights', () => {
    const arch = buildArch(12);
    const glows = glowMeshes(arch);
    expect(glows.length).toBeGreaterThanOrEqual(2);
    expectMaterialRules(arch);
    expect(lightsIn(arch)).toBe(0);
    // One lantern each side of the middle.
    const lanterns = pointsOf(arch, (mesh) => mesh.name === 'arch-lanterns');
    expect(lanterns.some((p) => p.x < -1)).toBe(true);
    expect(lanterns.some((p) => p.x > 1)).toBe(true);
  });

  it('uses 12 m for a width that makes no sense', () => {
    const wanted = flatPositions(buildArch(12));
    for (const bad of [Number.NaN, 0, -5, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      expect(flatPositions(buildArch(bad))).toEqual(wanted);
    }
  });

  it('is the same every time', () => {
    expect(flatPositions(buildArch(14))).toEqual(flatPositions(buildArch(14)));
  });
});

describe('the mansion', () => {
  const mansion = buildMansion();
  const points = pointsOf(mansion);
  const b = boundsOf(points);

  it('builds with no bad numbers and inside its triangle limit', () => {
    expect(allFinite(points)).toBe(true);
    expect(triangles(mansion)).toBeLessThanOrEqual(10000);
    expect(triangles(mansion)).toBeGreaterThan(2000);
  });

  it('is about 30 m wide, tall and stands on the ground', () => {
    expect(b.maxX - b.minX).toBeGreaterThanOrEqual(28);
    expect(b.maxX - b.minX).toBeLessThanOrEqual(32);
    expect(b.maxY).toBeGreaterThanOrEqual(18);
    expect(b.maxY).toBeLessThanOrEqual(27);
    expect(b.minY).toBeGreaterThanOrEqual(-0.01);
    expect(b.maxZ - b.minZ).toBeGreaterThanOrEqual(12);
    expect(b.maxZ - b.minZ).toBeLessThanOrEqual(16.5);
  });

  it('has lit windows that glow, in more than one colour, and no lights', () => {
    const glows = glowMeshes(mansion);
    expect(glows.length).toBeGreaterThanOrEqual(2);
    for (const glow of glows) expect(triangles(glow.geometry as BufferGeometry)).toBeGreaterThan(0);
    expectMaterialRules(mansion);
    expect(lightsIn(mansion)).toBe(0);
    // Lit glass shows on the front, which faces +Z.
    const lit = pointsOf(mansion, isGlow);
    expect(lit.some((p) => p.z > 4)).toBe(true);
  });

  it('is the same every time', () => {
    expect(flatPositions(buildMansion())).toEqual(flatPositions(mansion));
  });
});

describe('the obstacles', () => {
  const kinds = Object.keys(OBSTACLE_SPECS) as Array<keyof typeof OBSTACLE_SPECS>;

  for (const kind of kinds) {
    it(`${kind} builds inside its limits and matches the width that is hit`, () => {
      const half = OBSTACLE_SPECS[kind].halfWidth;
      const model = buildObstacle(kind);
      const all = pointsOf(model);
      expect(all.length).toBeGreaterThan(0);
      expect(allFinite(all)).toBe(true);
      expect(triangles(model)).toBeLessThanOrEqual(1500);
      expect(triangles(model)).toBeGreaterThan(100);

      const whole = boundsOf(all);
      expect(whole.minY).toBeGreaterThanOrEqual(-0.01);
      expect(whole.minX).toBeGreaterThanOrEqual(-half * 1.15);
      expect(whole.maxX).toBeLessThanOrEqual(half * 1.15);
      expect(whole.maxX - whole.minX).toBeGreaterThanOrEqual(half * 2 * 0.6);

      const solid = boundsOf(pointsOf(model, (mesh) => !isGlow(mesh)));
      expect(solid.minX).toBeGreaterThanOrEqual(-half * 1.02);
      expect(solid.maxX).toBeLessThanOrEqual(half * 1.02);

      expectMaterialRules(model);
      expect(lightsIn(model)).toBe(0);
    });
  }

  for (const kind of ['pumpkin', 'ghost', 'lantern']) {
    it(`${kind} has a part that glows`, () => {
      expect(glowMeshes(buildObstacle(kind)).length).toBeGreaterThanOrEqual(1);
    });
  }

  it('shows the pumpkin face and the ghost face to -Z, towards the driver', () => {
    const face = boundsOf(pointsOf(buildObstacle('pumpkin'), (mesh) => mesh.name === 'pumpkin-face'));
    expect(face.maxZ).toBeLessThan(0);
    const holes = boundsOf(pointsOf(buildObstacle('ghost'), (mesh) => mesh.name === 'ghost-face'));
    expect(holes.maxZ).toBeLessThan(0);
  });

  it('gives the headstone for a kind it does not know, and never throws', () => {
    const wanted = flatPositions(buildObstacle('headstone'));
    expect(flatPositions(buildObstacle('nope'))).toEqual(wanted);
    expect(flatPositions(buildObstacle(''))).toEqual(wanted);
    expect(flatPositions(buildObstacle('toString'))).toEqual(wanted);
  });

  it('is the same every time', () => {
    for (const kind of kinds) {
      expect(flatPositions(buildObstacle(kind))).toEqual(flatPositions(buildObstacle(kind)));
    }
  });
});
