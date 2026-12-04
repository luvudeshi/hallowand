// Property tests for the kart rig. The properties are numbered as in
// .kiro/specs/last-ride-3d-models/design.md.

import fc from 'fast-check';
import { Mesh } from 'three';
import type { MeshStandardMaterial, Object3D } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { RACER_IDS, buildKart, buildObstacle } from '../../apps/last-ride/src/view3d/models';
import type { KartModel, KartPose } from '../../apps/last-ride/src/view3d/models';

const RUNS = { numRuns: 200 };

// One kart of each kind is built once and reused: `tick` must cope with any history.
const karts = new Map<string, KartModel>();
function kartOf(id: string): KartModel {
  let kart = karts.get(id);
  if (!kart) {
    kart = buildKart(id);
    karts.set(id, kart);
  }
  return kart;
}

const racer = fc.constantFrom(...RACER_IDS, 'nope');

const finitePose: fc.Arbitrary<KartPose> = fc.record({
  time: fc.double({ min: -1e6, max: 1e9, noNaN: true }),
  speed: fc.double({ min: -1e4, max: 1e4, noNaN: true }),
  steer: fc.double({ min: -5, max: 5, noNaN: true }),
  drift: fc.double({ min: -5, max: 5, noNaN: true }),
  boost: fc.double({ min: -2, max: 3, noNaN: true }),
  brake: fc.boolean(),
  hit: fc.double({ min: -2, max: 3, noNaN: true }),
  reduced: fc.boolean(),
});

const wild = fc.oneof(
  fc.double(),
  fc.constantFrom(Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, Number.MAX_VALUE, -Number.MAX_VALUE),
);
const wildPose: fc.Arbitrary<KartPose> = fc.record({
  time: wild,
  speed: wild,
  steer: wild,
  drift: wild,
  boost: wild,
  brake: fc.boolean(),
  hit: wild,
  reduced: fc.boolean(),
});

function transformsFinite(root: Object3D): boolean {
  let ok = true;
  root.traverse((node) => {
    const numbers = [
      node.position.x,
      node.position.y,
      node.position.z,
      node.rotation.x,
      node.rotation.y,
      node.rotation.z,
      node.scale.x,
      node.scale.y,
      node.scale.z,
    ];
    if (!numbers.every((n) => Number.isFinite(n))) ok = false;
    if (node instanceof Mesh) {
      const material = node.material as MeshStandardMaterial;
      if (!Number.isFinite(material.emissiveIntensity)) ok = false;
    }
  });
  return ok;
}

function glowStrengths(root: Object3D): number[] {
  const out: number[] = [];
  root.traverse((node) => {
    if (node instanceof Mesh && node.userData.glow === true && node.name !== 'brake' && node.parent?.parent?.name !== 'flames') {
      out.push((node.material as MeshStandardMaterial).emissiveIntensity);
    }
  });
  return out;
}

function riderState(kart: KartModel): number[] {
  const rider = kart.root.getObjectByName('rider') as Object3D;
  return [rider.position.x, rider.position.y, rider.position.z, rider.rotation.x, rider.rotation.y, rider.rotation.z];
}

// Building models for every case is slow on a busy CI runner; the number of cases stays the same.
vi.setConfig({ testTimeout: 30_000 });

describe('kart rig properties', () => {
  // Property 1: finite transforms. Validates Requirements 2.1 to 2.8 and 2.10.
  it('Property 1: any finite pose leaves every transform finite', () => {
    fc.assert(
      fc.property(racer, finitePose, fc.double({ min: 0, max: 1, noNaN: true }), (id, pose, dt) => {
        const kart = kartOf(id);
        kart.tick(pose, dt);
        expect(transformsFinite(kart.root)).toBe(true);
      }),
      RUNS,
    );
  });

  // Property 2: bad numbers are safe. Validates Requirement 2.10.
  it('Property 2: NaN and infinite pose numbers still leave every transform finite', () => {
    fc.assert(
      fc.property(racer, wildPose, wild, (id, pose, dt) => {
        const kart = kartOf(id);
        kart.tick(pose, dt);
        expect(transformsFinite(kart.root)).toBe(true);
      }),
      RUNS,
    );
  });

  // Property 3: reduced motion is still. Validates Requirement 2.5.
  it('Property 3: with reduced motion the rider and the glows do not change with time', () => {
    fc.assert(
      fc.property(
        racer,
        finitePose,
        fc.double({ min: 0, max: 1e5, noNaN: true }),
        fc.double({ min: 0, max: 1e5, noNaN: true }),
        (id, pose, t1, t2) => {
          const kart = kartOf(id);
          kart.tick({ ...pose, reduced: true, time: t1 }, 0);
          const riderBefore = riderState(kart);
          const glowBefore = glowStrengths(kart.root);
          const flames = kart.root.getObjectByName('flames') as Object3D;
          const flameBefore = flames.children.map((jet) => jet.scale.z);
          kart.tick({ ...pose, reduced: true, time: t2 }, 0);
          expect(riderState(kart)).toEqual(riderBefore);
          expect(glowStrengths(kart.root)).toEqual(glowBefore);
          expect(flames.children.map((jet) => jet.scale.z)).toEqual(flameBefore);
        },
      ),
      RUNS,
    );
  });

  // Property 4: faster turns further. Validates Requirement 2.1.
  it('Property 4: a faster kart turns its wheels further in the same time', () => {
    fc.assert(
      fc.property(
        fc.constantFrom('player', 'pumpkin', 'mummy'),
        fc.double({ min: 0, max: 80, noNaN: true }),
        fc.double({ min: 0.5, max: 60, noNaN: true }),
        fc.double({ min: 0.004, max: 0.1, noNaN: true }),
        (id, slow, extra, dt) => {
          const a = buildKart(id);
          const b = buildKart(id);
          const rest = { time: 1, steer: 0, drift: 0, boost: 0, brake: false, hit: 0, reduced: false };
          a.tick({ ...rest, speed: slow }, dt);
          b.tick({ ...rest, speed: slow + extra }, dt);
          for (let i = 0; i < 4; i += 1) {
            const slower = (a.root.getObjectByName(`wheel-${i}`) as Object3D).rotation.x;
            const faster = (b.root.getObjectByName(`wheel-${i}`) as Object3D).rotation.x;
            expect(faster).toBeGreaterThan(slower);
            expect(slower).toBeGreaterThanOrEqual(0);
          }
          a.dispose();
          b.dispose();
        },
      ),
      RUNS,
    );
  });

  // Property 8: unknown names fall back. Validates Requirements 1.5 and 5.4.
  it('Property 8: any string gives a kart and an obstacle, and nothing throws', () => {
    fc.assert(
      fc.property(fc.string(), (text) => {
        const kart = buildKart(text);
        expect(kart.root.children.length).toBeGreaterThan(0);
        kart.tick({ time: 0, speed: 10, steer: 0.2, drift: 0, boost: 0.5, brake: false, hit: 0, reduced: false }, 0.016);
        expect(transformsFinite(kart.root)).toBe(true);
        kart.dispose();
        expect(buildObstacle(text).children.length).toBeGreaterThan(0);
      }),
      RUNS,
    );
  });
});
