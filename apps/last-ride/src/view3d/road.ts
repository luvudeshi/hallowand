// The road ribbon: a fixed pool of chunks, each rebuilt in place when the kart
// has driven far enough for its slot to hold a new stretch. Also the lap line.

import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
} from 'three';
import type { Texture } from 'three';
import { hash2 } from '../view/rand';
import { frameMatrix } from './basis';
import { CHUNK_LENGTH, POOL, slotOf, visibleChunks } from './chunks';
import { TINTS3, mix3 } from './palette3d';
import { ROAD_TILE } from './textures';
import { SKIRT_END, makeFrame, makeVec3 } from './track';
import type { Track } from './track';

const ROW = 2; // metres between rows of vertices
const ROWS = CHUNK_LENGTH / ROW; // quads along a chunk
const KERB_IN = -0.05; // from the road edge
const KERB_OUT = 0.62;
const KERB_LIFT = 0.07;
/** Columns of the land on one side, in metres from the road edge. */
const LAND = [0, 1.5, 4.5, 9.5, 17, 27, 41.5, 60, SKIRT_END - 4.5] as const;

interface Slot {
  chunk: number | null;
  road: Mesh;
  kerb: Mesh;
  land: Mesh;
}

export interface Road {
  readonly group: Group;
  /** Rebuild whichever slots need it. True when any chunk changed. */
  update(track: Track, distance: number): boolean;
  /** Put the lap line where the nearest one is. */
  placeLapLine(track: Track, distance: number, lapLength: number, laps: number): void;
  /** Forget what every slot holds (a new race has a new road). */
  reset(): void;
}

function indexGrid(columns: number, rows: number, flip: boolean): number[] {
  const index: number[] = [];
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < columns - 1; c += 1) {
      const a = r * columns + c;
      const b = a + 1;
      const d = a + columns;
      const e = d + 1;
      if (flip) index.push(a, b, d, b, e, d);
      else index.push(a, d, b, b, d, e);
    }
  }
  return index;
}

export function makeRoad(halfWidth: number, map: Texture, lines: Texture, lapMap: Texture): Road {
  const group = new Group();
  const point = makeVec3();
  const frame = makeFrame();
  const colour = new Color();
  const range = { first: 0, count: 0 };

  const roadMaterial = new MeshStandardMaterial({
    map,
    emissiveMap: lines,
    emissive: new Color(TINTS3.line),
    emissiveIntensity: 0.22,
    roughness: 0.82,
    metalness: 0,
  });
  const kerbMaterial = new MeshStandardMaterial({ vertexColors: true, roughness: 0.75 });
  const landMaterial = new MeshStandardMaterial({ vertexColors: true, roughness: 1 });

  // Colours, converted once.
  const kerbLight = new Color(TINTS3.kerbLight);
  const kerbDark = new Color(TINTS3.kerbDark);
  const kerbPlain = new Color(TINTS3.kerbPlain);
  const shoulder = new Color(TINTS3.shoulder);
  const verge = new Color(TINTS3.verge);
  const vergeFar = new Color(TINTS3.vergeFar);
  const vergeAlt = new Color(mix3(TINTS3.verge, TINTS3.shoulder, 0.5));

  const landColumns = LAND.length * 2;

  function makeSlot(): Slot {
    // Road: two columns, right edge first so the faces look up (+X is the driver's left).
    const roadGeometry = new BufferGeometry();
    roadGeometry.setAttribute('position', new BufferAttribute(new Float32Array((ROWS + 1) * 2 * 3), 3));
    roadGeometry.setAttribute('normal', new BufferAttribute(new Float32Array((ROWS + 1) * 2 * 3), 3));
    roadGeometry.setAttribute('uv', new BufferAttribute(new Float32Array((ROWS + 1) * 2 * 2), 2));
    roadGeometry.setIndex(indexGrid(2, ROWS, false));
    const road = new Mesh(roadGeometry, roadMaterial);
    road.receiveShadow = true;

    // Kerbs: separate quads, so each block has its own flat colour.
    const kerbGeometry = new BufferGeometry();
    const kerbVerts = ROWS * 2 * 4;
    kerbGeometry.setAttribute('position', new BufferAttribute(new Float32Array(kerbVerts * 3), 3));
    kerbGeometry.setAttribute('normal', new BufferAttribute(new Float32Array(kerbVerts * 3), 3));
    kerbGeometry.setAttribute('color', new BufferAttribute(new Float32Array(kerbVerts * 3), 3));
    const kerbIndex: number[] = [];
    for (let q = 0; q < ROWS * 2; q += 1) {
      const a = q * 4;
      kerbIndex.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
    kerbGeometry.setIndex(kerbIndex);
    const kerb = new Mesh(kerbGeometry, kerbMaterial);
    kerb.receiveShadow = true;

    // Land: both sides in one mesh. Columns run from far right to far left.
    const landGeometry = new BufferGeometry();
    const landVerts = (ROWS + 1) * landColumns;
    landGeometry.setAttribute('position', new BufferAttribute(new Float32Array(landVerts * 3), 3));
    landGeometry.setAttribute('normal', new BufferAttribute(new Float32Array(landVerts * 3), 3));
    landGeometry.setAttribute('color', new BufferAttribute(new Float32Array(landVerts * 3), 3));
    const landIndex: number[] = [];
    for (let r = 0; r < ROWS; r += 1) {
      for (let c = 0; c < landColumns - 1; c += 1) {
        if (c === LAND.length - 1) continue; // the road itself lies between the two halves
        const a = r * landColumns + c;
        const b = a + 1;
        const d = a + landColumns;
        const e = d + 1;
        landIndex.push(a, d, b, b, d, e);
      }
    }
    landGeometry.setIndex(landIndex);
    const land = new Mesh(landGeometry, landMaterial);
    land.receiveShadow = true;

    for (const mesh of [road, kerb, land]) {
      mesh.visible = false;
      mesh.matrixAutoUpdate = false;
      group.add(mesh);
    }
    return { chunk: null, road, kerb, land };
  }

  const slots: Slot[] = [];
  for (let i = 0; i < POOL; i += 1) slots.push(makeSlot());

  function build(slot: Slot, track: Track, chunk: number): void {
    const start = chunk * CHUNK_LENGTH;

    // --- road
    const roadPos = slot.road.geometry.getAttribute('position') as BufferAttribute;
    const roadNormal = slot.road.geometry.getAttribute('normal') as BufferAttribute;
    const roadUv = slot.road.geometry.getAttribute('uv') as BufferAttribute;
    for (let r = 0; r <= ROWS; r += 1) {
      const d = start + r * ROW;
      track.frameAt(d, frame);
      for (let c = 0; c < 2; c += 1) {
        const side = c === 0 ? halfWidth : -halfWidth;
        const i = r * 2 + c;
        roadPos.setXYZ(
          i,
          frame.position.x + frame.right.x * side,
          frame.position.y + frame.right.y * side,
          frame.position.z + frame.right.z * side,
        );
        roadNormal.setXYZ(i, frame.up.x, frame.up.y, frame.up.z);
        roadUv.setXY(i, c === 0 ? 1 : 0, d / ROAD_TILE);
      }
    }
    roadPos.needsUpdate = true;
    roadNormal.needsUpdate = true;
    roadUv.needsUpdate = true;
    slot.road.geometry.computeBoundingSphere();

    // --- kerbs
    const kerbPos = slot.kerb.geometry.getAttribute('position') as BufferAttribute;
    const kerbNormal = slot.kerb.geometry.getAttribute('normal') as BufferAttribute;
    const kerbColour = slot.kerb.geometry.getAttribute('color') as BufferAttribute;
    for (let r = 0; r < ROWS; r += 1) {
      const d0 = start + r * ROW;
      const block = Math.floor(d0 / ROW);
      const bending = Math.abs(track.bend(d0 + ROW / 2)) > 0.1;
      colour.copy(bending ? (block % 2 === 0 ? kerbLight : kerbDark) : kerbPlain);
      for (let s = 0; s < 2; s += 1) {
        const sign = s === 0 ? 1 : -1;
        const q = (r * 2 + s) * 4;
        for (let v = 0; v < 4; v += 1) {
          const d = v < 2 ? d0 : d0 + ROW;
          const inner = v % 2 === 0;
          // Keep the winding the same on both sides: the first column is always the one further right.
          const reach = sign > 0 ? (inner ? KERB_OUT : KERB_IN) : inner ? KERB_IN : KERB_OUT;
          const lateral = sign * (halfWidth + reach);
          track.frameAt(d, frame);
          const lift = reach === KERB_IN ? KERB_LIFT : KERB_LIFT * 0.4;
          kerbPos.setXYZ(
            q + v,
            frame.position.x + frame.right.x * lateral + frame.up.x * lift,
            frame.position.y + frame.right.y * lateral + frame.up.y * lift,
            frame.position.z + frame.right.z * lateral + frame.up.z * lift,
          );
          kerbNormal.setXYZ(q + v, frame.up.x, frame.up.y, frame.up.z);
          kerbColour.setXYZ(q + v, colour.r, colour.g, colour.b);
        }
      }
    }
    kerbPos.needsUpdate = true;
    kerbNormal.needsUpdate = true;
    kerbColour.needsUpdate = true;
    slot.kerb.geometry.computeBoundingSphere();

    // --- land
    const landPos = slot.land.geometry.getAttribute('position') as BufferAttribute;
    const landColour = slot.land.geometry.getAttribute('color') as BufferAttribute;
    for (let r = 0; r <= ROWS; r += 1) {
      const d = start + r * ROW;
      for (let c = 0; c < landColumns; c += 1) {
        const right = c < LAND.length;
        const k = right ? LAND.length - 1 - c : c - LAND.length;
        const beyond = LAND[k] as number;
        const lateral = (right ? 1 : -1) * (halfWidth + beyond);
        track.surface(d, lateral, point);
        const i = r * landColumns + c;
        landPos.setXYZ(i, point.x, point.y - (k === 0 ? 0.02 : 0), point.z);
        const grain = hash2(Math.round(d / ROW), c);
        if (k <= 1) colour.copy(shoulder).lerp(vergeAlt, grain * 0.6);
        else if (k < 6) colour.copy(grain < 0.5 ? verge : vergeAlt).lerp(vergeFar, (k - 2) / 5 + grain * 0.15);
        else colour.copy(vergeFar);
        landColour.setXYZ(i, colour.r, colour.g, colour.b);
      }
    }
    landPos.needsUpdate = true;
    landColour.needsUpdate = true;
    slot.land.geometry.computeVertexNormals();
    slot.land.geometry.computeBoundingSphere();

    slot.chunk = chunk;
    slot.road.visible = true;
    slot.kerb.visible = true;
    slot.land.visible = true;
  }

  // The lap line: a checked band across the road, just above it.
  const lapGeometry = new PlaneGeometry(halfWidth * 2, 2.4);
  lapGeometry.rotateX(-Math.PI / 2); // lie flat, facing up
  const lapLine = new Mesh(
    lapGeometry,
    new MeshBasicMaterial({ map: lapMap, side: DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
  );
  lapLine.matrixAutoUpdate = false;
  group.add(lapLine);

  return {
    group,
    update(track: Track, distance: number): boolean {
      visibleChunks(distance, range);
      let changed = false;
      for (let i = range.first; i < range.first + range.count; i += 1) {
        const slot = slots[slotOf(i)] as Slot;
        if (slot.chunk === i) continue;
        build(slot, track, i);
        changed = true;
      }
      return changed;
    },
    placeLapLine(track: Track, distance: number, lapLength: number, laps: number): void {
      const lap = lapLength > 0 ? lapLength : 1;
      const line = Math.max(0, Math.min(laps, Math.round(distance / lap))) * lap;
      track.frameAt(line, frame);
      frameMatrix(
        lapLine.matrix,
        frame,
        frame.position.x + frame.up.x * 0.03,
        frame.position.y + frame.up.y * 0.03,
        frame.position.z + frame.up.z * 0.03,
      );
      lapLine.matrixWorldNeedsUpdate = true;
    },
    reset(): void {
      for (const slot of slots) slot.chunk = null;
    },
  };
}
