// Granny Hex: a small witch peering over the rim of a cauldron on wheels. The brew glows
// spectral green, two brooms are strapped on as rockets, and a black cat rides on the back rim.

import { Sculpt } from '../kit';
import { ACCENTS, TINTS, TOKENS, mix } from '../palette';
import { axles, lantern, spokeWheel, tailLights } from './parts';
import type { KartSpec } from './rig';

const QUARTER = Math.PI / 2;

export function witchKart(): KartSpec {
  const accent = ACCENTS.witch;
  const body = new Sculpt();
  const glow = new Sculpt();
  const brakes = new Sculpt();
  const rim = [TOKENS.ink, TINTS.ironLight] as const;
  const front = { sculpt: spokeWheel(0.26, 0.12, rim, TINTS.woodLight, 6, 0.03), r: 0.26, x: 0.62, z: 0.82 };
  const rear = { sculpt: spokeWheel(0.36, 0.14, rim, TINTS.woodLight, 8, 0.035), r: 0.36, x: 0.7, z: -0.5 };
  axles(body, front, rear, TINTS.wood);
  const cz = -0.12;

  // A timber frame under the pot.
  for (const side of [-1, 1]) {
    body.rbox(0.1, 0.1, 1.9, 0.03, TINTS.wood, { p: [side * 0.3, 0.26, 0.12] });
  }
  body.rbox(0.9, 0.1, 0.12, 0.03, TINTS.woodLight, { p: [0, 0.28, 1.04] });
  body.rbox(0.5, 0.06, 0.5, 0.02, TINTS.woodDark, { p: [0, 0.34, 0.78] });

  // The cauldron: a round iron belly with a rolled rim and two ring handles.
  body.lathe(
    [
      [0, 0.2],
      [0.3, 0.2],
      [0.5, 0.27],
      [0.63, 0.43],
      [0.65, 0.6],
      [0.58, 0.76],
      [0.52, 0.83],
      [0.57, 0.87],
      [0.59, 0.91],
      [0.55, 0.935],
      [0.5, 0.9],
      [0.5, 0.8],
    ],
    [TOKENS.ink, mix(TINTS.ironLight, TOKENS.boneDim, 0.12)],
    { p: [0, 0, cz] },
    22,
  );
  for (const side of [-1, 1]) {
    body.torus(0.1, 0.025, TINTS.ironLight, { p: [side * 0.66, 0.66, cz], r: [0, 0, QUARTER] }, 10, 5);
  }
  // Rivets round the belly.
  for (let i = 0; i < 12; i += 1) {
    const a = (i / 12) * Math.PI * 2;
    body.ball(0.03, TINTS.ironLight, { p: [Math.cos(a) * 0.655, 0.6, cz + Math.sin(a) * 0.655] }, 5, 4);
  }
  // The brew, its bubbles and two drips down the back.
  glow.cyl(0.51, 0.51, 0.03, 0xffffff, { p: [0, 0.86, cz] }, 18);
  const bubbles: ReadonlyArray<readonly [number, number, number]> = [
    [0.3, -0.2, 0.09],
    [-0.34, 0.1, 0.07],
    [0.1, -0.4, 0.06],
    [-0.16, -0.36, 0.1],
    [0.36, 0.2, 0.06],
    [-0.3, 0.32, 0.05],
  ];
  for (const [x, z, r] of bubbles) glow.ball(r, 0xffffff, { p: [x, 0.88, cz + z] }, 7, 5);
  glow.tube(
    [
      [0.2, 0.93, cz - 0.52],
      [0.21, 0.9, cz - 0.6],
      [0.22, 0.72, cz - 0.64],
      [0.22, 0.56, cz - 0.64],
    ],
    (t) => 0.035 + t * 0.02,
    0xffffff,
    undefined,
    5,
  );
  glow.tube(
    [
      [-0.3, 0.93, cz - 0.46],
      [-0.32, 0.9, cz - 0.53],
      [-0.33, 0.76, cz - 0.56],
    ],
    (t) => 0.03 + t * 0.02,
    0xffffff,
    undefined,
    5,
  );
  // A spectral lantern on the nose.
  lantern(body, glow, [0, 0.52, 0.98], 0.2);

  // Two brooms strapped along the rim, bristles to the back: the rockets.
  const exhausts: Array<readonly [number, number, number]> = [];
  for (const side of [-1, 1]) {
    const x = side * 0.62;
    body.tube(
      [
        [x, 0.96, 0.62],
        [x, 0.99, -0.2],
        [x, 1.02, -0.92],
      ],
      0.032,
      TINTS.woodLight,
      undefined,
      5,
    );
    body.cone(0.17, 0.46, [TINTS.strawDark, TINTS.straw], { p: [x, 1.02, -1.1], r: [QUARTER, 0, 0], flat: true }, 9);
    body.torus(0.075, 0.03, TOKENS.blood, { p: [x, 1.02, -0.93], r: [QUARTER, 0, 0] }, 8, 4);
    body.rbox(0.05, 0.14, 0.05, 0.01, TINTS.iron, { p: [side * 0.58, 0.93, cz] });
    exhausts.push([x, 1.02, -1.3]);
  }
  tailLights({ body, brakes }, [
    [0.24, 0.42, cz - 0.6],
    [-0.24, 0.42, cz - 0.6],
  ]);

  // The cat on the back rim, looking back with green eyes.
  const cat: readonly [number, number, number] = [-0.26, 0.93, cz - 0.5];
  body.ball(0.1, TOKENS.ink, { p: [cat[0], cat[1] + 0.1, cat[2]], s: [1, 1.25, 1] }, 8, 6);
  body.ball(0.08, TOKENS.ink, { p: [cat[0], cat[1] + 0.3, cat[2] - 0.03] }, 8, 6);
  for (const side of [-1, 1]) {
    body.cone(0.035, 0.08, TOKENS.ink, { p: [cat[0] + side * 0.05, cat[1] + 0.39, cat[2] - 0.03] }, 4);
    glow.ball(0.018, 0xffffff, { p: [cat[0] + side * 0.035, cat[1] + 0.31, cat[2] - 0.105] }, 5, 4);
  }
  body.tube(
    [
      [cat[0] + 0.06, cat[1] + 0.04, cat[2] + 0.04],
      [cat[0] + 0.2, cat[1] + 0.1, cat[2] + 0.02],
      [cat[0] + 0.26, cat[1] + 0.26, cat[2]],
      [cat[0] + 0.2, cat[1] + 0.36, cat[2]],
    ],
    0.022,
    TOKENS.ink,
    undefined,
    5,
  );

  // Granny Hex: only her shoulders, her long nose and her crooked hat show over the rim.
  const rider = new Sculpt();
  const riderGlow = new Sculpt();
  const skin = mix(TOKENS.boneDim, TINTS.mossLight, 0.4);
  const hat = mix(TOKENS.ink3, TINTS.cloak, 0.5);
  rider.lathe(
    [
      [0.34, 0.8],
      [0.3, 1.0],
      [0.2, 1.16],
      [0.1, 1.22],
    ],
    [TOKENS.ink3, TINTS.cloak],
    { p: [0, 0, cz] },
    12,
  );
  rider.ball(0.18, skin, { p: [0, 1.3, cz + 0.02], s: [1, 1.05, 1] }, 12, 8);
  rider.cone(0.045, 0.22, skin, { p: [0, 1.28, cz + 0.26], r: [QUARTER + 0.25, 0, 0] }, 6);
  rider.cone(0.05, 0.12, skin, { p: [0, 1.15, cz + 0.14], r: [QUARTER + 0.9, 0, 0] }, 5);
  rider.ball(0.022, TOKENS.blood, { p: [0.03, 1.3, cz + 0.33] }, 5, 4);
  for (const side of [-1, 1]) {
    riderGlow.ball(0.028, 0xffffff, { p: [side * 0.075, 1.35, cz + 0.17] }, 6, 4);
    rider.ball(0.07, skin, { p: [side * 0.3, 0.95, cz + 0.44] }, 7, 5);
  }
  // Straggly grey hair down her back.
  const hair = mix(TOKENS.boneDim, TOKENS.ink3, 0.3);
  for (let i = 0; i < 7; i += 1) {
    const x = -0.15 + i * 0.05;
    const out = i % 2 === 0 ? 0.03 : -0.02;
    rider.tube(
      [
        [x, 1.42, cz - 0.1],
        [x * 1.5, 1.24, cz - 0.24 + out],
        [x * 1.9 + out, 1.02 + (i % 3) * 0.04, cz - 0.3],
      ],
      (t) => 0.034 - t * 0.014,
      hair,
      undefined,
      4,
    );
  }
  // The hat: a wide, drooping brim and a tall cone with a kink in it.
  rider.cyl(0.4, 0.42, 0.035, hat, {
    p: [0, 1.45, cz],
    r: [-0.12, 0, 0.07],
    warp: (v) => {
      const d = Math.hypot(v.x, v.z) / 0.42;
      v.y -= d * d * 0.07 * (1 + 0.5 * Math.cos(Math.atan2(v.z, v.x) * 3));
    },
  }, 16);
  rider.tube(
    [
      [0, 1.45, cz],
      [0, 1.62, cz - 0.02],
      [0.04, 1.77, cz - 0.1],
      [0.16, 1.87, cz - 0.24],
    ],
    (t) => 0.215 * (1 - t) ** 0.85 + 0.012,
    [hat, mix(hat, TOKENS.boneDim, 0.2)],
    undefined,
    10,
    9,
  );
  rider.torus(0.2, 0.04, accent, { p: [0, 1.5, cz], r: [-0.12, 0, 0.07] }, 14, 5);
  rider.rbox(0.1, 0.1, 0.03, 0.01, TOKENS.bone, { p: [0, 1.49, cz + 0.225], r: [-0.12, 0, 0] });

  return {
    body,
    glows: [{ sculpt: glow, color: mix(accent, TOKENS.ink, 0.4), strength: 2.2 }],
    rider,
    riderGlows: [{ sculpt: riderGlow, color: accent }],
    seat: [0, 0.84, cz],
    front,
    rear,
    brakes,
    exhausts,
    flame: TOKENS.spectral,
  };
}
