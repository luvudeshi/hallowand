// The player: a friendly round ghost with an ember scarf, in a coffin-shaped kart with a
// cross on the lid, two lantern headlights and an ember lantern on a whip aerial.

import { Sculpt } from '../kit';
import { ACCENTS, TINTS, TOKENS, mix } from '../palette';
import { arm, axles, exhaustPipes, grow, lantern, slab, steering, tailLights, tyreWheel } from './parts';
import type { KartSpec } from './rig';

// The coffin seen from above, as [x, z]: head end forward, wide shoulders, narrow foot end at the back.
const COFFIN: ReadonlyArray<readonly [number, number]> = [
  [-0.26, 1.12],
  [-0.5, 0.5],
  [-0.34, -1.08],
  [0.34, -1.08],
  [0.5, 0.5],
  [0.26, 1.12],
];

export function ghostKart(): KartSpec {
  const accent = ACCENTS.player;
  const body = new Sculpt();
  const glow = new Sculpt();
  const brakes = new Sculpt();
  const front = { sculpt: tyreWheel(0.28, 0.24, TINTS.ironLight, accent), r: 0.28, x: 0.64, z: 0.76 };
  const rear = { sculpt: tyreWheel(0.34, 0.28, TINTS.ironLight, accent), r: 0.34, x: 0.66, z: -0.72 };
  axles(body, front, rear);

  // The coffin: a dark hull, a paler rim, a lid in two halves with the cockpit between.
  slab(body, COFFIN, 0.24, 0.36, TINTS.wood, 0.05);
  slab(body, grow(COFFIN, 1.03, 1.01), 0.57, 0.06, TINTS.woodLight, 0.02);
  slab(body, grow(COFFIN, 0.8, 0.9), 0.6, 0.05, TOKENS.ink2, 0.01);
  const lid: ReadonlyArray<readonly [number, number]> = [
    [-0.2, 1.04],
    [-0.4, 0.5],
    [-0.37, 0.3],
    [0.37, 0.3],
    [0.4, 0.5],
    [0.2, 1.04],
  ];
  slab(body, lid, 0.62, 0.08, mix(TINTS.wood, TINTS.woodLight, 0.45), 0.03);
  const deck: ReadonlyArray<readonly [number, number]> = [
    [-0.38, -0.5],
    [-0.31, -1.02],
    [0.31, -1.02],
    [0.38, -0.5],
  ];
  slab(body, deck, 0.62, 0.08, mix(TINTS.wood, TINTS.woodLight, 0.45), 0.03);
  // The cross on the lid, and a small one on the foot end for whoever is behind.
  const brass = mix(accent, TOKENS.bone, 0.35);
  body.rbox(0.09, 0.04, 0.56, 0.015, brass, { p: [0, 0.715, 0.64] });
  body.rbox(0.34, 0.04, 0.09, 0.015, brass, { p: [0, 0.715, 0.76] });
  body.rbox(0.07, 0.24, 0.03, 0.01, brass, { p: [0, 0.42, -1.135] });
  body.rbox(0.2, 0.06, 0.03, 0.01, brass, { p: [0, 0.47, -1.135] });
  // Plank lines and brass handles along the sides.
  for (const side of [-1, 1]) {
    body.rbox(0.04, 0.05, 0.42, 0.015, brass, { p: [side * 0.5, 0.44, -0.2], r: [0, side * 0.1, 0] });
    body.box(0.03, 0.09, 0.03, TINTS.iron, { p: [side * 0.485, 0.44, -0.02] });
    body.box(0.03, 0.09, 0.03, TINTS.iron, { p: [side * 0.445, 0.44, -0.38] });
  }
  // A padded seat back and a bone bumper.
  body.rbox(0.56, 0.42, 0.1, 0.05, TINTS.cloth, { p: [0, 0.84, -0.56], r: [-0.14, 0, 0] });
  body.rbox(0.62, 0.09, 0.09, 0.04, TINTS.boneShade, { p: [0, 0.3, 1.18] });
  body.ball(0.07, TINTS.boneShade, { p: [0.33, 0.3, 1.18] }, 7, 5);
  body.ball(0.07, TINTS.boneShade, { p: [-0.33, 0.3, 1.18] }, 7, 5);
  steering(body, [0, 0.95, 0.24], TINTS.ironLight);

  // Lantern headlights on curled iron brackets.
  for (const side of [-1, 1]) {
    body.tube(
      [
        [side * 0.36, 0.58, 0.72],
        [side * 0.44, 0.74, 0.8],
        [side * 0.43, 0.9, 0.9],
        [side * 0.4, 0.93, 0.96],
      ],
      0.022,
      TINTS.iron,
      undefined,
      5,
    );
    lantern(body, glow, [side * 0.4, 0.78, 0.97], 0.17);
  }
  // The whip aerial with its ember lantern, so the kart can be found in the fog.
  body.tube(
    [
      [-0.3, 0.66, -0.96],
      [-0.33, 1.2, -1.02],
      [-0.4, 1.62, -1.14],
      [-0.5, 1.86, -1.26],
    ],
    0.016,
    TINTS.stone,
    undefined,
    4,
  );
  glow.ball(0.075, 0xffffff, { p: [-0.5, 1.84, -1.26], s: [1, 1.2, 1] }, 8, 6);

  tailLights({ body, brakes }, [
    [0.22, 0.36, -1.13],
    [-0.22, 0.36, -1.13],
  ]);
  const exhausts = exhaustPipes(body, [
    [0.2, 0.2, -1.1],
    [-0.2, 0.2, -1.1],
  ]);

  // The ghost: a sheet with a wavy hem, small arms, a curl on top and a kind face.
  const rider = new Sculpt();
  const riderGlow = new Sculpt();
  const cz = -0.14;
  rider.lathe(
    [
      [0.42, 0.6],
      [0.38, 0.7],
      [0.33, 0.9],
      [0.31, 1.1],
      [0.33, 1.3],
      [0.345, 1.44],
      [0.32, 1.57],
      [0.25, 1.67],
      [0.13, 1.73],
      [0, 1.745],
    ],
    [TINTS.boneShade, TOKENS.bone],
    {
      p: [0, 0, cz],
      warp: (v) => {
        if (v.y < 0.86) {
          const k = (0.86 - v.y) / 0.26;
          const wave = 1 + Math.cos(Math.atan2(v.z, v.x) * 7) * 0.13 * k;
          v.x *= wave;
          v.z *= wave;
          v.y += Math.cos(Math.atan2(v.z, v.x) * 7) * 0.04 * k;
        }
      },
    },
    21,
  );
  rider.tube(
    [
      [0, 1.72, cz],
      [0.01, 1.8, cz - 0.04],
      [0.08, 1.85, cz - 0.12],
      [0.17, 1.82, cz - 0.17],
    ],
    (t) => 0.075 * (1 - t) + 0.02,
    TOKENS.bone,
    undefined,
    6,
  );
  arm(rider, [0.29, 1.14, cz + 0.05], [0.3, 1.0, 0.14], [0.14, 0.97, 0.26], TOKENS.bone, TOKENS.bone, 0.085);
  arm(rider, [-0.29, 1.14, cz + 0.05], [-0.3, 1.0, 0.14], [-0.14, 0.97, 0.26], TOKENS.bone, TOKENS.bone, 0.085);
  // Face: two tall dark eyes, a blush and a small smile.
  for (const side of [-1, 1]) {
    rider.ball(0.06, TOKENS.ink, { p: [side * 0.12, 1.47, cz + 0.315], s: [1, 1.5, 0.5] }, 8, 6);
    rider.ball(0.018, TOKENS.bone, { p: [side * 0.12 + 0.02, 1.51, cz + 0.345] }, 5, 4);
    rider.ball(0.055, mix(TOKENS.bone, TOKENS.ember, 0.45), { p: [side * 0.22, 1.36, cz + 0.265], s: [1, 0.6, 0.4] }, 7, 5);
  }
  rider.tube(
    [
      [-0.07, 1.345, cz + 0.325],
      [0, 1.315, cz + 0.34],
      [0.07, 1.345, cz + 0.325],
    ],
    0.014,
    TOKENS.ink,
    undefined,
    4,
  );
  // The ember scarf, with two tails streaming back.
  rider.torus(0.325, 0.065, accent, { p: [0, 1.16, cz], s: [1, 1.1, 1] }, 16, 6);
  rider.ball(0.085, TOKENS.emberDeep, { p: [0.2, 1.16, cz - 0.3] }, 7, 5);
  rider.tube(
    [
      [0.2, 1.16, cz - 0.3],
      [0.3, 1.24, cz - 0.56],
      [0.26, 1.14, cz - 0.82],
      [0.36, 1.2, cz - 1.04],
    ],
    (t) => 0.06 - t * 0.02,
    accent,
    { s: [1, 1, 1] },
    4,
  );
  rider.tube(
    [
      [0.2, 1.14, cz - 0.3],
      [0.12, 1.04, cz - 0.52],
      [0.2, 0.98, cz - 0.74],
      [0.12, 1.02, cz - 0.9],
    ],
    (t) => 0.055 - t * 0.02,
    TOKENS.emberDeep,
    undefined,
    4,
  );

  return {
    body,
    glows: [{ sculpt: glow, color: accent, strength: 2.4 }],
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
