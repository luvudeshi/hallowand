// Small moving things: sparks, the boost flame, dust, falling leaves,
// will-o'-the-wisps, ground fog, bats and the speed streaks of a boost.
// Every buffer is made once; a frame only writes numbers into them.

import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  DynamicDrawUsage,
  Group,
  InstancedMesh,
  LineBasicMaterial,
  LineSegments,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  NormalBlending,
  PlaneGeometry,
  Points,
  PointsMaterial,
} from 'three';
import type { Texture } from 'three';
import { hash2 } from '../view/rand';
import { TINTS3, TOKENS3 } from './palette3d';
import { MOON_DIRECTION } from './sky';
import { makeVec3 } from './track';
import type { Track } from './track';

/** A fixed pool of points that are born, fly, fade and die. */
export class Burst {
  readonly points: Points;
  private readonly position: Float32Array;
  private readonly colour: Float32Array;
  private readonly velocity: Float32Array;
  private readonly life: Float32Array;
  private readonly span: Float32Array;
  private readonly alpha: Float32Array;
  private next = 0;
  private live = 0;

  constructor(
    private readonly count: number,
    size: number,
    map: Texture,
    additive: boolean,
    private readonly gravity: number,
    private readonly drag: number,
  ) {
    this.position = new Float32Array(count * 3).fill(-9999);
    this.colour = new Float32Array(count * 4);
    this.velocity = new Float32Array(count * 3);
    this.life = new Float32Array(count);
    this.span = new Float32Array(count).fill(1);
    this.alpha = new Float32Array(count);
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(this.position, 3).setUsage(DynamicDrawUsage));
    geometry.setAttribute('color', new BufferAttribute(this.colour, 4).setUsage(DynamicDrawUsage));
    this.points = new Points(
      geometry,
      new PointsMaterial({
        size,
        map,
        vertexColors: true,
        transparent: true,
        depthWrite: false,
        blending: additive ? AdditiveBlending : NormalBlending,
      }),
    );
    this.points.frustumCulled = false;
  }

  spawn(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, colour: Color, alpha: number): void {
    const i = this.next;
    this.next = (i + 1) % this.count;
    this.position[i * 3] = x;
    this.position[i * 3 + 1] = y;
    this.position[i * 3 + 2] = z;
    this.velocity[i * 3] = vx;
    this.velocity[i * 3 + 1] = vy;
    this.velocity[i * 3 + 2] = vz;
    this.colour[i * 4] = colour.r;
    this.colour[i * 4 + 1] = colour.g;
    this.colour[i * 4 + 2] = colour.b;
    this.colour[i * 4 + 3] = alpha;
    this.alpha[i] = alpha;
    this.life[i] = life;
    this.span[i] = life;
    this.live = Math.max(this.live, 1);
  }

  update(dt: number): void {
    if (this.live === 0) return;
    let live = 0;
    const slow = Math.exp(-this.drag * dt);
    for (let i = 0; i < this.count; i += 1) {
      const left = this.life[i] as number;
      if (left <= 0) continue;
      const after = left - dt;
      this.life[i] = after;
      if (after <= 0) {
        this.position[i * 3 + 1] = -9999;
        this.colour[i * 4 + 3] = 0;
        continue;
      }
      live += 1;
      const p = i * 3;
      this.velocity[p] = (this.velocity[p] as number) * slow;
      this.velocity[p + 1] = (this.velocity[p + 1] as number) * slow - this.gravity * dt;
      this.velocity[p + 2] = (this.velocity[p + 2] as number) * slow;
      this.position[p] = (this.position[p] as number) + (this.velocity[p] as number) * dt;
      this.position[p + 1] = (this.position[p + 1] as number) + (this.velocity[p + 1] as number) * dt;
      this.position[p + 2] = (this.position[p + 2] as number) + (this.velocity[p + 2] as number) * dt;
      this.colour[i * 4 + 3] = (this.alpha[i] as number) * (after / (this.span[i] as number));
    }
    this.live = live;
    (this.points.geometry.getAttribute('position') as BufferAttribute).needsUpdate = true;
    (this.points.geometry.getAttribute('color') as BufferAttribute).needsUpdate = true;
  }
}

const LEAVES = 110;
const WISPS = 16;
const FOG_CARDS = 22;
const BATS = 7;
const STREAKS = 40;
const STREAK_OPACITY = 0.22; // was 0.5: ember streaks, soft, not white scratches (#61)
// Highest a streak may sit, as y per metre of depth: 70 percent of tan(29°), half the base field
// of view, so streaks stay out of the top 15 percent of the picture.
const STREAK_TOP = 0.7 * Math.tan((29 * Math.PI) / 180);

export interface Ambient {
  readonly group: Group;
  /** Streaks ride with the camera: add this to the camera, not the scene. */
  readonly streaks: LineSegments;
  update(track: Track, distance: number, cameraX: number, cameraY: number, cameraZ: number, time: number, boost: number, reduced: boolean): void;
}

function wrap(value: number, size: number): number {
  return ((value % size) + size) % size;
}

/** Leaves, wisps, fog, bats and streaks: each one's place is a plain function of the clock, so nothing is simulated. */
export function makeAmbient(dot: Texture, blob: Texture): Ambient {
  const group = new Group();
  const spot = makeVec3();
  const matrix = new Matrix4();

  // --- falling leaves, in a box that wraps round the camera
  const leafPos = new Float32Array(LEAVES * 3);
  const leafGeometry = new BufferGeometry();
  leafGeometry.setAttribute('position', new BufferAttribute(leafPos, 3).setUsage(DynamicDrawUsage));
  const leaves = new Points(
    leafGeometry,
    new PointsMaterial({ size: 0.2, color: TINTS3.leaf, map: dot, transparent: true, opacity: 0.9, depthWrite: false, alphaTest: 0.2 }),
  );
  leaves.frustumCulled = false;
  group.add(leaves);

  // --- will-o'-the-wisps beside the road
  const wispPos = new Float32Array(WISPS * 3);
  const wispGeometry = new BufferGeometry();
  wispGeometry.setAttribute('position', new BufferAttribute(wispPos, 3).setUsage(DynamicDrawUsage));
  const wisps = new Points(
    wispGeometry,
    new PointsMaterial({ size: 1.5, color: TOKENS3.spectral, map: dot, transparent: true, opacity: 0.75, depthWrite: false, blending: AdditiveBlending }),
  );
  wisps.frustumCulled = false;
  group.add(wisps);

  // --- ground fog: wide soft cards lying low over the land
  const cardGeometry = new PlaneGeometry(1, 1);
  cardGeometry.rotateX(-Math.PI / 2);
  const fog = new InstancedMesh(
    cardGeometry,
    new MeshBasicMaterial({ map: blob, color: TINTS3.fog, transparent: true, opacity: 0.55, depthWrite: false, side: DoubleSide }),
    FOG_CARDS,
  );
  fog.frustumCulled = false;
  fog.instanceMatrix.setUsage(DynamicDrawUsage);
  fog.renderOrder = 2;
  group.add(fog);

  // --- bats against the moon
  const wing = new BufferGeometry();
  wing.setAttribute('position', new BufferAttribute(new Float32Array([0, 0, 0, 1.6, 0.25, 0.1, 1.1, -0.2, -0.5, 0, 0, 0, 1.1, -0.2, -0.5, 0.3, 0, -0.45]), 3));
  const batMaterial = new MeshBasicMaterial({ color: TOKENS3.ink, side: DoubleSide, fog: false });
  const bats: Group[] = [];
  const wings: Mesh[] = [];
  for (let i = 0; i < BATS; i += 1) {
    const bat = new Group();
    const left = new Mesh(wing, batMaterial);
    const right = new Mesh(wing, batMaterial);
    right.scale.x = -1;
    bat.add(left, right);
    bat.scale.setScalar(1.6 + hash2(i, 4) * 1.6);
    wings.push(left, right);
    bats.push(bat);
    group.add(bat);
  }

  // --- speed streaks, in the camera's own space
  const streakPos = new Float32Array(STREAKS * 2 * 3);
  const streakGeometry = new BufferGeometry();
  streakGeometry.setAttribute('position', new BufferAttribute(streakPos, 3).setUsage(DynamicDrawUsage));
  const streakMaterial = new LineBasicMaterial({ color: TOKENS3.ember, transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false, fog: false });
  const streaks = new LineSegments(streakGeometry, streakMaterial);
  streaks.frustumCulled = false;
  streaks.visible = false;

  return {
    group,
    streaks,
    update(track, distance, cameraX, cameraY, cameraZ, time, boost, reduced): void {
      const t = reduced ? 0 : time % 10000;

      // Leaves fall and sway inside a 70 x 16 x 70 m box round the camera.
      for (let i = 0; i < LEAVES; i += 1) {
        const fall = 0.7 + hash2(i, 1) * 0.9;
        const x = hash2(i, 2) * 70 + Math.sin(t * 0.7 + i) * 1.4 + t * 0.6;
        const y = hash2(i, 3) * 16 - t * fall;
        const z = hash2(i, 5) * 70 + Math.cos(t * 0.5 + i * 2) * 1.2;
        leafPos[i * 3] = cameraX - 35 + wrap(x - cameraX, 70);
        leafPos[i * 3 + 1] = cameraY - 5 + wrap(y - cameraY, 16);
        leafPos[i * 3 + 2] = cameraZ - 35 + wrap(z - cameraZ, 70);
      }
      (leafGeometry.getAttribute('position') as BufferAttribute).needsUpdate = true;

      // Wisps keep to their own stretch of road and bob there.
      const cell = Math.floor(distance / 30);
      for (let i = 0; i < WISPS; i += 1) {
        const k = cell + i - 3;
        const side = hash2(k, 21) < 0.5 ? -1 : 1;
        const along = k * 30 + hash2(k, 22) * 30 + Math.sin(t * 0.4 + k) * 2;
        const out = side * (7 + hash2(k, 23) * 9 + Math.sin(t * 0.6 + k * 3) * 1.2);
        track.surface(along, out, spot);
        wispPos[i * 3] = spot.x;
        wispPos[i * 3 + 1] = spot.y + 1.2 + hash2(k, 24) * 1.4 + Math.sin(t * 1.3 + k * 5) * 0.35;
        wispPos[i * 3 + 2] = spot.z;
      }
      (wispGeometry.getAttribute('position') as BufferAttribute).needsUpdate = true;

      // Fog cards drift slowly across the verges.
      const fogCell = Math.floor(distance / 26);
      for (let i = 0; i < FOG_CARDS; i += 1) {
        const k = fogCell + i - 3;
        const along = k * 26 + hash2(k, 31) * 20;
        const out = (hash2(k, 32) - 0.5) * 70 + Math.sin(t * 0.07 + k) * 6;
        const size = 34 + hash2(k, 33) * 30;
        const roadY = track.surface(along, 0, spot).y;
        track.surface(along, out, spot);
        const yaw = hash2(k, 34) * 6.283;
        const c = Math.cos(yaw) * size;
        const s = Math.sin(yaw) * size;
        // Never far below the road, so the fog lies in the dips beside it and not under the hill.
        const y = Math.max(spot.y, roadY - 0.6) + 0.5 + hash2(k, 35) * 0.9;
        matrix.set(c, 0, s, spot.x, 0, 1, 0, y, -s, 0, c, spot.z, 0, 0, 0, 1);
        fog.setMatrixAt(i, matrix);
      }
      fog.instanceMatrix.needsUpdate = true;

      // Bats wheel in front of the moon.
      for (let i = 0; i < BATS; i += 1) {
        const bat = bats[i] as Group;
        const a = t * (0.25 + hash2(i, 41) * 0.3) + i * 2.1;
        const r = 14 + hash2(i, 42) * 30;
        const far = 170 + hash2(i, 43) * 60;
        bat.position.set(
          cameraX + MOON_DIRECTION.x * far + Math.cos(a) * r,
          cameraY + MOON_DIRECTION.y * far + 6 + Math.sin(a * 1.7) * r * 0.35,
          cameraZ + MOON_DIRECTION.z * far + Math.sin(a) * r * 0.4,
        );
        bat.rotation.y = -a;
        const flap = reduced ? 0.3 : Math.sin(t * 11 + i * 1.3) * 0.7;
        (wings[i * 2] as Mesh).rotation.z = flap;
        (wings[i * 2 + 1] as Mesh).rotation.z = -flap;
      }

      // Streaks rush past the edges of the picture in a boost.
      const strength = reduced ? 0 : Math.max(0, Math.min(1, boost));
      streaks.visible = strength > 0.02;
      if (streaks.visible) {
        streakMaterial.opacity = strength * STREAK_OPACITY;
        for (let i = 0; i < STREAKS; i += 1) {
          const a = hash2(i, 51) * 6.283;
          const r = 2.2 + hash2(i, 52) * 3.2;
          const z = -34 + wrap(t * (38 + hash2(i, 53) * 30) + hash2(i, 54) * 34, 34);
          const length = 1.1 + hash2(i, 55) * 1.3;
          const p = i * 6;
          streakPos[p] = Math.cos(a) * r;
          // Kept below the top 15 percent of the picture, so no streak crosses the sky.
          streakPos[p + 1] = Math.min(Math.sin(a) * r * 0.62, STREAK_TOP * Math.max(0, -z));
          streakPos[p + 2] = z;
          streakPos[p + 3] = streakPos[p] as number;
          streakPos[p + 4] = streakPos[p + 1] as number;
          streakPos[p + 5] = z - length;
        }
        (streakGeometry.getAttribute('position') as BufferAttribute).needsUpdate = true;
      }
    },
  };
}

/** Colours the effects use, converted once. */
export const FX = {
  bone: new Color(TOKENS3.bone),
  ember: new Color(TOKENS3.ember),
  spectral: new Color(TOKENS3.spectral),
  blood: new Color(TOKENS3.blood),
  flame: new Color(TINTS3.flame),
  dust: new Color(TINTS3.dust),
} as const;
