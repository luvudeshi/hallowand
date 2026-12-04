// Parts that several karts share: wheels, lanterns, axles, tail lights and small face pieces.
// Everything is added to a Sculpt the caller owns. Axes: +Z forward, +Y up.

import { Sculpt } from '../kit';
import type { Tint, V3 } from '../kit';
import { TINTS, TOKENS } from '../palette';
import type { KartSpec, WheelSpec } from './rig';

const QUARTER = Math.PI / 2;

/** A chunky kart tyre with tread blocks and a coloured hub cap on both sides. */
export function tyreWheel(r: number, w: number, hub: number, cap: number): Sculpt {
  const s = new Sculpt();
  const h = w / 2;
  s.lathe(
    [
      [r * 0.5, -h],
      [r * 0.9, -h],
      [r, -h * 0.55],
      [r, h * 0.55],
      [r * 0.9, h],
      [r * 0.5, h],
    ],
    [TOKENS.ink, TINTS.rubber],
    { r: [0, 0, QUARTER] },
    18,
  );
  for (let i = 0; i < 9; i += 1) {
    const a = (i / 9) * Math.PI * 2;
    s.box(w * 0.94, 0.05, r * 0.3, TOKENS.ink, { p: [0, Math.cos(a) * r, Math.sin(a) * r], r: [a, 0, 0] });
  }
  s.cyl(r * 0.52, r * 0.52, w * 0.86, hub, { r: [0, 0, QUARTER] }, 12);
  for (const side of [-1, 1]) {
    s.cyl(r * 0.16, r * 0.4, w * 0.16, cap, { p: [side * h * 0.96, 0, 0], r: [0, 0, -side * QUARTER] }, 10);
    for (let i = 0; i < 5; i += 1) {
      const a = (i / 5) * Math.PI * 2;
      s.ball(r * 0.05, cap, { p: [side * h * 0.9, Math.cos(a) * r * 0.42, Math.sin(a) * r * 0.42] }, 5, 4);
    }
  }
  return s;
}

/** A thin wheel with spokes, for carts and carriages. */
export function spokeWheel(r: number, w: number, rim: Tint, spoke: number, spokes = 8, thick = 0.035): Sculpt {
  const s = new Sculpt();
  const band = Math.max(0.035, r * 0.13);
  s.torus(r - band, band, rim, { r: [0, 0, QUARTER], s: [1, w / (band * 2), 1] }, 20, 6);
  s.cyl(r * 0.2, r * 0.2, w * 1.2, spoke, { r: [0, 0, QUARTER] }, 8);
  s.ball(r * 0.14, rim, { p: [w * 0.6, 0, 0] }, 6, 4);
  s.ball(r * 0.14, rim, { p: [-w * 0.6, 0, 0] }, 6, 4);
  for (let i = 0; i < spokes; i += 1) {
    const a = (i / spokes) * Math.PI * 2;
    const reach = (r - band) / 2;
    s.cyl(thick, thick, r - band, spoke, { p: [0, Math.cos(a) * reach, Math.sin(a) * reach], r: [a, 0, 0] }, 5);
  }
  return s;
}

/** A solid stone disc with a square hub and a few chips. */
export function stoneWheel(r: number, w: number): Sculpt {
  const s = new Sculpt();
  s.cyl(r, r, w, [TINTS.stoneDark, TINTS.stoneLight], { r: [0, 0, QUARTER], flat: true }, 14);
  for (const side of [-1, 1]) {
    s.cyl(r * 0.72, r * 0.78, w * 0.12, TINTS.stone, { p: [side * w * 0.52, 0, 0], r: [0, 0, QUARTER] }, 14);
    s.rbox(w * 0.2, r * 0.42, r * 0.42, 0.02, TINTS.sand, { p: [side * w * 0.56, 0, 0], r: [0.5, 0, 0] });
  }
  for (let i = 0; i < 4; i += 1) {
    const a = i * 1.7 + 0.4;
    s.box(w * 1.04, 0.05, r * 0.2, TINTS.stoneDark, { p: [0, Math.cos(a) * r * 0.98, Math.sin(a) * r * 0.98], r: [a, 0, 0] });
  }
  return s;
}

/** Axles under the body, so the wheels are joined to something. */
export function axles(body: Sculpt, front: WheelSpec, rear: WheelSpec, tint: Tint = TINTS.iron): void {
  for (const wheel of [front, rear]) {
    body.cyl(0.045, 0.045, wheel.x * 2, tint, { p: [0, wheel.r, wheel.z], r: [0, 0, QUARTER] }, 6);
  }
}

/** A small iron lantern: cap, base, four bars and a glowing core. `at` is its centre. */
export function lantern(body: Sculpt, glow: Sculpt, at: V3, size = 0.2, iron: Tint = TINTS.iron): void {
  const [x, y, z] = at;
  const h = size * 1.3;
  glow.rbox(size * 0.72, h * 0.8, size * 0.72, size * 0.12, 0xffffff, { p: [x, y, z] });
  body.rbox(size * 1.1, size * 0.14, size * 1.1, 0.01, iron, { p: [x, y - h * 0.47, z] });
  body.cyl(size * 0.2, size * 0.78, size * 0.36, iron, { p: [x, y + h * 0.56, z], r: [0, Math.PI / 4, 0] }, 4);
  body.torus(size * 0.16, size * 0.045, iron, { p: [x, y + h * 0.82, z], r: [QUARTER, 0, 0] }, 8, 4);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      body.box(size * 0.09, h * 0.9, size * 0.09, iron, { p: [x + sx * size * 0.42, y, z + sz * size * 0.42] });
    }
  }
}

/** Tail lights facing back: an iron ring in the body and a lens in the brake mesh. */
export function tailLights(spec: Pick<KartSpec, 'body' | 'brakes'>, places: ReadonlyArray<V3>, size = 0.07): void {
  for (const [x, y, z] of places) {
    spec.body.cyl(size * 1.35, size * 1.35, 0.05, TINTS.iron, { p: [x, y, z + 0.01], r: [QUARTER, 0, 0] }, 10);
    spec.brakes.ball(size, 0xffffff, { p: [x, y, z - 0.02], s: [1, 1, 0.45] }, 8, 6);
  }
}

/** Short exhaust pipes pointing back. Returns where the flames start. */
export function exhaustPipes(body: Sculpt, places: ReadonlyArray<V3>, tint: Tint = TINTS.ironLight, r = 0.06): V3[] {
  const out: V3[] = [];
  for (const [x, y, z] of places) {
    body.cyl(r, r * 0.8, 0.26, tint, { p: [x, y, z + 0.1], r: [QUARTER, 0, 0] }, 8);
    body.cyl(r * 0.7, r * 0.7, 0.02, TOKENS.ink, { p: [x, y, z - 0.035], r: [QUARTER, 0, 0] }, 8);
    out.push([x, y, z - 0.04]);
  }
  return out;
}

/** A steering wheel on a column, tilted towards the rider. `at` is the wheel's centre. */
export function steering(body: Sculpt, at: V3, tint: Tint = TINTS.iron, r = 0.14): void {
  const [x, y, z] = at;
  body.torus(r, 0.022, tint, { p: [x, y, z], r: [-1.0, 0, 0] }, 12, 5);
  body.tube(
    [
      [x, y, z],
      [x, y - 0.3, z + 0.22],
    ],
    0.022,
    tint,
    undefined,
    5,
  );
  body.cyl(0.02, 0.02, r * 2, tint, { p: [x, y, z], r: [0, 0, QUARTER] }, 4);
}

/** An arm from a shoulder to a hand, with a round hand at the end. */
export function arm(rider: Sculpt, shoulder: V3, elbow: V3, hand: V3, sleeve: Tint, skin: Tint, thick = 0.06): void {
  rider.tube([shoulder, elbow, hand], (t) => thick * (1 - t * 0.25), sleeve, undefined, 6, 5);
  rider.ball(thick * 1.15, skin, { p: hand }, 7, 5);
}

/** A flat coffin-like outline of [x, z] pairs pushed up into a slab. Bottom at `y`, `h` tall. */
export function slab(s: Sculpt, outline: ReadonlyArray<readonly [number, number]>, y: number, h: number, tint: Tint, bevel = 0.04): void {
  // Tints grade along the outline's own Y, which is the kart's Z here, so a slab takes one colour.
  s.prism(outline, h, tint, { p: [0, y + h / 2, 0], r: [QUARTER, 0, 0] }, bevel);
}

/** The outline grown or shrunk about the origin. */
export function grow(outline: ReadonlyArray<readonly [number, number]>, kx: number, kz = kx): Array<readonly [number, number]> {
  return outline.map(([x, z]) => [x * kx, z * kz] as const);
}
