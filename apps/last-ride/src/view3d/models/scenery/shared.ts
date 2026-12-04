// Helpers the scenery files share: a way to place a group of shapes as one tilted thing,
// a grass mound, a lobed pumpkin body, a carved face that hugs it, and a crow.

import { Euler, Quaternion, Vector3 } from 'three';
import type { Place, Sculpt, Tint, V3 } from '../kit';
import { TINTS, TOKENS, mix } from '../palette';

/** What one scenery builder hands back: a solid sculpt, up to two glowing ones, and where the light sits. */
export interface Built {
  solid: Sculpt;
  glows: { sculpt: Sculpt; color: number }[];
  light: { color: number; strength: number } | null;
}

export type Outline = ReadonlyArray<readonly [number, number]>;

/** Turns a spot inside a tilted thing into a spot in the model. */
export type Framer = (p?: V3, r?: V3, s?: number | V3) => Place;

/**
 * A local frame at `p`. `r` is [pitch, yaw, roll]: roll is applied first, then pitch, then yaw,
 * so a thing can be tipped over and then turned on the spot.
 */
export function frame(p: V3 = [0, 0, 0], r: V3 = [0, 0, 0], scale = 1): Framer {
  const parentTurn = new Quaternion().setFromEuler(new Euler(r[0], r[1], r[2], 'YXZ'));
  const parentSpot = new Vector3(p[0], p[1], p[2]);
  return (lp = [0, 0, 0], lr = [0, 0, 0], ls = 1) => {
    const spot = new Vector3(lp[0], lp[1], lp[2]).multiplyScalar(scale).applyQuaternion(parentTurn).add(parentSpot);
    const turn = parentTurn.clone().multiply(new Quaternion().setFromEuler(new Euler(lr[0], lr[1], lr[2], 'XYZ')));
    const angles = new Euler().setFromQuaternion(turn, 'XYZ');
    const size: number | V3 = typeof ls === 'number' ? ls * scale : [ls[0] * scale, ls[1] * scale, ls[2] * scale];
    return { p: [spot.x, spot.y, spot.z], r: [angles.x, angles.y, angles.z], s: size };
  };
}

/** The model's own frame: no move, no turn. */
export const HERE: Framer = frame();

export const GRASS: Tint = [mix(TINTS.moss, TOKENS.ink2, 0.5), TINTS.moss];

/** A low grass mound that hides where a thing meets the ground. */
export function mound(sc: Sculpt, r: number, h: number, at: V3 = [0, 0, 0], tint: Tint = GRASS): void {
  sc.lathe(
    [
      [r, 0],
      [r * 0.86, h * 0.45],
      [r * 0.55, h * 0.85],
      [0, h],
    ],
    tint,
    { p: at, s: [1, 1, 0.8] },
    9,
  );
}

/** A thin flat bar from `a` to `b` on a face at depth `z`: for cracks, stitches and carved lines. */
export function stroke(
  sc: Sculpt,
  a: readonly [number, number],
  b: readonly [number, number],
  z: number,
  thick: number,
  tint: Tint,
  f: Framer = HERE,
): void {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const length = Math.hypot(dx, dy) + thick * 0.6;
  sc.box(length, thick, 0.03, tint, f([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, z], [0, 0, Math.atan2(dy, dx)]));
}

/** The same outline flipped left to right, still anticlockwise. */
export function mirror(outline: Outline): [number, number][] {
  return outline.map((p): [number, number] => [-p[0], p[1]]).reverse();
}

export const PUMPKIN_SKIN: Tint = [mix(TINTS.pumpkinDark, TINTS.pumpkin, 0.45), mix(TINTS.pumpkin, TOKENS.ember, 0.45)];

/** A ribbed pumpkin body: a ball with `lobes` bulges round it and a dimple on top. */
export function pumpkinBody(
  sc: Sculpt,
  centre: V3,
  radii: V3,
  lobes: number,
  around: number,
  yaw = 0,
  tint: Tint = PUMPKIN_SKIN,
): void {
  sc.ball(
    1,
    tint,
    {
      p: centre,
      r: [0, yaw, 0],
      s: radii,
      warp: (v) => {
        const k = 1 + 0.06 * Math.cos(Math.atan2(v.z, v.x) * lobes);
        v.x *= k;
        v.z *= k;
        const out = Math.hypot(v.x, v.z);
        if (out < 0.5 && v.y > 0) v.y -= (0.5 - out) * 0.28;
      },
    },
    around,
    9,
  );
}

/**
 * Shapes carved on the +Z side of a pumpkin. Each outline is in the pumpkin's own units
 * (-1 to 1 across and up) and is bent to sit just proud of the skin.
 */
export function carve(sc: Sculpt, centre: V3, radii: V3, shapes: ReadonlyArray<Outline>, tint: Tint): void {
  for (const shape of shapes) {
    const outline = shape.map((p): [number, number] => [centre[0] + p[0] * radii[0], centre[1] + p[1] * radii[1]]);
    sc.prism(outline, 0.1, tint, {
      warp: (v) => {
        const u = (v.x - centre[0]) / radii[0];
        const w = (v.y - centre[1]) / radii[1];
        v.z += centre[2] + radii[2] * 1.06 * Math.sqrt(Math.max(0.04, 1 - u * u - w * w));
      },
    });
  }
}

/**
 * A mouth: a crescent `w` wide each side of the middle, `sag` deep (negative for a frown)
 * and `thick` tall in the middle, with a zigzag of teeth along its top edge.
 */
export function mouth(w: number, y: number, sag: number, thick: number, steps = 8): [number, number][] {
  const lower: [number, number][] = [];
  const upper: [number, number][] = [];
  for (let i = 0; i <= steps; i += 1) {
    const x = -w + (2 * w * i) / steps;
    const taper = 1 - (x / w) * (x / w);
    const middle = y - sag * taper;
    lower.push([x, middle - 0.5 * thick * taper]);
    if (i > 0 && i < steps) upper.push([x, middle + (i % 2 === 1 ? -0.1 : 0.5) * thick * taper]);
  }
  return [...lower, ...upper.reverse()];
}

const CROW: Tint = [TOKENS.ink, mix(TOKENS.ink, TOKENS.ink3, 0.9)];

/** A crow standing at the frame's origin, looking along the frame's +Z. */
export function crow(sc: Sculpt, f: Framer): void {
  sc.ball(0.1, CROW, f([0, 0.14, -0.01], [-0.35, 0, 0], [0.85, 0.85, 1.55]), 8, 6);
  sc.ball(0.065, CROW, f([0, 0.26, 0.1]), 7, 5);
  sc.cone(0.028, 0.11, TINTS.stoneLight, f([0, 0.25, 0.2], [Math.PI / 2 + 0.2, 0, 0]), 4);
  sc.box(0.09, 0.02, 0.2, CROW, f([0, 0.1, -0.2], [0.45, 0, 0]));
  sc.box(0.015, 0.09, 0.015, TINTS.stone, f([-0.035, 0.04, 0]));
  sc.box(0.015, 0.09, 0.015, TINTS.stone, f([0.035, 0.04, 0]));
}
