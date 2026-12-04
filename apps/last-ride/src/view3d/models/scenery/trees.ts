// Dead trees, 5 to 7 m tall, with no leaves. Every limb is a tapered tube along a bent path.
// The four trunks differ: forked, hooked over, fat and hollow, and a thin one with one long crook.

import { Sculpt, seeded } from '../kit';
import type { Tint, V3 } from '../kit';
import { TINTS, TOKENS, mix } from '../palette';
import { crow, frame, mound } from './shared';
import type { Built } from './shared';

const BARK: Tint = [TINTS.woodDark, mix(TINTS.wood, TOKENS.boneDim, 0.32)];
const HOLLOW = TOKENS.ink;

type Path = V3[];

/**
 * Points along a limb. `pitch` is the angle from straight up, `yaw` turns it round the trunk
 * (0 points to +X). The limb bends by `curlYaw` and `curlPitch` over its length.
 */
function limbPath(
  from: V3,
  yaw: number,
  pitch: number,
  length: number,
  curlYaw: number,
  curlPitch: number,
  steps: number,
): Path {
  const out: Path = [from];
  let [x, y, z] = from;
  const step = length / steps;
  for (let i = 0; i < steps; i += 1) {
    const k = (i + 0.5) / steps;
    const p = pitch + curlPitch * k;
    const w = yaw + curlYaw * k;
    x += Math.sin(p) * Math.cos(w) * step;
    y += Math.cos(p) * step;
    z += Math.sin(p) * Math.sin(w) * step;
    out.push([x, y, z]);
  }
  return out;
}

function grow(
  sc: Sculpt,
  from: V3,
  yaw: number,
  pitch: number,
  length: number,
  r0: number,
  r1: number,
  curlYaw = 0,
  curlPitch = 0,
  sides = 5,
  steps = 3,
): Path {
  const path = limbPath(from, yaw, pitch, length, curlYaw, curlPitch, steps);
  sc.tube(path, (t) => r0 + (r1 - r0) * t, BARK, undefined, sides, steps * 2);
  return path;
}

/** A trunk: like a limb, but it flares out where it meets the ground. */
function trunk(
  sc: Sculpt,
  yaw: number,
  pitch: number,
  length: number,
  r0: number,
  r1: number,
  curlPitch: number,
  steps = 4,
): Path {
  const path = limbPath([0, 0, 0], yaw, pitch, length, 0, curlPitch, steps);
  sc.tube(path, (t) => r0 + (r1 - r0) * t + r0 * 0.5 * Math.exp(-t * 9), BARK, undefined, 7, steps * 2);
  return path;
}

function at(path: Path, i: number): V3 {
  return path[Math.max(0, Math.min(path.length - 1, i))] as V3;
}

function tip(path: Path): V3 {
  return path[path.length - 1] as V3;
}

function twigs(
  sc: Sculpt,
  from: V3,
  yaw: number,
  pitch: number,
  rnd: () => number,
  count: number,
  length: number,
  r0: number,
): void {
  for (let i = 0; i < count; i += 1) {
    grow(
      sc,
      from,
      yaw + (i - (count - 1) / 2) * 1.0 + (rnd() - 0.5) * 0.4,
      pitch + (rnd() - 0.5) * 0.5,
      length * (0.7 + rnd() * 0.5),
      r0,
      0.028,
      (rnd() - 0.5) * 0.9,
      (rnd() - 0.5) * 0.9,
      4,
      2,
    );
  }
}

function roots(sc: Sculpt, count: number, r: number, reach: number, rnd: () => number): void {
  for (let i = 0; i < count; i += 1) {
    const a = (i / count) * Math.PI * 2 + rnd() * 0.7;
    const far = reach * (0.8 + rnd() * 0.4);
    sc.tube(
      [
        [Math.cos(a) * r * 0.5, 0.5, Math.sin(a) * r * 0.5],
        [Math.cos(a) * (r + far * 0.4), 0.2, Math.sin(a) * (r + far * 0.4)],
        [Math.cos(a) * (r + far), 0.02, Math.sin(a) * (r + far)],
      ],
      (t) => r * 0.45 * (1 - t) + 0.04,
      BARK,
      undefined,
      5,
      4,
    );
  }
}

export function deadTree(variant: number): Built {
  const sc = new Sculpt();
  const rnd = seeded(7300 + variant);
  if (variant === 0) {
    // A trunk that splits into two great limbs.
    const body = trunk(sc, 0.4, 0.06, 2.7, 0.3, 0.2, 0.05);
    roots(sc, 4, 0.3, 0.55, rnd);
    const fork = tip(body);
    const left = grow(sc, fork, Math.PI - 0.2, 0.62, 2.7, 0.19, 0.07, 0.3, -0.5, 6);
    const right = grow(sc, fork, 0.25, 0.7, 2.4, 0.17, 0.07, -0.4, -0.62, 6);
    const l1 = grow(sc, at(left, 1), Math.PI + 0.9, 1.1, 1.5, 0.09, 0.035, 0.3, -0.6);
    const l2 = grow(sc, at(left, 2), Math.PI - 1.2, 0.9, 1.3, 0.08, 0.035, -0.4, -0.5);
    const r1 = grow(sc, at(right, 1), -0.9, 1.15, 1.6, 0.09, 0.035, 0.4, -0.5);
    const r2 = grow(sc, at(right, 2), 1.2, 0.8, 1.2, 0.08, 0.035, 0.2, -0.4);
    twigs(sc, tip(left), Math.PI, 0.3, rnd, 2, 0.9, 0.06);
    twigs(sc, tip(right), 0.2, 0.25, rnd, 2, 0.9, 0.06);
    twigs(sc, tip(l1), Math.PI + 1, 0.6, rnd, 1, 0.7, 0.04);
    twigs(sc, tip(l2), Math.PI - 1.2, 0.5, rnd, 1, 0.7, 0.04);
    twigs(sc, tip(r1), -0.9, 0.7, rnd, 1, 0.7, 0.04);
    twigs(sc, tip(r2), 1.2, 0.4, rnd, 1, 0.6, 0.04);
  } else if (variant === 1) {
    // The whole tree bends over to one side and ends in a hook with hanging fingers.
    const body = trunk(sc, 0, 0.06, 4.5, 0.28, 0.17, 0.34);
    roots(sc, 4, 0.28, 0.5, rnd);
    const hook = grow(sc, tip(body), 0, 0.45, 2.3, 0.17, 0.05, 0.1, 1.95, 6, 4);
    grow(sc, at(hook, 2), 0.5, 2.3, 0.9, 0.05, 0.028, 0.2, 0.5, 4, 2);
    grow(sc, at(hook, 3), -0.6, 2.5, 0.8, 0.05, 0.028, -0.2, 0.4, 4, 2);
    grow(sc, tip(hook), 0.2, 2.7, 0.6, 0.045, 0.028, 0, 0.3, 4, 2);
    const back = grow(sc, at(body, 2), Math.PI + 0.3, 0.95, 1.9, 0.12, 0.045, -0.3, -0.6);
    const back2 = grow(sc, at(body, 3), Math.PI - 0.5, 0.7, 1.7, 0.1, 0.04, 0.4, -0.5);
    grow(sc, at(body, 4), 1.4, 0.5, 1.5, 0.09, 0.035, 0.2, -0.3);
    twigs(sc, tip(back), Math.PI + 0.2, 0.4, rnd, 2, 0.8, 0.045);
    twigs(sc, tip(back2), Math.PI - 0.5, 0.3, rnd, 2, 0.8, 0.04);
    twigs(sc, at(back, 2), Math.PI + 1.4, 1.0, rnd, 1, 0.7, 0.04);
  } else if (variant === 2) {
    // A fat hollow trunk with a knot hole, a splintered top and two raised arms.
    const body = trunk(sc, 0.3, 0.04, 2.9, 0.44, 0.31, 0.02);
    roots(sc, 4, 0.44, 0.6, rnd);
    sc.ball(0.2, HOLLOW, { p: [0.04, 1.55, 0.3], s: [1, 1.35, 0.5] }, 8, 6);
    sc.torus(0.22, 0.06, BARK, { p: [0.04, 1.55, 0.34], r: [Math.PI / 2, 0, 0], s: [1, 0.6, 1.35] }, 10, 4);
    const top = tip(body);
    for (let i = 0; i < 5; i += 1) {
      const a = (i / 5) * Math.PI * 2 + 0.3;
      const h = 0.35 + rnd() * 0.55;
      sc.cone(0.14, h, BARK, { p: [top[0] + Math.cos(a) * 0.2, top[1] + h / 2 - 0.08, top[2] + Math.sin(a) * 0.2], flat: true }, 5);
    }
    const armA = grow(sc, at(body, 2), Math.PI - 0.3, 1.2, 2.5, 0.17, 0.06, 0.2, -0.95, 6, 4);
    const armB = grow(sc, at(body, 3), 0.35, 1.05, 2.9, 0.16, 0.06, -0.3, -0.85, 6, 4);
    const spire = grow(sc, at(body, 3), 2.0, 0.35, 2.9, 0.13, 0.04, 0.4, -0.2, 5, 4);
    twigs(sc, tip(armA), Math.PI - 0.3, 0.3, rnd, 2, 0.9, 0.05);
    twigs(sc, tip(armB), 0.3, 0.25, rnd, 2, 0.9, 0.05);
    twigs(sc, at(spire, 3), 2.2, 0.8, rnd, 1, 0.8, 0.04);
    grow(sc, at(armB, 2), 1.5, 0.9, 1.1, 0.07, 0.03, 0.3, -0.5, 4, 2);
  } else {
    // A thin leaning trunk with one long drooping crook, a spire above it and a crow.
    const body = trunk(sc, Math.PI, 0.13, 4.7, 0.21, 0.12, -0.14);
    roots(sc, 3, 0.21, 0.45, rnd);
    const crook = grow(sc, at(body, 3), 0, 1.3, 2.6, 0.11, 0.045, 0.15, 0.4, 5, 4);
    const spire = grow(sc, tip(body), Math.PI + 0.5, 0.12, 1.9, 0.12, 0.035, 0.3, 0.25, 5, 3);
    grow(sc, at(crook, 2), 0.4, 0.5, 0.9, 0.05, 0.028, 0.3, -0.3, 4, 2);
    grow(sc, at(crook, 3), -0.5, 2.2, 0.7, 0.045, 0.028, 0, 0.4, 4, 2);
    grow(sc, tip(crook), 0.3, 1.9, 0.7, 0.045, 0.028, 0.2, 0.5, 4, 2);
    twigs(sc, at(spire, 2), Math.PI, 0.9, rnd, 2, 0.8, 0.04);
    // A stub where a low branch broke off.
    grow(sc, at(body, 1), Math.PI + 1.3, 1.1, 0.55, 0.1, 0.07, 0, -0.2, 5, 2);
    grow(sc, at(body, 2), 2.2, 0.9, 1.4, 0.08, 0.03, 0.4, -0.5, 4, 3);
    const perch = at(crook, 2);
    crow(sc, frame([perch[0] - 0.25, perch[1] + 0.08, perch[2]], [0, 0.9, 0], 1.25));
  }
  mound(sc, 0.9, 0.1);
  return { solid: sc, glows: [], light: null };
}
