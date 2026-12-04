// Roadside scenery: the models' pieces drawn as instanced meshes, a soft glow
// point where each one carries a light, and a pool of light on the ground under
// each lamp. None of these are real lights: they are sprites and emissive parts.

import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  DynamicDrawUsage,
  Group,
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
  PlaneGeometry,
  Points,
  PointsMaterial,
} from 'three';
import type { Texture } from 'three';
import { uprightMatrix } from './basis';
import { CHUNK_LENGTH } from './chunks';
import type { ChunkRange } from './chunks';
import { SCENERY_KINDS, SCENERY_VARIANTS, buildScenery } from './models';
import type { SceneryKind, SceneryModel } from './models';
import { placeChunk } from './placement';
import { makeFrame, makeVec3 } from './track';
import type { Track } from './track';

const CAPACITY = 96; // instances of one variant of one kind on screen at once
const GLOWS = 700;
const POOLS = 220;

interface Entry {
  model: SceneryModel;
  meshes: InstancedMesh[];
  count: number;
}

export interface Scenery {
  readonly group: Group;
  /** Lay out everything that stands beside the chunks in `range`. */
  rebuild(track: Track, range: ChunkRange, lapLength: number, halfWidth: number): void;
}

export function makeScenery(dot: Texture, halo: Texture): Scenery {
  const group = new Group();
  const entries = new Map<string, Entry>();
  const matrix = new Matrix4();
  const spot = makeVec3();
  const frame = makeFrame();
  const colour = new Color();

  for (const kind of SCENERY_KINDS) {
    for (let variant = 0; variant < SCENERY_VARIANTS; variant += 1) {
      const model = buildScenery(kind, variant);
      const meshes = model.parts.map((part) => {
        const mesh = new InstancedMesh(part.geometry, part.material, CAPACITY);
        mesh.castShadow = part.castShadow;
        mesh.receiveShadow = part.castShadow;
        mesh.count = 0;
        mesh.frustumCulled = false; // the instances lie all round the camera
        mesh.instanceMatrix.setUsage(DynamicDrawUsage);
        group.add(mesh);
        return mesh;
      });
      entries.set(`${kind}:${variant}`, { model, meshes, count: 0 });
    }
  }

  // Glow points: one soft dot at each lamp head, pumpkin face and candle.
  const glowPos = new Float32Array(GLOWS * 3);
  const glowColour = new Float32Array(GLOWS * 3);
  const glowGeometry = new BufferGeometry();
  glowGeometry.setAttribute('position', new BufferAttribute(glowPos, 3).setUsage(DynamicDrawUsage));
  glowGeometry.setAttribute('color', new BufferAttribute(glowColour, 3).setUsage(DynamicDrawUsage));
  const glows = new Points(
    glowGeometry,
    new PointsMaterial({
      size: 2.6,
      map: dot,
      vertexColors: true,
      transparent: true,
      opacity: 0.55,
      blending: AdditiveBlending,
      depthWrite: false,
    }),
  );
  glows.frustumCulled = false;
  group.add(glows);

  // Pools of light on the ground.
  const poolGeometry = new PlaneGeometry(1, 1);
  poolGeometry.rotateX(-Math.PI / 2);
  const pools = new InstancedMesh(
    poolGeometry,
    new MeshBasicMaterial({
      map: halo,
      transparent: true,
      opacity: 0.5,
      blending: AdditiveBlending,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    }),
    POOLS,
  );
  pools.frustumCulled = false;
  pools.count = 0;
  pools.instanceMatrix.setUsage(DynamicDrawUsage);
  group.add(pools);

  return {
    group,
    rebuild(track: Track, range: ChunkRange, lapLength: number, halfWidth: number): void {
      for (const entry of entries.values()) entry.count = 0;
      let glowCount = 0;
      let poolCount = 0;

      for (let chunk = range.first; chunk < range.first + range.count; chunk += 1) {
        // Scenery behind the kart is only ever seen from the title's circling camera.
        if ((chunk + 1) * CHUNK_LENGTH < -80) continue;
        for (const item of placeChunk(chunk, lapLength, halfWidth)) {
          const entry = entries.get(`${item.kind as SceneryKind}:${item.variant}`);
          if (!entry || entry.count >= CAPACITY) continue;
          track.surface(item.distance, item.lateral, spot);
          const yaw = -track.heading(item.distance) + item.turn;
          uprightMatrix(matrix, spot.x, spot.y - 0.04, spot.z, yaw, item.scale);
          for (const mesh of entry.meshes) mesh.setMatrixAt(entry.count, matrix);
          entry.count += 1;

          const light = entry.model.light;
          if (!light) continue;
          const strength = Math.min(1.5, Math.max(0.2, light.strength));
          const high = light.height * item.scale;
          if (glowCount < GLOWS) {
            colour.set(light.color).multiplyScalar(0.55 * strength);
            glowPos.set([spot.x, spot.y + high, spot.z], glowCount * 3);
            glowColour.set([colour.r, colour.g, colour.b], glowCount * 3);
            glowCount += 1;
          }
          if (poolCount < POOLS) {
            // The pool lies on the ground, pulled a little towards the road so the road catches it.
            const tall = high > 2.2;
            const size = tall ? 13 : 3.2 * item.scale;
            const pull = tall ? Math.sign(item.lateral) * 3.2 : 0;
            track.surface(item.distance, item.lateral - pull, spot);
            track.frameAt(item.distance, frame);
            matrix.set(
              -frame.right.x * size, frame.up.x, frame.forward.x * size, spot.x,
              -frame.right.y * size, frame.up.y, frame.forward.y * size, spot.y + 0.06,
              -frame.right.z * size, frame.up.z, frame.forward.z * size, spot.z,
              0, 0, 0, 1,
            );
            pools.setMatrixAt(poolCount, matrix);
            colour.set(light.color).multiplyScalar((tall ? 0.42 : 0.3) * strength);
            pools.setColorAt(poolCount, colour);
            poolCount += 1;
          }
        }
      }

      for (const entry of entries.values()) {
        for (const mesh of entry.meshes) {
          mesh.count = entry.count;
          mesh.instanceMatrix.needsUpdate = true;
        }
      }
      // Unused glow points go black, which adds nothing.
      glowColour.fill(0, glowCount * 3);
      glowGeometry.setDrawRange(0, glowCount);
      (glowGeometry.getAttribute('position') as BufferAttribute).needsUpdate = true;
      (glowGeometry.getAttribute('color') as BufferAttribute).needsUpdate = true;
      pools.count = poolCount;
      pools.instanceMatrix.needsUpdate = true;
      if (pools.instanceColor) pools.instanceColor.needsUpdate = true;
    },
  };
}
