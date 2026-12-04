// Rattle: a skeleton on a kart made of bones. Two thigh bones are the frame, a ribcage is the
// bonnet, a skull is the nose, and two tall ribs curve up behind the rider like a cage.

import { Sculpt } from '../kit';
import type { V3 } from '../kit';
import { ACCENTS, TINTS, TOKENS } from '../palette';
import { axles, spokeWheel, tailLights } from './parts';
import type { KartSpec } from './rig';

const QUARTER = Math.PI / 2;
const BONE = [TINTS.boneShade, TOKENS.bone] as const;

/** A long bone from `a` to `b` with two knuckles at each end. */
function bone(s: Sculpt, a: V3, b: V3, thick: number): void {
  s.tube([a, b], thick, TOKENS.bone, undefined, 6, 2);
  for (const end of [a, b]) {
    s.ball(thick * 1.5, BONE, { p: [end[0], end[1] + thick * 0.8, end[2]] }, 6, 4);
    s.ball(thick * 1.5, BONE, { p: [end[0], end[1] - thick * 0.8, end[2]] }, 6, 4);
  }
}

/** A skull facing +Z (or -Z when `back`), with dark sockets. Returns where the eyes are. */
function skull(s: Sculpt, at: V3, r: number, back = false): V3[] {
  const f = back ? -1 : 1;
  const [x, y, z] = at;
  s.ball(r, BONE, { p: [x, y, z], s: [1, 1.02, 1.1] }, 12, 8);
  s.rbox(r * 1.1, r * 0.55, r * 0.9, r * 0.14, TINTS.boneShade, { p: [x, y - r * 0.82, z + f * r * 0.34] });
  const eyes: V3[] = [];
  for (const side of [-1, 1]) {
    s.ball(r * 0.3, TOKENS.ink, { p: [x + side * r * 0.4, y + r * 0.02, z + f * r * 0.88], s: [1, 1.15, 0.5] }, 7, 5);
    eyes.push([x + side * r * 0.4, y + r * 0.02, z + f * r * 0.96]);
  }
  s.cone(r * 0.13, r * 0.24, TOKENS.ink, { p: [x, y - r * 0.36, z + f * r * 1.04] }, 4);
  for (let i = -2; i <= 2; i += 1) {
    s.box(r * 0.03, r * 0.32, r * 0.04, TOKENS.ink, { p: [x + i * r * 0.2, y - r * 0.86, z + f * r * 0.8] });
  }
  return eyes;
}

export function skeletonKart(): KartSpec {
  const accent = ACCENTS.skeleton;
  const body = new Sculpt();
  const glow = new Sculpt();
  const brakes = new Sculpt();
  const tyre = [TOKENS.ink, TINTS.rubber] as const;
  const front = { sculpt: spokeWheel(0.28, 0.16, tyre, TOKENS.bone, 6, 0.04), r: 0.28, x: 0.64, z: 0.74 };
  const rear = { sculpt: spokeWheel(0.36, 0.2, tyre, TOKENS.bone, 6, 0.045), r: 0.36, x: 0.66, z: -0.72 };
  axles(body, front, rear, TOKENS.bone);

  // Two thigh bones for the frame and a spine down the middle.
  for (const side of [-1, 1]) bone(body, [side * 0.4, 0.34, -1.0], [side * 0.36, 0.36, 1.0], 0.07);
  body.rbox(0.62, 0.07, 1.5, 0.03, TOKENS.ink3, { p: [0, 0.3, -0.1] });
  for (let i = 0; i < 10; i += 1) {
    body.cyl(0.08, 0.08, 0.13, i % 2 === 0 ? TOKENS.bone : TINTS.boneShade, { p: [0, 0.38, -0.95 + i * 0.2], r: [QUARTER, 0, 0] }, 7);
  }
  // The ribcage bonnet: hoops that get smaller towards the nose.
  for (let i = 0; i < 5; i += 1) {
    const z = 0.2 + i * 0.15;
    const r = 0.38 - i * 0.035;
    body.torus(r, 0.035, BONE, { p: [0, 0.36, z], r: [-QUARTER, 0, 0], s: [1, 1, 0.85] }, 10, 5, Math.PI);
  }
  // The skull on the nose, with pale glowing sockets.
  for (const eye of skull(body, [0, 0.56, 1.02], 0.25)) glow.ball(0.045, 0xffffff, { p: eye }, 6, 4);
  // Handlebars made of one bone.
  body.tube(
    [
      [0, 0.4, 0.5],
      [0, 0.9, 0.24],
    ],
    0.03,
    TOKENS.bone,
    undefined,
    5,
  );
  bone(body, [-0.3, 0.92, 0.22], [0.3, 0.92, 0.22], 0.03);

  // Two tall ribs behind the rider, and a tail of small bones with a skull lantern.
  for (const side of [-1, 1]) {
    body.tube(
      [
        [side * 0.4, 0.4, -0.92],
        [side * 0.56, 0.9, -1.06],
        [side * 0.5, 1.36, -1.04],
        [side * 0.28, 1.64, -0.9],
      ],
      (t) => 0.065 * (1 - t) + 0.02,
      BONE,
      undefined,
      6,
      10,
    );
  }
  body.tube(
    [
      [0, 0.4, -0.95],
      [0, 0.56, -1.14],
      [0, 0.82, -1.16],
    ],
    0.04,
    TOKENS.bone,
    undefined,
    5,
  );
  for (const eye of skull(body, [0, 0.96, -1.12], 0.15, true)) glow.ball(0.03, 0xffffff, { p: eye }, 6, 4);

  tailLights({ body, brakes }, [
    [0.4, 0.34, -1.1],
    [-0.4, 0.34, -1.1],
  ]);
  const exhausts: V3[] = [];
  for (const side of [-1, 1]) {
    body.tube(
      [
        [side * 0.2, 0.26, -0.7],
        [side * 0.2, 0.25, -1.08],
      ],
      (t) => 0.05 + t * 0.02,
      TINTS.boneShade,
      undefined,
      6,
      2,
    );
    exhausts.push([side * 0.2, 0.25, -1.1]);
  }

  // Rattle himself: hips, spine, hoops for ribs, a grinning skull and thin arms.
  const rider = new Sculpt();
  const riderGlow = new Sculpt();
  const cz = -0.2;
  rider.rbox(0.34, 0.14, 0.2, 0.05, BONE, { p: [0, 0.66, cz] });
  rider.tube(
    [
      [0, 0.66, cz - 0.04],
      [0, 1.0, cz - 0.09],
      [0, 1.34, cz - 0.02],
    ],
    0.035,
    TOKENS.bone,
    undefined,
    5,
  );
  for (let i = 0; i < 5; i += 1) {
    rider.cyl(0.06, 0.06, 0.035, TINTS.boneShade, { p: [0, 0.74 + i * 0.065, cz - 0.07] }, 6);
  }
  const hoops = [0.19, 0.22, 0.23, 0.21, 0.17];
  hoops.forEach((r, i) => {
    rider.torus(r, 0.026, BONE, { p: [0, 0.95 + i * 0.075, cz + 0.06], s: [1, 1, 0.72], r: [0.1, 0, 0] }, 12, 5);
  });
  rider.rbox(0.07, 0.3, 0.05, 0.02, TINTS.boneShade, { p: [0, 1.1, cz + 0.2] });
  bone(rider, [-0.29, 1.3, cz], [0.29, 1.3, cz], 0.028);
  for (const side of [-1, 1]) {
    rider.tube(
      [
        [side * 0.29, 1.3, cz],
        [side * 0.37, 1.04, cz + 0.12],
      ],
      0.03,
      TOKENS.bone,
      undefined,
      5,
      2,
    );
    rider.ball(0.045, TINTS.boneShade, { p: [side * 0.37, 1.04, cz + 0.12] }, 6, 4);
    rider.tube(
      [
        [side * 0.37, 1.04, cz + 0.12],
        [side * 0.3, 0.94, 0.2],
      ],
      0.026,
      TOKENS.bone,
      undefined,
      5,
      2,
    );
    rider.ball(0.05, TOKENS.bone, { p: [side * 0.3, 0.94, 0.2] }, 6, 4);
    // Legs: knees up, feet on the frame.
    rider.tube(
      [
        [side * 0.13, 0.66, cz],
        [side * 0.22, 0.76, 0.16],
        [side * 0.22, 0.44, 0.42],
      ],
      0.032,
      TOKENS.bone,
      undefined,
      5,
    );
    rider.ball(0.05, TINTS.boneShade, { p: [side * 0.22, 0.76, 0.16] }, 6, 4);
  }
  for (const eye of skull(rider, [0, 1.54, cz + 0.02], 0.19)) riderGlow.ball(0.022, 0xffffff, { p: eye }, 5, 4);

  return {
    body,
    glows: [{ sculpt: glow, color: accent, strength: 2.6 }],
    rider,
    riderGlows: [{ sculpt: riderGlow, color: accent }],
    seat: [0, 0.62, cz],
    front,
    rear,
    brakes,
    exhausts,
    flame: TOKENS.spectral,
  };
}
