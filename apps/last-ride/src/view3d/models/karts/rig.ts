// The rig every kart shares. A kart file hands over its shapes as a `KartSpec`; the rig
// puts them in a small tree of groups and gives back the one `tick` that moves them.
//
//   root
//   ├─ lean          rolls into bends and drifts, squashes on a hit
//   │  ├─ body, body glows, brake lights, flames
//   │  └─ rider      bobs and tips into the bend
//   └─ wheel pivots  (front ones steer) → wheel (spins)
//
// `tick` only writes numbers into objects made here. It allocates nothing.

import { Color, Group, Mesh } from 'three';
import type { BufferGeometry, Material, MeshStandardMaterial } from 'three';
import { Sculpt, isShared, matte, ownGlow } from '../kit';
import type { V3 } from '../kit';
import { TOKENS, mix } from '../palette';
import type { KartModel, KartPose } from '../types';

export interface GlowPiece {
  sculpt: Sculpt;
  color: number;
  strength?: number;
}

export interface WheelSpec {
  sculpt: Sculpt; // one wheel, centred on its axle, axle along X
  r: number; // radius, metres
  x: number; // half the track width
  z: number; // along the kart
}

export interface KartSpec {
  body: Sculpt;
  glows: GlowPiece[]; // glowing parts fixed to the body
  rider: Sculpt;
  riderGlows: GlowPiece[]; // glowing parts that move with the rider
  seat: V3; // the point the rider tips about
  front: WheelSpec;
  rear: WheelSpec;
  brakes: Sculpt; // brake light lenses
  exhausts: V3[]; // where the soul flames start; they point back
  flame: number; // flame colour
}

const MAX_SPEED = 150;
const FULL_TURN = Math.PI * 2;

function num(value: number): number {
  return Number.isFinite(value) ? value : 0;
}

function clamp(value: number, low: number, high: number): number {
  return value < low ? low : value > high ? high : value;
}

/** A flame one metre long: base at the origin, tip at -Z. The rig scales it. */
function flameSculpt(scale: number): Sculpt {
  return new Sculpt().lathe(
    [
      [0, 0],
      [0.1 * scale, 0.04],
      [0.16 * scale, 0.2],
      [0.13 * scale, 0.45],
      [0.06 * scale, 0.78],
      [0, 1],
    ],
    0xffffff,
    { r: [-Math.PI / 2, 0, 0] },
    8,
  );
}

export function rigKart(name: string, spec: KartSpec): KartModel {
  const root = new Group();
  root.name = `kart-${name}`;
  const lean = new Group();
  lean.name = 'lean';
  root.add(lean);

  const ownGeometries: BufferGeometry[] = [];
  const ownMaterials: Material[] = [];
  const flicker: MeshStandardMaterial[] = []; // glows that flicker like a flame
  const flickerBase: number[] = [];

  const keep = (mesh: Mesh, label: string): Mesh => {
    mesh.name = label;
    ownGeometries.push(mesh.geometry as BufferGeometry);
    return mesh;
  };

  const glowMesh = (piece: GlowPiece, label: string): Mesh => {
    const material = ownGlow(piece.color, piece.strength ?? 2.6);
    ownMaterials.push(material);
    flicker.push(material);
    flickerBase.push(material.emissiveIntensity);
    return keep(piece.sculpt.mesh(material, true), label);
  };

  lean.add(keep(spec.body.mesh(matte()), 'body'));
  spec.glows.forEach((piece, i) => {
    if (piece.sculpt.count > 0) lean.add(glowMesh(piece, `body-glow-${i}`));
  });

  // The rider tips about the seat, so its mesh is moved back by the same amount.
  const rider = new Group();
  rider.name = 'rider';
  rider.position.set(spec.seat[0], spec.seat[1], spec.seat[2]);
  const seatY = spec.seat[1];
  const riderMesh = keep(spec.rider.mesh(matte()), 'rider-body');
  riderMesh.position.set(-spec.seat[0], -spec.seat[1], -spec.seat[2]);
  rider.add(riderMesh);
  spec.riderGlows.forEach((piece, i) => {
    if (piece.sculpt.count === 0) return;
    const mesh = glowMesh(piece, `rider-glow-${i}`);
    mesh.position.copy(riderMesh.position);
    rider.add(mesh);
  });
  lean.add(rider);

  // Brake lights: dull when off, bright when on. The colour changes, the mesh stays.
  const brakeOff = new Color(mix(TOKENS.blood, TOKENS.ink, 0.82));
  const brakeOn = new Color(TOKENS.blood);
  const brakeMaterial = ownGlow(TOKENS.blood, 2);
  brakeMaterial.emissive.copy(brakeOff);
  brakeMaterial.color.copy(brakeOff);
  ownMaterials.push(brakeMaterial);
  if (spec.brakes.count > 0) lean.add(keep(spec.brakes.mesh(brakeMaterial, true), 'brake'));

  // Soul flames: an outer flame in the kart's flame colour and a pale core.
  const flames = new Group();
  flames.name = 'flames';
  flames.visible = false;
  // The outer flame is a deeper tone of the flame colour, so it keeps its hue when it is bright.
  const outerMaterial = ownGlow(mix(spec.flame, TOKENS.ink, 0.45), 2.2);
  const coreMaterial = ownGlow(mix(spec.flame, TOKENS.bone, 0.7), 3.6);
  ownMaterials.push(outerMaterial, coreMaterial);
  const outerGeometry = flameSculpt(1).build();
  const coreGeometry = flameSculpt(0.5).build();
  ownGeometries.push(outerGeometry, coreGeometry);
  const jets: Group[] = [];
  for (const at of spec.exhausts) {
    const jet = new Group();
    jet.position.set(at[0], at[1], at[2]);
    const outer = new Mesh(outerGeometry, outerMaterial);
    const core = new Mesh(coreGeometry, coreMaterial);
    core.scale.set(1, 1, 0.6);
    outer.userData.glow = true;
    core.userData.glow = true;
    jet.add(outer, core);
    flames.add(jet);
    jets.push(jet);
  }
  lean.add(flames);

  // Wheels: 0 and 1 are the front pair (left, right), 2 and 3 the rear pair.
  const frontGeometry = spec.front.sculpt.build();
  const rearGeometry = spec.rear.sculpt.build();
  ownGeometries.push(frontGeometry, rearGeometry);
  const pivots: Group[] = [];
  const wheels: Mesh[] = [];
  const radii: number[] = [];
  const layout: ReadonlyArray<readonly [WheelSpec, BufferGeometry, number]> = [
    [spec.front, frontGeometry, 1],
    [spec.front, frontGeometry, -1],
    [spec.rear, rearGeometry, 1],
    [spec.rear, rearGeometry, -1],
  ];
  layout.forEach(([wheel, geometry, side], i) => {
    const pivot = new Group();
    pivot.name = `wheel-pivot-${i}`;
    pivot.position.set(wheel.x * side, wheel.r, wheel.z);
    const mesh = new Mesh(geometry, matte());
    mesh.name = `wheel-${i}`;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    pivot.add(mesh);
    root.add(pivot);
    pivots.push(pivot);
    wheels.push(mesh);
    radii.push(Math.max(0.05, wheel.r));
  });

  // State that carries from one tick to the next. Plain numbers only.
  let roll = 0;
  let yaw = 0;
  let pitch = 0;
  let disposed = false;

  return {
    root,
    tick(pose: KartPose, dt: number): void {
      const step = clamp(num(dt), 0, 1);
      const time = num(pose.time) % 3600;
      const speed = clamp(num(pose.speed), -MAX_SPEED, MAX_SPEED);
      const steer = clamp(num(pose.steer), -1, 1);
      const drift = clamp(num(pose.drift), -1, 1);
      const boost = clamp(num(pose.boost), 0, 1);
      const hit = clamp(num(pose.hit), 0, 1);
      const still = pose.reduced === true;
      const brake = pose.brake === true;

      // Wheels roll forward, and the front pair turns with the steering.
      for (let i = 0; i < wheels.length; i += 1) {
        const wheel = wheels[i] as Mesh;
        let angle = wheel.rotation.x + (speed / (radii[i] as number)) * step;
        if (angle > 1e5 || angle < -1e5) angle %= FULL_TURN;
        wheel.rotation.x = angle;
      }
      const turn = -(steer * 0.42 - drift * 0.18);
      (pivots[0] as Group).rotation.y = turn;
      (pivots[1] as Group).rotation.y = turn;

      // The body eases into its lean so a drift does not snap.
      const ease = 1 - Math.exp(-step * 12);
      roll += (steer * 0.07 + drift * 0.17 - roll) * ease;
      yaw += (-drift * 0.2 - yaw) * ease;
      pitch += ((brake ? 0.035 : 0) - boost * 0.05 - pitch) * ease;
      const wobble = still ? 0 : Math.sin(time * 41) * 0.07 * hit;
      lean.rotation.set(pitch, yaw, roll + wobble);
      lean.scale.set(1 + hit * 0.14, 1 - hit * 0.22, 1 + hit * 0.1);

      // The rider: a small bob, and a tip into the bend.
      const rush = Math.min(1, Math.abs(speed) / 30);
      const bob = still ? 0 : Math.sin(time * 7.3) * 0.018 + Math.sin(time * 23) * 0.006 * rush;
      rider.position.y = seatY + bob;
      rider.rotation.set(-boost * 0.1 + (brake ? 0.07 : 0), 0, steer * 0.12 + drift * 0.1);

      // Lantern and eye glows breathe a little, like a flame.
      for (let i = 0; i < flicker.length; i += 1) {
        const base = flickerBase[i] as number;
        const wave = still ? 0 : 0.15 + Math.sin(time * 9 + i * 1.7) * 0.1 + Math.sin(time * 23 + i) * 0.05;
        (flicker[i] as MeshStandardMaterial).emissiveIntensity = base * (1 + wave);
      }

      brakeMaterial.emissive.copy(brake ? brakeOn : brakeOff);
      brakeMaterial.color.copy(brake ? brakeOn : brakeOff);
      brakeMaterial.emissiveIntensity = brake ? 2.6 : 2;

      // Soul flames grow with the boost and flicker.
      flames.visible = boost > 0.01;
      for (let i = 0; i < jets.length; i += 1) {
        const lick = still ? 0 : Math.sin(time * 37 + i * 2.1) * 0.16 + Math.sin(time * 61 + i) * 0.09;
        const length = boost * (1.15 + lick);
        const width = 0.55 + boost * 0.6 + lick * 0.2;
        (jets[i] as Group).scale.set(width, width, Math.max(0.001, length));
      }
      outerMaterial.emissiveIntensity = 2 + boost * 0.6;
      coreMaterial.emissiveIntensity = 3 + boost * 2;
    },
    dispose(): void {
      if (disposed) return;
      disposed = true;
      for (const geometry of ownGeometries) geometry.dispose();
      for (const material of ownMaterials) if (!isShared(material)) material.dispose();
    },
  };
}
