// The eight karts and the plain fallback, built in Node with no WebGL.
// See .kiro/specs/last-ride-3d-models/requirements.md, Requirements 1, 2 and 6.

import { Box3, Light, Mesh, Vector3 } from 'three';
import type { BufferGeometry, Group, MeshStandardMaterial, Object3D } from 'three';
import { describe, expect, it } from 'vitest';
import { ROSTER } from '../../apps/last-ride/src/race/roster';
import {
  RACER_IDS,
  SCENERY_KINDS,
  SCENERY_VARIANTS,
  buildArch,
  buildKart,
  buildMansion,
  buildObstacle,
  buildScenery,
} from '../../apps/last-ride/src/view3d/models';
import type { KartPose } from '../../apps/last-ride/src/view3d/models';
import { triangles } from '../../apps/last-ride/src/view3d/models/kit';

const REST: KartPose = { time: 0, speed: 0, steer: 0, drift: 0, boost: 0, brake: false, hit: 0, reduced: false };

function meshes(root: Object3D): Mesh[] {
  const out: Mesh[] = [];
  root.traverse((child) => {
    if (child instanceof Mesh) out.push(child);
  });
  return out;
}

function allFinite(root: Object3D): boolean {
  return meshes(root).every((mesh) => {
    const array = (mesh.geometry as BufferGeometry).getAttribute('position').array;
    for (let i = 0; i < array.length; i += 1) if (!Number.isFinite(array[i] as number)) return false;
    return true;
  });
}

function boxOf(root: Object3D, filter: (mesh: Mesh) => boolean = () => true): Box3 {
  root.updateMatrixWorld(true);
  const box = new Box3();
  for (const mesh of meshes(root)) {
    if (!filter(mesh)) continue;
    const geometry = mesh.geometry as BufferGeometry;
    geometry.computeBoundingBox();
    if (geometry.boundingBox) box.union(geometry.boundingBox.clone().applyMatrix4(mesh.matrixWorld));
  }
  return box;
}

function named(root: Group, name: string): Object3D {
  const found = root.getObjectByName(name);
  if (!found) throw new Error(`no object called ${name}`);
  return found;
}

describe('the roster of karts', () => {
  it('knows the player and every rival kind in ROSTER', () => {
    expect(RACER_IDS).toEqual(['player', ...ROSTER.map((racer) => racer.kind)]);
    expect(RACER_IDS).toHaveLength(8);
  });

  it.each(RACER_IDS.map((id) => [id]))('%s builds inside the contract', (id) => {
    const kart = buildKart(id);
    kart.tick(REST, 0);
    expect(kart.root.name).toBe(`kart-${id}`);
    expect(allFinite(kart.root)).toBe(true);

    // Size: about 1.5 m wide wheel to wheel and 2.3 m long. Wings, brooms and bandages may reach a little further.
    const size = boxOf(kart.root).getSize(new Vector3());
    expect(size.x).toBeGreaterThan(1.3);
    expect(size.x).toBeLessThanOrEqual(2.1);
    expect(size.z).toBeGreaterThan(2.0);
    expect(size.z).toBeLessThanOrEqual(2.9);
    expect(boxOf(kart.root).min.y).toBeGreaterThanOrEqual(-0.06);
    expect(boxOf(kart.root).max.y).toBeLessThanOrEqual(2.4);

    // Wheel to wheel: 1.3 to 1.7 m across the outer faces.
    const wheels = boxOf(kart.root, (mesh) => mesh.name.startsWith('wheel-')).getSize(new Vector3());
    expect(wheels.x).toBeGreaterThan(1.3);
    expect(wheels.x).toBeLessThanOrEqual(1.7);

    // The top of the rider is 1.6 to 1.9 m. Tall things (a scythe, an aerial) are part of the kart, not the rider.
    const rider = boxOf(kart.root, (mesh) => mesh.name.startsWith('rider-'));
    expect(rider.max.y).toBeGreaterThanOrEqual(1.6);
    expect(rider.max.y).toBeLessThanOrEqual(1.9);

    expect(triangles(kart.root)).toBeLessThanOrEqual(8000);
    expect(triangles(kart.root)).toBeGreaterThan(1500);
    kart.dispose();
  });

  it.each(RACER_IDS.map((id) => [id]))('%s follows the material rules', (id) => {
    const kart = buildKart(id);
    const all = meshes(kart.root);
    const glowing = all.filter((mesh) => mesh.userData.glow === true);
    expect(glowing.length).toBeGreaterThanOrEqual(3); // a lantern or eyes, the brake lights, the flames
    for (const mesh of glowing) {
      const material = mesh.material as MeshStandardMaterial;
      expect(material.type).toBe('MeshStandardMaterial');
      expect(material.emissiveIntensity).toBeGreaterThanOrEqual(2);
      expect(mesh.castShadow).toBe(false);
    }
    for (const mesh of all.filter((mesh) => mesh.userData.glow !== true)) {
      expect((mesh.material as MeshStandardMaterial).type).toBe('MeshStandardMaterial');
      expect((mesh.material as MeshStandardMaterial).vertexColors).toBe(true);
      expect(mesh.castShadow).toBe(true);
      expect(mesh.receiveShadow).toBe(true);
    }
    let lights = 0;
    kart.root.traverse((child) => {
      if (child instanceof Light) lights += 1;
    });
    expect(lights).toBe(0);
    kart.dispose();
  });

  it('gives every kart a different outline from behind', () => {
    const outlines = RACER_IDS.map((id) => {
      const kart = buildKart(id);
      const size = boxOf(kart.root, (mesh) => !mesh.name.startsWith('wheel-')).getSize(new Vector3());
      const body = (named(kart.root, 'body') as Mesh).geometry as BufferGeometry;
      return `${size.x.toFixed(2)} ${size.y.toFixed(2)} ${body.getAttribute('position').count}`;
    });
    expect(new Set(outlines).size).toBe(RACER_IDS.length);
  });

  it('accepts a rival by kind, number, name and the player by three names', () => {
    ROSTER.forEach((racer, index) => {
      expect(buildKart(String(index)).root.name).toBe(`kart-${racer.kind}`);
      expect(buildKart(racer.name).root.name).toBe(`kart-${racer.kind}`);
      expect(buildKart(` ${racer.kind.toUpperCase()} `).root.name).toBe(`kart-${racer.kind}`);
    });
    for (const id of ['player', 'ghost', 'you']) expect(buildKart(id).root.name).toBe('kart-player');
  });

  it('gives a plain kart for an unknown id and does not throw', () => {
    for (const id of ['nope', '', '7', '-1', 'constructor', '__proto__', 'toString']) {
      const kart = buildKart(id);
      expect(kart.root.name).toBe('kart-plain');
      expect(allFinite(kart.root)).toBe(true);
      expect(() => kart.tick(REST, 0.016)).not.toThrow();
    }
    expect(buildObstacle('nope').children.length).toBeGreaterThan(0);
  });

  it('builds the same kart twice', () => {
    for (const id of RACER_IDS) {
      const a = (named(buildKart(id).root, 'body') as Mesh).geometry as BufferGeometry;
      const b = (named(buildKart(id).root, 'body') as Mesh).geometry as BufferGeometry;
      expect(Array.from(a.getAttribute('position').array)).toEqual(Array.from(b.getAttribute('position').array));
    }
  });
});

describe('tick', () => {
  it('spins all four wheels and steers only the front pair', () => {
    const kart = buildKart('player');
    kart.tick({ ...REST, speed: 20, steer: 1 }, 0.1);
    for (let i = 0; i < 4; i += 1) expect(named(kart.root, `wheel-${i}`).rotation.x).toBeGreaterThan(1);
    expect(named(kart.root, 'wheel-pivot-0').rotation.y).toBeLessThan(-0.2); // right is -X, so a right turn is a negative yaw
    expect(named(kart.root, 'wheel-pivot-1').rotation.y).toBeLessThan(-0.2);
    expect(named(kart.root, 'wheel-pivot-2').rotation.y).toBe(0);
    expect(named(kart.root, 'wheel-pivot-3').rotation.y).toBe(0);
  });

  it('leans into a bend and leans more in a drift', () => {
    const turning = buildKart('witch');
    const drifting = buildKart('witch');
    for (let i = 0; i < 120; i += 1) {
      turning.tick({ ...REST, steer: 1 }, 1 / 60);
      drifting.tick({ ...REST, steer: 1, drift: 1 }, 1 / 60);
    }
    const lean = named(turning.root, 'lean').rotation.z;
    expect(lean).toBeGreaterThan(0.03); // the top of the kart moves to -X, the inside of a right bend
    expect(named(drifting.root, 'lean').rotation.z).toBeGreaterThan(lean + 0.05);
  });

  it('bobs the rider, unless motion is reduced', () => {
    const kart = buildKart('skeleton');
    const rider = named(kart.root, 'rider');
    kart.tick({ ...REST, time: 0.1 }, 0.016);
    const first = rider.position.y;
    kart.tick({ ...REST, time: 0.33 }, 0.016);
    expect(rider.position.y).not.toBe(first);
    kart.tick({ ...REST, time: 0.1, reduced: true }, 0.016);
    const still = rider.position.y;
    kart.tick({ ...REST, time: 0.33, reduced: true }, 0.016);
    expect(rider.position.y).toBe(still);
  });

  it('squashes on a hit and comes back', () => {
    const kart = buildKart('pumpkin');
    const lean = named(kart.root, 'lean');
    kart.tick({ ...REST, hit: 1 }, 0.016);
    expect(lean.scale.y).toBeLessThan(0.85);
    expect(lean.scale.x).toBeGreaterThan(1.05);
    kart.tick(REST, 0.016);
    expect(lean.scale.y).toBe(1);
  });

  it('lights the brake glow', () => {
    const kart = buildKart('vampire');
    const material = (named(kart.root, 'brake') as Mesh).material as MeshStandardMaterial;
    kart.tick(REST, 0.016);
    const off = material.emissive.r * material.emissiveIntensity;
    kart.tick({ ...REST, brake: true }, 0.016);
    expect(material.emissive.r * material.emissiveIntensity).toBeGreaterThan(off * 5);
    expect(material.emissiveIntensity).toBeGreaterThanOrEqual(2);
  });

  it('shows soul flames that grow with the boost', () => {
    const kart = buildKart('reaper');
    const flames = named(kart.root, 'flames');
    kart.tick({ ...REST, reduced: true }, 0.016);
    expect(flames.visible).toBe(false);
    kart.tick({ ...REST, boost: 0.3, reduced: true }, 0.016);
    expect(flames.visible).toBe(true);
    const small = (flames.children[0] as Object3D).scale.z;
    kart.tick({ ...REST, boost: 1, reduced: true }, 0.016);
    expect((flames.children[0] as Object3D).scale.z).toBeGreaterThan(small * 2);
  });

  it('can be disposed twice', () => {
    const kart = buildKart('mummy');
    kart.dispose();
    expect(() => kart.dispose()).not.toThrow();
  });
});

describe('the whole set through the one door', () => {
  it('builds every model the world asks for', () => {
    expect(SCENERY_KINDS).toHaveLength(10);
    expect(SCENERY_VARIANTS).toBe(4);
    for (const kind of SCENERY_KINDS) {
      for (let variant = 0; variant < SCENERY_VARIANTS; variant += 1) {
        const model = buildScenery(kind, variant);
        expect(model.parts.length).toBeGreaterThanOrEqual(1);
        expect(model.parts.length).toBeLessThanOrEqual(3);
      }
    }
    expect(triangles(buildArch(12))).toBeLessThanOrEqual(4000);
    expect(triangles(buildMansion())).toBeLessThanOrEqual(10000);
    for (const kind of ['pumpkin', 'headstone', 'ghost', 'lantern']) {
      expect(triangles(buildObstacle(kind))).toBeLessThanOrEqual(1500);
    }
  });
});
