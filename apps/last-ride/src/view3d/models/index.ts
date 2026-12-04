// Every 3D model in Last Ride, built in code. This file is the contract between the
// world (issue #41) and the models (issue #42). See .kiro/specs/last-ride-3d-models/design.md.
//
// Axes: metres, +Y up, +Z forward (the way a kart drives), so the driver's right hand is -X.
// A model's origin is on the ground, under its centre.
//
// STAND-IN SHAPES: the exports below are final, the shapes are simple placeholders
// that the real models replace file by file.

import {
  BoxGeometry,
  ConeGeometry,
  CylinderGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  SphereGeometry,
} from 'three';
import type { BufferGeometry, Material } from 'three';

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

/** The ids `buildKart` knows: the player first, then the rival kinds in ROSTER order. */
export const RACER_IDS: readonly string[] = [
  'player',
  'witch',
  'skeleton',
  'pumpkin',
  'vampire',
  'mummy',
  'scarecrow',
  'reaper',
];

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

const EMBER = 0xff7a1a;
const SPECTRAL = 0x7dffc8;
const STONE = 0x6d6375;
const BONE = 0xefe6d5;

function solid(color: number): MeshStandardMaterial {
  return new MeshStandardMaterial({ color, roughness: 0.8 });
}

function glowing(color: number): MeshStandardMaterial {
  return new MeshStandardMaterial({ color: 0x000000, emissive: color, emissiveIntensity: 2.5 });
}

function place(mesh: Mesh, x: number, y: number, z: number, glow = false): Mesh {
  mesh.position.set(x, y, z);
  mesh.castShadow = !glow;
  mesh.receiveShadow = !glow;
  if (glow) mesh.userData.glow = true;
  return mesh;
}

const STAND_IN_COLOURS: Readonly<Record<string, number>> = {
  player: SPECTRAL,
  witch: 0x8a4fd0,
  skeleton: BONE,
  pumpkin: EMBER,
  vampire: 0xd7263d,
  mummy: 0xa89f92,
  scarecrow: 0xc9a25a,
  reaper: 0x3a2d4d,
};

function finite(value: number): number {
  return Number.isFinite(value) ? value : 0;
}

/** `racerId` is an id from ROSTER in apps/last-ride/src/race. An unknown id gives a plain kart. Never throws. */
export function buildKart(racerId: string): KartModel {
  const id = String(racerId).trim().toLowerCase();
  const colour = STAND_IN_COLOURS[id] ?? STONE;
  const root = new Group();
  const lean = new Group();
  root.add(lean);
  const body = place(new Mesh(new BoxGeometry(1.1, 0.4, 2.1), solid(colour)), 0, 0.45, 0);
  const rider = place(new Mesh(new SphereGeometry(0.4, 16, 12), solid(colour)), 0, 1.25, -0.2);
  const flame = place(new Mesh(new ConeGeometry(0.2, 0.8, 8), glowing(SPECTRAL)), 0, 0.45, -1.4, true);
  flame.rotation.x = -Math.PI / 2;
  const brake = place(new Mesh(new BoxGeometry(0.8, 0.1, 0.05), glowing(0xd7263d)), 0, 0.6, -1.06, true);
  lean.add(body, rider, flame, brake);
  const wheelGeometry = new CylinderGeometry(0.3, 0.3, 0.25, 14);
  wheelGeometry.rotateZ(Math.PI / 2);
  const wheelMaterial = solid(0x17121f);
  const wheels: Mesh[] = [];
  const pivots: Group[] = [];
  for (const [x, z] of [
    [0.65, 0.75],
    [-0.65, 0.75],
    [0.65, -0.75],
    [-0.65, -0.75],
  ] as const) {
    const pivot = new Group();
    pivot.position.set(x, 0.3, z);
    const wheel = place(new Mesh(wheelGeometry, wheelMaterial), 0, 0, 0);
    pivot.add(wheel);
    root.add(pivot);
    wheels.push(wheel);
    pivots.push(pivot);
  }
  const brakeMaterial = brake.material as MeshStandardMaterial;
  return {
    root,
    tick(pose: KartPose, dt: number): void {
      const step = Math.max(0, Math.min(1, finite(dt)));
      const steer = Math.max(-1, Math.min(1, finite(pose.steer)));
      const drift = Math.max(-1, Math.min(1, finite(pose.drift)));
      const boost = Math.max(0, Math.min(1, finite(pose.boost)));
      const hit = Math.max(0, Math.min(1, finite(pose.hit)));
      const spin = (Math.max(-80, Math.min(80, finite(pose.speed))) / 0.3) * step;
      for (const wheel of wheels) wheel.rotation.x += spin;
      (pivots[0] as Group).rotation.y = -steer * 0.45;
      (pivots[1] as Group).rotation.y = -steer * 0.45;
      lean.rotation.z = steer * 0.08 + drift * 0.16;
      lean.scale.set(1 + hit * 0.12, 1 - hit * 0.18, 1 + hit * 0.12);
      rider.position.y = 1.25 + (pose.reduced ? 0 : Math.sin(finite(pose.time) * 6) * 0.02);
      flame.visible = boost > 0.01;
      flame.scale.set(boost, boost, boost);
      brakeMaterial.emissiveIntensity = pose.brake ? 3 : 0.3;
    },
    dispose(): void {
      root.traverse((child) => {
        if (child instanceof Mesh) {
          child.geometry.dispose();
          (child.material as Material).dispose();
        }
      });
    },
  };
}

/** `variant` 0 to 3 gives a different shape of the same kind. Same input, same output. */
export function buildScenery(kind: SceneryKind, variant: number): SceneryModel {
  const v = Number.isFinite(variant) ? ((Math.floor(variant) % 4) + 4) % 4 : 0;
  const glows = kind === 'pumpkin' || kind === 'lamp-post' || kind === 'candles';
  const tall = kind === 'dead-tree' || kind === 'lamp-post' || kind === 'mausoleum';
  const height = (tall ? 4 : 1.2) + v * 0.15;
  const width = kind === 'fence' ? 4 : kind === 'mausoleum' ? 4 : 0.8;
  const geometry = new BoxGeometry(width, height, kind === 'mausoleum' ? 4 : 0.3);
  geometry.translate(0, height / 2, 0);
  const parts: SceneryPart[] = [{ geometry, material: solid(STONE), castShadow: true }];
  if (glows) {
    const lamp = new SphereGeometry(0.2, 10, 8);
    lamp.translate(0, height, 0);
    parts.push({ geometry: lamp, material: glowing(EMBER), castShadow: false });
  }
  return {
    parts,
    radius: Math.max(width, 0.6) * 0.75,
    height: height + (glows ? 0.2 : 0),
    light: glows ? { color: EMBER, height, strength: 1 } : null,
  };
}

/** Bone arch over the road. Origin at the road centre on the ground. */
export function buildArch(roadWidth: number): Group {
  const width = Number.isFinite(roadWidth) && roadWidth > 0 ? roadWidth : 12;
  const group = new Group();
  const half = width / 2 + 0.8;
  const material = solid(BONE);
  group.add(place(new Mesh(new BoxGeometry(0.6, 6, 0.6), material), half, 3, 0));
  group.add(place(new Mesh(new BoxGeometry(0.6, 6, 0.6), material), -half, 3, 0));
  group.add(place(new Mesh(new BoxGeometry(half * 2 + 0.6, 0.6, 0.6), material), 0, 6.3, 0));
  group.add(place(new Mesh(new SphereGeometry(0.3, 10, 8), glowing(EMBER)), half - 0.8, 5.2, 0, true));
  group.add(place(new Mesh(new SphereGeometry(0.3, 10, 8), glowing(EMBER)), -half + 0.8, 5.2, 0, true));
  return group;
}

/** The mansion: about 30 m wide, lit windows glow. */
export function buildMansion(): Group {
  const group = new Group();
  group.add(place(new Mesh(new BoxGeometry(30, 12, 12), solid(0x241b30)), 0, 6, 0));
  const roof = place(new Mesh(new ConeGeometry(12, 8, 4), solid(0x17121f)), 0, 16, 0);
  roof.rotation.y = Math.PI / 4;
  group.add(roof);
  const lit = glowing(EMBER);
  for (let i = -3; i <= 3; i += 1) {
    group.add(place(new Mesh(new BoxGeometry(1.2, 2, 0.1), lit), i * 4, 6, 6.05, true));
  }
  return group;
}

const OBSTACLE_HALF_WIDTH: Readonly<Record<string, number>> = {
  pumpkin: 0.7,
  headstone: 0.8,
  ghost: 0.8,
  lantern: 1.0,
};

/** `kind` is a key of OBSTACLE_SPECS in apps/last-ride/src/logic. An unknown kind gives a tombstone. */
export function buildObstacle(kind: string): Group {
  const known = Object.prototype.hasOwnProperty.call(OBSTACLE_HALF_WIDTH, kind) ? kind : 'headstone';
  const half = OBSTACLE_HALF_WIDTH[known] ?? 0.8;
  const group = new Group();
  if (known === 'pumpkin') {
    group.add(place(new Mesh(new SphereGeometry(half, 16, 12), solid(EMBER)), 0, half * 0.85, 0));
    group.add(place(new Mesh(new SphereGeometry(0.15, 8, 6), glowing(EMBER)), 0, half * 0.9, -half, true));
  } else if (known === 'ghost') {
    group.add(place(new Mesh(new SphereGeometry(half, 16, 12), glowing(SPECTRAL)), 0, 1.2, 0, true));
  } else if (known === 'lantern') {
    group.add(place(new Mesh(new SphereGeometry(0.4, 12, 10), glowing(SPECTRAL)), 0, 1, 0, true));
  } else {
    group.add(place(new Mesh(new BoxGeometry(half * 2, 1.4, 0.4), solid(STONE)), 0, 0.7, 0));
  }
  return group;
}
