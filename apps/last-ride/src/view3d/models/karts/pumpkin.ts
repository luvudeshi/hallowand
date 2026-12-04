// Gourdon: a pumpkin-headed fellow riding in a pumpkin carriage. The carriage is one huge
// jack-o'-lantern with a carved face glowing at the back and the front, on tall thin wheels.

import type { Vector3 } from 'three';
import { Sculpt } from '../kit';
import type { V3 } from '../kit';
import { ACCENTS, TINTS, TOKENS, mix } from '../palette';
import { arm, axles, spokeWheel, tailLights } from './parts';
import type { KartSpec } from './rig';

type Outline = ReadonlyArray<readonly [number, number]>;

const EYE: Outline = [
  [-0.1, -0.06],
  [0.1, -0.02],
  [0.03, 0.12],
];
const NOSE: Outline = [
  [-0.05, -0.04],
  [0.05, -0.04],
  [0, 0.05],
];
const GRIN: Outline = [
  [-0.34, 0.08],
  [-0.24, 0.0],
  [-0.17, 0.06],
  [-0.09, -0.05],
  [0, 0.03],
  [0.09, -0.05],
  [0.17, 0.06],
  [0.24, 0.0],
  [0.34, 0.08],
  [0.26, -0.1],
  [0.14, -0.17],
  [0.05, -0.12],
  [-0.05, -0.19],
  [-0.14, -0.13],
  [-0.26, -0.1],
];

/** A lobed pumpkin body: a ball squashed a little, with `lobes` soft ridges. */
function gourd(s: Sculpt, at: V3, r: number, squash: number, lobes: number, depth: number, tint: readonly [number, number]): void {
  s.ball(
    r,
    tint,
    {
      p: at,
      s: [1, squash, 1],
      warp: (v: Vector3) => {
        const k = 1 + Math.cos(Math.atan2(v.z, v.x) * lobes) * depth * (1 - Math.abs(v.y / r) ** 3);
        v.x *= k;
        v.z *= k;
      },
    },
    lobes * 3,
    12,
  );
}

/** A carved face pressed onto a `gourd` with the same numbers. `facing` is 1 for +Z, -1 for -Z. */
function face(
  glow: Sculpt,
  at: V3,
  r: number,
  squash: number,
  lobes: number,
  depth: number,
  facing: 1 | -1,
  size: number,
): void {
  const press = (dx: number, dy: number) => (v: Vector3): void => {
    const x = v.x * size + dx;
    const y = v.y * size + dy;
    const flat = Math.sqrt(Math.max(0.0004, r * r - (y / squash) ** 2));
    const guess = Math.sqrt(Math.max(0, flat * flat - x * x));
    const ridge = 1 + Math.cos(Math.atan2(facing * guess, facing * x) * lobes) * depth * (1 - Math.abs(y / squash / r) ** 3);
    const surface = Math.sqrt(Math.max(0.0004, (flat * ridge) ** 2 - x * x));
    // Turned half way round for the back, so the shape is never mirrored inside out.
    v.x = facing * x;
    v.y = y;
    v.z = facing * (surface + 0.012 + v.z);
  };
  for (const side of [-1, 1] as const) {
    const eye: Outline = side === 1 ? EYE : EYE.map(([x, y]) => [-x, y] as const).reverse();
    glow.prism(eye, 0.05, 0xffffff, { p: at, warp: press(side * r * 0.36, r * 0.2) });
  }
  glow.prism(NOSE, 0.05, 0xffffff, { p: at, warp: press(0, r * 0.02) });
  glow.prism(GRIN, 0.05, 0xffffff, { p: at, warp: press(0, -r * 0.3) });
}

export function pumpkinKart(): KartSpec {
  const accent = ACCENTS.pumpkin;
  const body = new Sculpt();
  const glow = new Sculpt();
  const brakes = new Sculpt();
  const rim = [TINTS.iron, TINTS.mossLight] as const;
  const front = { sculpt: spokeWheel(0.3, 0.1, rim, TINTS.straw, 8, 0.028), r: 0.3, x: 0.7, z: 0.84 };
  const rear = { sculpt: spokeWheel(0.44, 0.11, rim, TINTS.straw, 10, 0.03), r: 0.44, x: 0.71, z: -0.66 };
  axles(body, front, rear, TINTS.moss);
  const centre: V3 = [0, 0.82, -0.12];
  const r = 0.66;
  const squash = 0.86;

  // The carriage body and the dark opening the rider sits in.
  gourd(body, centre, r, squash, 9, 0.07, [TINTS.pumpkinDark, mix(TINTS.pumpkin, TOKENS.ember, 0.5)]);
  body.cyl(0.36, 0.4, 0.06, mix(TINTS.pumpkinDark, TOKENS.ink, 0.5), { p: [0, centre[1] + r * squash - 0.04, centre[2]] }, 14);
  face(glow, centre, r, squash, 9, 0.07, -1, 1.25);
  face(glow, centre, r, squash, 9, 0.07, 1, 1.0);

  // Vines: springs from axle to axle, and two curls at the back.
  for (const side of [-1, 1]) {
    body.tube(
      [
        [side * 0.5, 0.32, 0.86],
        [side * 0.56, 0.2, 0.3],
        [side * 0.58, 0.26, -0.3],
        [side * 0.52, 0.46, -0.62],
      ],
      0.04,
      [TINTS.moss, TINTS.mossLight],
      undefined,
      6,
      9,
    );
    body.tube(
      [
        [side * 0.3, 1.26, -0.5],
        [side * 0.44, 1.42, -0.7],
        [side * 0.52, 1.3, -0.86],
        [side * 0.44, 1.18, -0.82],
        [side * 0.42, 1.26, -0.74],
      ],
      (t) => 0.04 - t * 0.02,
      TINTS.mossLight,
      undefined,
      5,
      12,
    );
  }
  // A coachman's footboard and two small lit pumpkins for headlights.
  body.rbox(0.7, 0.07, 0.36, 0.03, TINTS.wood, { p: [0, 0.36, 0.78] });
  for (const side of [-1, 1] as const) {
    const lamp: V3 = [side * 0.3, 0.52, 0.86];
    gourd(body, lamp, 0.13, 0.85, 6, 0.08, [TINTS.pumpkinDark, TINTS.pumpkin]);
    body.cyl(0.015, 0.025, 0.07, TINTS.mossLight, { p: [lamp[0], lamp[1] + 0.13, lamp[2]] }, 5);
    face(glow, lamp, 0.13, 0.85, 6, 0.08, 1, 0.34);
  }
  tailLights({ body, brakes }, [
    [0.42, 0.48, -0.56],
    [-0.42, 0.48, -0.56],
  ]);
  const exhausts: V3[] = [];
  for (const side of [-1, 1]) {
    body.cyl(0.06, 0.05, 0.3, TINTS.moss, { p: [side * 0.22, 0.24, -0.66], r: [Math.PI / 2, 0, 0] }, 7);
    exhausts.push([side * 0.22, 0.24, -0.82]);
  }

  // Gourdon: a mossy coat with a leaf collar, and a pumpkin for a head with a bent stem.
  const rider = new Sculpt();
  const riderGlow = new Sculpt();
  const cz = centre[2];
  const head: V3 = [0, 1.6, cz];
  rider.lathe(
    [
      [0.3, 1.12],
      [0.27, 1.26],
      [0.17, 1.38],
      [0.09, 1.42],
    ],
    [mix(TOKENS.ink2, TINTS.moss, 0.5), TINTS.moss],
    { p: [0, 0, cz] },
    12,
  );
  rider.torus(0.17, 0.055, TINTS.mossLight, { p: [0, 1.39, cz], flat: true }, 7, 4);
  gourd(rider, head, 0.235, 0.9, 8, 0.07, [TINTS.pumpkinDark, mix(TINTS.pumpkin, TOKENS.ember, 0.6)]);
  face(riderGlow, head, 0.235, 0.9, 8, 0.07, 1, 0.52);
  rider.tube(
    [
      [0, 1.79, cz],
      [0.01, 1.84, cz - 0.01],
      [0.07, 1.865, cz - 0.05],
    ],
    (t) => 0.045 - t * 0.02,
    [TINTS.moss, TINTS.mossLight],
    undefined,
    6,
  );
  arm(rider, [0.22, 1.3, cz], [0.42, 1.24, cz + 0.16], [0.34, 1.36, cz + 0.34], TINTS.moss, TINTS.mossLight, 0.05);
  arm(rider, [-0.22, 1.3, cz], [-0.42, 1.24, cz + 0.16], [-0.34, 1.36, cz + 0.34], TINTS.moss, TINTS.mossLight, 0.05);

  return {
    body,
    glows: [{ sculpt: glow, color: accent, strength: 3 }],
    rider,
    riderGlows: [{ sculpt: riderGlow, color: accent, strength: 3 }],
    seat: [0, 1.12, cz],
    front,
    rear,
    brakes,
    exhausts,
    flame: TOKENS.spectral,
  };
}
