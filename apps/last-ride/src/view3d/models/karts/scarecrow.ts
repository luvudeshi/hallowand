// Old Thatch: a scarecrow still nailed to his pole, arms straight out, riding a hay wagon
// with wooden cart wheels. A pitchfork and a crooked lantern stand at the back, and a crow
// sits on his arm.

import { Sculpt, seeded } from '../kit';
import type { V3 } from '../kit';
import { ACCENTS, TINTS, TOKENS, mix } from '../palette';
import { axles, lantern, spokeWheel, tailLights } from './parts';
import type { KartSpec } from './rig';

export function scarecrowKart(): KartSpec {
  const accent = ACCENTS.scarecrow;
  const body = new Sculpt();
  const glow = new Sculpt();
  const brakes = new Sculpt();
  const rim = [TINTS.woodDark, TINTS.wood] as const;
  const front = { sculpt: spokeWheel(0.3, 0.11, rim, TINTS.woodLight, 8, 0.03), r: 0.3, x: 0.66, z: 0.78 };
  const rear = { sculpt: spokeWheel(0.38, 0.12, rim, TINTS.woodLight, 8, 0.034), r: 0.38, x: 0.68, z: -0.66 };
  axles(body, front, rear, TINTS.wood);
  const random = seeded(7);

  // The wagon: a plank bed with slatted sides.
  body.rbox(0.96, 0.1, 2.06, 0.03, [TINTS.woodDark, TINTS.wood], { p: [0, 0.4, 0] });
  for (let i = 0; i < 4; i += 1) body.box(0.012, 0.012, 2.04, TOKENS.ink2, { p: [-0.3 + i * 0.2, 0.452, 0] });
  for (const side of [-1, 1]) {
    for (const z of [-0.96, -0.34, 0.3, 0.96]) {
      body.rbox(0.07, 0.42, 0.07, 0.02, TINTS.wood, { p: [side * 0.46, 0.64, z] });
    }
    body.rbox(0.05, 0.07, 2.0, 0.02, TINTS.woodLight, { p: [side * 0.46, 0.82, 0], r: [0, 0, side * 0.04] });
    body.rbox(0.04, 0.07, 2.0, 0.02, TINTS.wood, { p: [side * 0.46, 0.62, 0], r: [0.015 * side, 0, 0] });
    lantern(body, glow, [side * 0.4, 0.62, 1.08], 0.15);
  }
  body.rbox(0.96, 0.3, 0.06, 0.02, TINTS.wood, { p: [0, 0.6, -1.0] });
  body.rbox(0.96, 0.2, 0.06, 0.02, TINTS.woodLight, { p: [0, 0.55, 1.0] });
  // A heap of hay in the back, with stalks sticking out and a small pumpkin on top.
  body.ball(0.46, [TINTS.strawDark, TINTS.straw], { p: [0, 0.72, -0.5], s: [0.95, 0.72, 1.05], flat: true }, 9, 6);
  body.ball(0.3, [TINTS.strawDark, TINTS.straw], { p: [0.1, 0.7, 0.42], s: [1.2, 0.6, 1], flat: true }, 8, 5);
  for (let i = 0; i < 14; i += 1) {
    const a = random() * Math.PI * 2;
    const d = 0.25 + random() * 0.2;
    const from: V3 = [Math.cos(a) * d * 0.8, 0.8 + random() * 0.12, -0.5 + Math.sin(a) * d];
    const to: V3 = [from[0] * 1.5, from[1] + 0.12 + random() * 0.14, -0.5 + (from[2] + 0.5) * 1.5];
    body.tube([from, to], 0.014, TINTS.straw, undefined, 3, 1);
  }
  body.ball(0.12, [TINTS.pumpkinDark, TINTS.pumpkin], { p: [-0.2, 1.06, -0.62], s: [1, 0.82, 1] }, 9, 6);
  body.cyl(0.015, 0.022, 0.06, TINTS.mossLight, { p: [-0.2, 1.18, -0.62] }, 5);

  // A pitchfork at one back corner.
  body.tube(
    [
      [-0.42, 0.45, -0.96],
      [-0.44, 1.5, -1.04],
    ],
    0.028,
    TINTS.woodLight,
    undefined,
    5,
    2,
  );
  body.rbox(0.26, 0.035, 0.035, 0.012, TINTS.ironLight, { p: [-0.44, 1.5, -1.04] });
  for (const dx of [-0.12, 0, 0.12]) {
    body.tube(
      [
        [-0.44 + dx, 1.5, -1.04],
        [-0.44 + dx * 1.15, 1.84, -1.07],
      ],
      (t) => 0.02 * (1 - t) + 0.006,
      TINTS.ironLight,
      undefined,
      4,
      2,
    );
  }
  // A lantern on a crooked stick at the other corner, in his own straw colour.
  body.tube(
    [
      [0.42, 0.45, -0.96],
      [0.46, 1.1, -1.02],
      [0.42, 1.56, -1.06],
      [0.28, 1.66, -1.06],
      [0.2, 1.56, -1.06],
    ],
    0.026,
    TINTS.wood,
    undefined,
    5,
    10,
  );
  lantern(body, glow, [0.2, 1.36, -1.06], 0.2);

  tailLights({ body, brakes }, [
    [0.34, 0.42, -1.04],
    [-0.34, 0.42, -1.04],
  ]);
  const exhausts: V3[] = [];
  for (const side of [-1, 1]) {
    body.cyl(0.055, 0.045, 0.26, TINTS.iron, { p: [side * 0.16, 0.28, -0.96], r: [Math.PI / 2, 0, 0] }, 7);
    exhausts.push([side * 0.16, 0.28, -1.1]);
  }

  // Old Thatch on his pole.
  const rider = new Sculpt();
  const riderGlow = new Sculpt();
  const cz = -0.06;
  const sack = mix(TINTS.straw, TOKENS.bone, 0.3);
  const hat = mix(TINTS.straw, TOKENS.ink3, 0.3);
  rider.tube(
    [
      [0, 0.45, cz - 0.06],
      [0, 1.34, cz - 0.06],
    ],
    0.04,
    TINTS.wood,
    undefined,
    5,
    2,
  );
  rider.tube(
    [
      [-0.84, 1.3, cz - 0.06],
      [0.84, 1.27, cz - 0.06],
    ],
    0.034,
    TINTS.woodLight,
    undefined,
    5,
    2,
  );
  rider.lathe(
    [
      [0.2, 0.74],
      [0.27, 0.84],
      [0.28, 1.14],
      [0.22, 1.3],
      [0.1, 1.37],
    ],
    [mix(TINTS.cloth, TOKENS.ink, 0.3), mix(TINTS.cloth, TOKENS.blood, 0.25)],
    {
      p: [0, 0, cz],
      warp: (v) => {
        if (v.y < 0.8) v.y -= Math.abs(Math.cos(Math.atan2(v.z, v.x) * 4)) * 0.09;
      },
    },
    12,
  );
  rider.rbox(0.16, 0.15, 0.03, 0.01, TINTS.strawDark, { p: [-0.1, 1.04, cz - 0.275], r: [0, 0, 0.2] });
  rider.rbox(0.13, 0.12, 0.03, 0.01, TINTS.mossLight, { p: [0.1, 0.96, cz + 0.275], r: [0, 0, -0.25] });
  for (const side of [-1, 1]) {
    rider.tube(
      [
        [side * 0.2, 1.28, cz - 0.04],
        [side * 0.44, 1.24, cz - 0.05],
        [side * 0.66, 1.26, cz - 0.06],
      ],
      (t) => 0.1 - t * 0.02,
      [mix(TINTS.cloth, TOKENS.ink, 0.3), mix(TINTS.cloth, TOKENS.blood, 0.25)],
      undefined,
      6,
      4,
    );
    // Straw at the cuffs, fanned out.
    for (let i = 0; i < 6; i += 1) {
      const up = -0.5 + i * 0.2;
      rider.tube(
        [
          [side * 0.64, 1.26, cz - 0.06],
          [side * (0.8 + 0.04 * (i % 2)), 1.26 + up * 0.22, cz - 0.06 + (i % 3 - 1) * 0.07],
        ],
        (t) => 0.026 * (1 - t) + 0.008,
        TINTS.straw,
        undefined,
        4,
        1,
      );
    }
  }
  // Straw at the neck.
  for (let i = 0; i < 8; i += 1) {
    const a = (i / 8) * Math.PI * 2;
    rider.tube(
      [
        [Math.cos(a) * 0.08, 1.36, cz + Math.sin(a) * 0.08],
        [Math.cos(a) * 0.22, 1.3 + (i % 2) * 0.05, cz + Math.sin(a) * 0.22],
      ],
      (t) => 0.024 * (1 - t) + 0.008,
      TINTS.straw,
      undefined,
      4,
      1,
    );
  }
  // A sack head with button eyes and a stitched smile.
  rider.ball(0.19, [mix(sack, TOKENS.ink3, 0.3), sack], { p: [0, 1.52, cz], s: [1, 1.05, 1] }, 12, 8);
  for (const side of [-1, 1]) {
    rider.ball(0.035, TOKENS.ink, { p: [side * 0.07, 1.56, cz + 0.172], s: [1, 1, 0.5] }, 6, 4);
    riderGlow.ball(0.014, 0xffffff, { p: [side * 0.07, 1.56, cz + 0.19] }, 5, 4);
  }
  rider.cone(0.03, 0.09, TINTS.pumpkin, { p: [0, 1.51, cz + 0.21], r: [Math.PI / 2, 0, 0] }, 5);
  rider.tube(
    [
      [-0.09, 1.45, cz + 0.16],
      [0, 1.42, cz + 0.185],
      [0.09, 1.45, cz + 0.16],
    ],
    0.01,
    TOKENS.ink,
    undefined,
    4,
  );
  for (const x of [-0.06, 0, 0.06]) rider.box(0.008, 0.045, 0.012, TOKENS.ink, { p: [x, 1.43 + Math.abs(x) * 0.25, cz + 0.186] });
  // A floppy straw hat with a drooping brim and a bent crown.
  rider.cyl(0.44, 0.46, 0.035, [mix(hat, TOKENS.ink, 0.3), hat], {
    p: [0, 1.68, cz],
    r: [-0.06, 0, 0.05],
    warp: (v) => {
      const d = Math.hypot(v.x, v.z) / 0.46;
      v.y -= d * d * 0.1 * (0.7 + 0.5 * Math.cos(Math.atan2(v.z, v.x) * 3 + 1));
    },
  }, 16);
  rider.tube(
    [
      [0, 1.66, cz],
      [0, 1.77, cz],
      [0.05, 1.86, cz - 0.04],
    ],
    (t) => 0.19 * (1 - t * 0.7),
    hat,
    undefined,
    9,
    5,
  );
  rider.torus(0.185, 0.03, TOKENS.emberDeep, { p: [0, 1.71, cz], r: [-0.06, 0, 0.05] }, 12, 4);
  // The crow on his arm, looking back.
  const crow: V3 = [0.5, 1.38, cz - 0.06];
  rider.ball(0.085, TOKENS.ink, { p: crow, s: [0.85, 1, 1.3] }, 8, 6);
  rider.ball(0.06, TOKENS.ink, { p: [crow[0], crow[1] + 0.11, crow[2] - 0.07] }, 7, 5);
  rider.cone(0.022, 0.09, TINTS.straw, { p: [crow[0], crow[1] + 0.1, crow[2] - 0.16], r: [-Math.PI / 2, 0, 0] }, 4);
  rider.prism(
    [
      [-0.04, 0],
      [0.04, 0],
      [0.06, 0.2],
      [-0.06, 0.2],
    ],
    0.02,
    TOKENS.ink,
    { p: [crow[0], crow[1] - 0.02, crow[2] + 0.08], r: [1.2, 0, 0] },
  );

  return {
    body,
    glows: [{ sculpt: glow, color: accent, strength: 2.4 }],
    rider,
    riderGlows: [{ sculpt: riderGlow, color: accent }],
    seat: [0, 0.45, cz],
    front,
    rear,
    brakes,
    exhausts,
    flame: TOKENS.spectral,
  };
}
