// The night around the road: sky dome, stars, the harvest moon and its halo,
// slow clouds, far hills and a dead forest as silhouettes, the plain that runs
// to the horizon, and the mansion on its hill.

import {
  AdditiveBlending,
  BackSide,
  BufferAttribute,
  BufferGeometry,
  CircleGeometry,
  DoubleSide,
  Color,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Points,
  PointsMaterial,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
} from 'three';
import type { Object3D, Texture } from 'three';
import { hash2, makeRandom } from '../view/rand';
import { TINTS3, TOKENS3, mix3 } from './palette3d';
import { PLAIN_Y, makeFrame, makeVec3 } from './track';
import type { Track, Vec3 } from './track';

/** Where the moon hangs: ahead and a little to the right, low. A unit vector. */
export const MOON_DIRECTION: Vec3 = (() => {
  const x = -0.36;
  const y = 0.2;
  const z = 1;
  const n = Math.hypot(x, y, z);
  return { x: x / n, y: y / n, z: z / n };
})();

const FAR = 1500;
const MOON_DISTANCE = 1300;
const MOON_SIZE = 330; // metres across at that distance: about 14 degrees
const CLOUDS = 9;
const MANSION_LAP_SHARE = 0.8; // the mansion stands this far round each lap
const MANSION_SIDE = -64; // metres right of the centre line (so: on the left)

export interface SkyTextures {
  moon: Texture;
  halo: Texture;
  blob: Texture;
  dot: Texture;
}

export interface Sky {
  readonly group: Group;
  /** Keep the far things centred on the camera, and let the clouds drift. */
  update(cameraX: number, cameraY: number, cameraZ: number, time: number, reduced: boolean): void;
  /** Grade the sky: `sky` multiplies the dome, `moon` multiplies the moon and tints its halo. */
  tint(sky: number, moon: number): void;
  /** Stand the mansion where this lap passes it. */
  placeMansion(track: Track, distance: number, lapLength: number): void;
}

function ring(radius: number, segments: number, bottom: number, top: (i: number) => number, colour: number): Mesh {
  const positions = new Float32Array((segments + 1) * 2 * 3);
  const index: number[] = [];
  for (let i = 0; i <= segments; i += 1) {
    const a = (i / segments) * Math.PI * 2;
    const x = Math.sin(a) * radius;
    const z = Math.cos(a) * radius;
    positions.set([x, bottom, z, x, top(i % segments), z], i * 6);
    if (i < segments) {
      const k = i * 2;
      index.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(positions, 3));
  geometry.setIndex(index);
  const mesh = new Mesh(geometry, new MeshBasicMaterial({ color: colour, fog: false, side: DoubleSide }));
  mesh.frustumCulled = false;
  return mesh;
}

export function makeSky(textures: SkyTextures, mansion: Object3D): Sky {
  const group = new Group();
  const follow = new Group(); // everything that is "infinitely far" rides with the camera
  group.add(follow);

  // --- dome: a gradient from the warm horizon up to the dark top
  const domeGeometry = new SphereGeometry(FAR, 32, 20);
  const domePos = domeGeometry.getAttribute('position');
  const domeColours = new Float32Array(domePos.count * 3);
  const low = new Color(TINTS3.skyLow);
  const mid = new Color(TINTS3.skyMid);
  const top = new Color(TINTS3.skyTop);
  const c = new Color();
  for (let i = 0; i < domePos.count; i += 1) {
    const h = Math.max(0, domePos.getY(i) / FAR);
    if (h < 0.22) c.copy(low).lerp(mid, h / 0.22);
    else c.copy(mid).lerp(top, Math.min(1, (h - 0.22) / 0.5));
    domeColours.set([c.r, c.g, c.b], i * 3);
  }
  domeGeometry.setAttribute('color', new BufferAttribute(domeColours, 3));
  const dome = new Mesh(domeGeometry, new MeshBasicMaterial({ vertexColors: true, side: BackSide, fog: false, depthWrite: false }));
  dome.renderOrder = -10;
  dome.frustumCulled = false;
  follow.add(dome);

  // --- stars
  const random = makeRandom(1031);
  const starCount = 900;
  const starPos = new Float32Array(starCount * 3);
  const starColour = new Float32Array(starCount * 3);
  const bone = new Color(TOKENS3.bone);
  for (let i = 0; i < starCount; i += 1) {
    const a = random() * Math.PI * 2;
    const y = 0.06 + random() * 0.94;
    const r = Math.sqrt(1 - y * y);
    starPos.set([Math.sin(a) * r * (FAR - 40), y * (FAR - 40), Math.cos(a) * r * (FAR - 40)], i * 3);
    const bright = 0.25 + random() * random() * 0.9;
    starColour.set([bone.r * bright, bone.g * bright, bone.b * bright], i * 3);
  }
  const starGeometry = new BufferGeometry();
  starGeometry.setAttribute('position', new BufferAttribute(starPos, 3));
  starGeometry.setAttribute('color', new BufferAttribute(starColour, 3));
  const stars = new Points(
    starGeometry,
    new PointsMaterial({ size: 2.2, sizeAttenuation: false, vertexColors: true, fog: false, depthWrite: false, transparent: true, blending: AdditiveBlending, map: textures.dot }),
  );
  stars.renderOrder = -9;
  stars.frustumCulled = false;
  follow.add(stars);

  // --- moon and halo
  const halo = new Sprite(
    new SpriteMaterial({ map: textures.halo, color: TINTS3.moon, blending: AdditiveBlending, fog: false, depthWrite: false, opacity: 0.5 }),
  );
  halo.scale.set(MOON_SIZE * 3.4, MOON_SIZE * 3.4, 1);
  halo.position.set(MOON_DIRECTION.x * MOON_DISTANCE, MOON_DIRECTION.y * MOON_DISTANCE, MOON_DIRECTION.z * MOON_DISTANCE);
  halo.renderOrder = -8;
  follow.add(halo);
  const moonColour = new Color(0xffffff).multiplyScalar(1.5); // brighter than white, so the bloom takes it
  const moon = new Sprite(new SpriteMaterial({ map: textures.moon, color: moonColour, fog: false, depthWrite: false }));
  moon.scale.set(MOON_SIZE, MOON_SIZE, 1);
  moon.position.copy(halo.position);
  moon.renderOrder = -7;
  follow.add(moon);

  // --- clouds: soft dark bands that drift across the moon
  const clouds: Sprite[] = [];
  const cloudAngle: number[] = [];
  for (let i = 0; i < CLOUDS; i += 1) {
    const material = new SpriteMaterial({
      map: textures.blob,
      color: i % 3 === 0 ? TINTS3.cloud : mix3(TINTS3.cloud, TOKENS3.ink, 0.45),
      fog: false,
      depthWrite: false,
      opacity: 0.5 + hash2(i, 3) * 0.3,
    });
    const cloud = new Sprite(material);
    const wide = 420 + hash2(i, 5) * 520;
    cloud.scale.set(wide, wide * (0.28 + hash2(i, 7) * 0.16), 1);
    cloud.renderOrder = -6;
    clouds.push(cloud);
    // Most of the clouds keep near the moon's side of the sky.
    cloudAngle.push(Math.atan2(MOON_DIRECTION.x, MOON_DIRECTION.z) + (hash2(i, 9) - 0.5) * (i < 5 ? 1.4 : 5.5));
    follow.add(cloud);
  }

  // --- far hills and the dead forest, as silhouettes against the low sky
  const hills = ring(
    1250,
    180,
    -120,
    (i) => 30 + 70 * Math.abs(Math.sin(i * 0.11) * Math.sin(i * 0.037 + 1)) + 26 * hash2(Math.floor(i / 3), 1),
    mix3(TINTS3.hills, TINTS3.skyLow, 0.3),
  );
  hills.renderOrder = -5;
  follow.add(hills);
  const forest = ring(
    760,
    1440,
    -80,
    (i) => {
      const base = 6 + 14 * Math.abs(Math.sin(i * 0.013 + 2));
      // Every few steps a bare trunk stands up out of the wood.
      const spike = i % 4 === 0 ? 10 + 30 * hash2(i, 2) : i % 4 === 2 ? 4 + 12 * hash2(i, 3) : 0;
      return base + spike;
    },
    TINTS3.forest,
  );
  forest.renderOrder = -4;
  follow.add(forest);

  // --- the plain: flat dark ground out to the horizon, fogged
  const plainGeometry = new CircleGeometry(FAR, 48);
  plainGeometry.rotateX(-Math.PI / 2);
  const plain = new Mesh(plainGeometry, new MeshStandardMaterial({ color: TINTS3.vergeFar, roughness: 1 }));
  plain.position.y = PLAIN_Y;
  plain.frustumCulled = false;
  group.add(plain);

  // --- the mansion on its hill
  const mound = new Mesh(new SphereGeometry(1, 24, 12), new MeshStandardMaterial({ color: TINTS3.vergeFar, roughness: 1 }));
  mound.scale.set(46, 17, 46);
  mound.receiveShadow = true;
  const estate = new Group();
  estate.add(mound);
  mansion.position.set(0, 14.5, 0);
  mansion.scale.setScalar(1.35);
  estate.add(mansion);
  group.add(estate);
  const frame = makeFrame();
  const spot = makeVec3();
  let mansionAt = Number.NaN;
  let mansionSeed = Number.NaN; // a new race has a new road, and the mansion moves with it

  return {
    group,
    update(cameraX: number, cameraY: number, cameraZ: number, time: number, reduced: boolean): void {
      follow.position.set(cameraX, cameraY * 0.6, cameraZ);
      plain.position.x = cameraX;
      plain.position.z = cameraZ;
      const t = reduced ? 0 : time % 100000;
      for (let i = 0; i < CLOUDS; i += 1) {
        const cloud = clouds[i] as Sprite;
        const a = (cloudAngle[i] as number) + t * 0.0016 * (0.5 + hash2(i, 13));
        const up = 0.1 + hash2(i, 11) * 0.3;
        const r = Math.sqrt(1 - up * up) * 1100;
        cloud.position.set(Math.sin(a) * r, up * 1100, Math.cos(a) * r);
      }
    },
    tint(skyTint: number, moonTint: number): void {
      (dome.material as MeshBasicMaterial).color.set(skyTint);
      moon.material.color.set(moonTint).multiplyScalar(1.5);
      halo.material.color.set(TINTS3.moon).multiply(c.set(moonTint));
    },
    placeMansion(track: Track, distance: number, lapLength: number): void {
      const lap = lapLength > 0 ? lapLength : 1;
      // The one this lap passes, until it is well behind; then the next lap's.
      const at = (Math.floor((distance - lap * MANSION_LAP_SHARE - 90) / lap) + 1) * lap + lap * MANSION_LAP_SHARE;
      if (at === mansionAt && track.seed === mansionSeed) return;
      mansionAt = at;
      mansionSeed = track.seed;
      track.frameAt(at, frame);
      track.surface(at, MANSION_SIDE, spot);
      estate.position.set(spot.x, frame.position.y - 12, spot.z);
      // Face the road, turned a little towards the karts coming up it.
      const a = Math.atan2(-frame.forward.x, frame.forward.z);
      const rx = -Math.cos(a) - frame.forward.x * 0.7;
      const rz = -Math.sin(a) - frame.forward.z * 0.7;
      estate.rotation.y = Math.atan2(rx, rz);
    },
  };
}
