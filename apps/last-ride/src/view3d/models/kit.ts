// Building blocks for every model. A `Sculpt` collects simple shapes, bakes a colour into
// each one's vertices and merges them into one geometry, so a whole kart body or a whole
// tombstone is one mesh with one material. Nothing here needs a canvas or WebGL.

import {
  BoxGeometry,
  BufferGeometry,
  CatmullRomCurve3,
  Color,
  ConeGeometry,
  CylinderGeometry,
  Euler,
  ExtrudeGeometry,
  Float32BufferAttribute,
  LatheGeometry,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  Quaternion,
  Shape,
  SphereGeometry,
  TorusGeometry,
  Vector2,
  Vector3,
} from 'three';
import type { Material, Object3D } from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export type V3 = readonly [number, number, number];
/** One colour, or [bottom, top] blended over the piece's own height. */
export type Tint = number | readonly [number, number];

export interface Place {
  p?: V3; // position
  r?: V3; // rotation, XYZ Euler angles in radians
  s?: number | V3; // scale
  flat?: boolean; // faceted shading
  warp?: (v: Vector3) => void; // bend the shape before it is placed; shading is smoothed after
}

const scratchMatrix = new Matrix4();
const scratchPosition = new Vector3();
const scratchQuaternion = new Quaternion();
const scratchScale = new Vector3();
const scratchEuler = new Euler();
const scratchColor = new Color();
const scratchColorTop = new Color();

function matrixOf(at: Place): Matrix4 {
  const p = at.p ?? [0, 0, 0];
  const r = at.r ?? [0, 0, 0];
  const s = at.s ?? 1;
  scratchPosition.set(p[0], p[1], p[2]);
  scratchQuaternion.setFromEuler(scratchEuler.set(r[0], r[1], r[2], 'XYZ'));
  if (typeof s === 'number') scratchScale.set(s, s, s);
  else scratchScale.set(s[0], s[1], s[2]);
  return scratchMatrix.compose(scratchPosition, scratchQuaternion, scratchScale);
}

/** Smooth shading for a non-indexed geometry: vertices at the same place share one normal. */
function smoothNormals(geometry: BufferGeometry): void {
  const position = geometry.getAttribute('position');
  const count = position.count;
  const sums = new Map<string, [number, number, number]>();
  const keys: string[] = new Array<string>(count);
  const a = new Vector3();
  const b = new Vector3();
  const c = new Vector3();
  for (let i = 0; i < count; i += 3) {
    a.fromBufferAttribute(position, i);
    b.fromBufferAttribute(position, i + 1);
    c.fromBufferAttribute(position, i + 2);
    b.sub(a);
    c.sub(a);
    b.cross(c); // length is twice the area, so big faces count for more
    for (let k = 0; k < 3; k += 1) {
      const x = position.getX(i + k);
      const y = position.getY(i + k);
      const z = position.getZ(i + k);
      const key = `${Math.round(x * 2000)},${Math.round(y * 2000)},${Math.round(z * 2000)}`;
      keys[i + k] = key;
      const sum = sums.get(key);
      if (sum) {
        sum[0] += b.x;
        sum[1] += b.y;
        sum[2] += b.z;
      } else {
        sums.set(key, [b.x, b.y, b.z]);
      }
    }
  }
  const normals = new Float32Array(count * 3);
  for (let i = 0; i < count; i += 1) {
    const sum = sums.get(keys[i] as string) ?? [0, 1, 0];
    const length = Math.hypot(sum[0], sum[1], sum[2]) || 1;
    normals[i * 3] = sum[0] / length;
    normals[i * 3 + 1] = sum[1] / length;
    normals[i * 3 + 2] = sum[2] / length;
  }
  geometry.setAttribute('normal', new Float32BufferAttribute(normals, 3));
}

/** A tube along a smooth path. `radius` may change along the way (t runs 0 to 1). */
function tubeGeometry(
  points: ReadonlyArray<V3>,
  radius: number | ((t: number) => number),
  sides: number,
  segments: number,
): BufferGeometry {
  const curve = new CatmullRomCurve3(points.map((p) => new Vector3(p[0], p[1], p[2])));
  const frames = curve.computeFrenetFrames(segments, false);
  const rings: Vector3[][] = [];
  const centres: Vector3[] = [];
  for (let i = 0; i <= segments; i += 1) {
    const t = i / segments;
    const centre = curve.getPointAt(t);
    const r = typeof radius === 'number' ? radius : radius(t);
    const normal = frames.normals[i] as Vector3;
    const binormal = frames.binormals[i] as Vector3;
    const ring: Vector3[] = [];
    for (let j = 0; j < sides; j += 1) {
      const angle = (j / sides) * Math.PI * 2;
      ring.push(
        centre
          .clone()
          .addScaledVector(normal, Math.cos(angle) * r)
          .addScaledVector(binormal, Math.sin(angle) * r),
      );
    }
    rings.push(ring);
    centres.push(centre);
  }
  const out: number[] = [];
  const push = (v: Vector3): void => {
    out.push(v.x, v.y, v.z);
  };
  for (let i = 0; i < segments; i += 1) {
    const here = rings[i] as Vector3[];
    const next = rings[i + 1] as Vector3[];
    for (let j = 0; j < sides; j += 1) {
      const j2 = (j + 1) % sides;
      const a = here[j] as Vector3;
      const d = here[j2] as Vector3;
      const b = next[j] as Vector3;
      const c = next[j2] as Vector3;
      push(a);
      push(d);
      push(b);
      push(d);
      push(c);
      push(b);
    }
  }
  const first = rings[0] as Vector3[];
  const last = rings[segments] as Vector3[];
  for (let j = 0; j < sides; j += 1) {
    const j2 = (j + 1) % sides;
    push(centres[0] as Vector3);
    push(first[j2] as Vector3);
    push(first[j] as Vector3);
    push(centres[segments] as Vector3);
    push(last[j] as Vector3);
    push(last[j2] as Vector3);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(out, 3));
  smoothNormals(geometry);
  return geometry;
}

export class Sculpt {
  private readonly positions: number[] = [];
  private readonly normals: number[] = [];
  private readonly colors: number[] = [];

  /** How many triangles have been added so far. */
  get count(): number {
    return this.positions.length / 9;
  }

  /** Add any geometry. Its colour is baked into the vertices and `at` is applied. The geometry is used up. */
  add(source: BufferGeometry, tint: Tint, at: Place = {}): this {
    let geometry = source.index ? source.toNonIndexed() : source;
    if (geometry !== source) source.dispose();
    const position = geometry.getAttribute('position');
    if (at.warp) {
      const v = new Vector3();
      for (let i = 0; i < position.count; i += 1) {
        v.fromBufferAttribute(position, i);
        at.warp(v);
        position.setXYZ(i, v.x, v.y, v.z);
      }
      smoothNormals(geometry);
    }
    if (at.flat) {
      geometry.deleteAttribute('normal');
      geometry.computeVertexNormals();
    } else if (!geometry.getAttribute('normal')) {
      smoothNormals(geometry);
    }

    // Colours first, from the shape's own height, before it is moved.
    let low = Infinity;
    let high = -Infinity;
    for (let i = 0; i < position.count; i += 1) {
      const y = position.getY(i);
      if (y < low) low = y;
      if (y > high) high = y;
    }
    const span = high - low || 1;
    const graded = typeof tint !== 'number';
    scratchColor.setHex(graded ? tint[0] : tint);
    if (graded) scratchColorTop.setHex(tint[1]);
    for (let i = 0; i < position.count; i += 1) {
      if (graded) {
        const k = (position.getY(i) - low) / span;
        this.colors.push(
          scratchColor.r + (scratchColorTop.r - scratchColor.r) * k,
          scratchColor.g + (scratchColorTop.g - scratchColor.g) * k,
          scratchColor.b + (scratchColorTop.b - scratchColor.b) * k,
        );
      } else {
        this.colors.push(scratchColor.r, scratchColor.g, scratchColor.b);
      }
    }

    const matrix = matrixOf(at);
    const mirrored = matrix.determinant() < 0;
    geometry = geometry.applyMatrix4(matrix);
    const placed = geometry.getAttribute('position');
    const normal = geometry.getAttribute('normal');
    for (let i = 0; i < placed.count; i += 3) {
      // A mirrored piece has its triangles turned inside out, so swap two corners back.
      const order = mirrored ? [i, i + 2, i + 1] : [i, i + 1, i + 2];
      for (const k of order) {
        this.positions.push(placed.getX(k), placed.getY(k), placed.getZ(k));
        this.normals.push(normal.getX(k), normal.getY(k), normal.getZ(k));
      }
    }
    if (mirrored) {
      // The colours were pushed in the old order: swap the same two corners.
      const start = this.colors.length - placed.count * 3;
      for (let i = 0; i < placed.count; i += 3) {
        const one = start + (i + 1) * 3;
        const two = start + (i + 2) * 3;
        for (let k = 0; k < 3; k += 1) {
          const keep = this.colors[one + k] as number;
          this.colors[one + k] = this.colors[two + k] as number;
          this.colors[two + k] = keep;
        }
      }
    }
    geometry.dispose();
    return this;
  }

  box(w: number, h: number, d: number, tint: Tint, at?: Place): this {
    return this.add(new BoxGeometry(w, h, d), tint, at);
  }

  /** A box with soft edges. `bevel` is the edge radius. */
  rbox(w: number, h: number, d: number, bevel: number, tint: Tint, at?: Place, segments = 1): this {
    const radius = Math.min(bevel, w / 2, h / 2, d / 2);
    return this.add(new RoundedBoxGeometry(w, h, d, segments, radius), tint, at);
  }

  ball(r: number, tint: Tint, at?: Place, around = 14, up = 10): this {
    return this.add(new SphereGeometry(r, around, up), tint, at);
  }

  /** A cylinder standing on Y, centred on its middle. */
  cyl(rTop: number, rBottom: number, h: number, tint: Tint, at?: Place, sides = 12): this {
    return this.add(new CylinderGeometry(rTop, rBottom, h, sides), tint, at);
  }

  /** A cone pointing up Y, centred on its middle. */
  cone(r: number, h: number, tint: Tint, at?: Place, sides = 10): this {
    return this.add(new ConeGeometry(r, h, sides), tint, at);
  }

  /** Spin a profile of [radius, y] pairs round the Y axis. */
  lathe(profile: ReadonlyArray<readonly [number, number]>, tint: Tint, at?: Place, sides = 16): this {
    const points = profile.map((p) => new Vector2(Math.max(0, p[0]), p[1]));
    return this.add(new LatheGeometry(points, sides), tint, at);
  }

  /** A ring lying flat (round the Y axis). `arc` less than a full turn gives a hoop section. */
  torus(ring: number, thick: number, tint: Tint, at?: Place, around = 16, sides = 6, arc = Math.PI * 2): this {
    const geometry = new TorusGeometry(ring, thick, sides, around, arc);
    geometry.rotateX(Math.PI / 2);
    return this.add(geometry, tint, at);
  }

  /** A tube along a smooth path through `points`. `radius` may be a function of t (0 to 1) for a taper. */
  tube(
    points: ReadonlyArray<V3>,
    radius: number | ((t: number) => number),
    tint: Tint,
    at?: Place,
    sides = 6,
    segments = Math.max(2, (points.length - 1) * 3),
  ): this {
    if (points.length < 2) return this;
    return this.add(tubeGeometry(points, radius, sides, segments), tint, at);
  }

  /**
   * A flat outline of [x, y] pairs (anticlockwise) pushed out along Z, centred on Z = 0.
   * `bevel` softens the front and back edges and grows the outline by the same amount.
   */
  prism(outline: ReadonlyArray<readonly [number, number]>, depth: number, tint: Tint, at?: Place, bevel = 0): this {
    if (outline.length < 3) return this;
    const shape = new Shape(outline.map((p) => new Vector2(p[0], p[1])));
    const inner = Math.max(0.001, depth - bevel * 2);
    const geometry = new ExtrudeGeometry(shape, {
      depth: inner,
      steps: 1,
      curveSegments: 1,
      bevelEnabled: bevel > 0,
      bevelThickness: bevel,
      bevelSize: bevel,
      bevelSegments: 1,
    });
    geometry.translate(0, 0, -inner / 2);
    geometry.deleteAttribute('uv');
    return this.add(geometry, tint, at);
  }

  /** Everything added so far as one geometry with position, normal and colour. */
  build(): BufferGeometry {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(this.positions, 3));
    geometry.setAttribute('normal', new Float32BufferAttribute(this.normals, 3));
    geometry.setAttribute('color', new Float32BufferAttribute(this.colors, 3));
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    return geometry;
  }

  /** One mesh of everything added so far. A glow mesh is marked for the world's bloom and casts no shadow. */
  mesh(material: Material, glow = false): Mesh {
    const mesh = new Mesh(this.build(), material);
    mesh.castShadow = !glow;
    mesh.receiveShadow = !glow;
    if (glow) mesh.userData.glow = true;
    return mesh;
  }
}

let sharedMatte: MeshStandardMaterial | null = null;

/** The one material every solid part shares. Colours come from the vertices. */
export function matte(): MeshStandardMaterial {
  sharedMatte ??= new MeshStandardMaterial({ vertexColors: true, roughness: 0.78, metalness: 0.04 });
  return sharedMatte;
}

/** A material of its own for one glowing part. Emissive strength is 2 or more, as the contract asks. */
export function ownGlow(color: number, strength = 2.6): MeshStandardMaterial {
  return new MeshStandardMaterial({
    color,
    emissive: color,
    emissiveIntensity: Math.max(2, strength),
    roughness: 0.6,
  });
}

const sharedGlows = new Map<string, MeshStandardMaterial>();

/** A shared glowing material, one per colour and strength. Do not change or dispose it. */
export function glowMaterial(color: number, strength = 2.6): MeshStandardMaterial {
  const key = `${color}:${strength}`;
  let material = sharedGlows.get(key);
  if (!material) {
    material = ownGlow(color, strength);
    sharedGlows.set(key, material);
  }
  return material;
}

/** True for the materials above that are shared between models and must not be disposed. */
export function isShared(material: Material): boolean {
  if (material === sharedMatte) return true;
  for (const shared of sharedGlows.values()) if (shared === material) return true;
  return false;
}

/** Triangles in a geometry, or in every mesh under an object. */
export function triangles(target: Object3D | BufferGeometry): number {
  if (target instanceof BufferGeometry) {
    const index = target.getIndex();
    return (index ? index.count : target.getAttribute('position').count) / 3;
  }
  let total = 0;
  target.traverse((child) => {
    if (child instanceof Mesh) total += triangles(child.geometry as BufferGeometry);
  });
  return total;
}

/** A small seeded random, so every variant is the same on every call. Returns values from 0 up to 1. */
export function seeded(seed: number): () => number {
  let state = (Math.floor(seed) >>> 0) + 0x9e3779b9;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
