// Mr Toll: the ferryman. A tall pointed hood in a narrow black boat on wheels, with an
// upturned prow and stern, a soul lantern hanging at each end and a scythe standing over him.
// One bony hand is held out for the fare.

import { Sculpt } from '../kit';
import type { V3 } from '../kit';
import { ACCENTS, TINTS, TOKENS, mix } from '../palette';
import { axles, grow, lantern, slab, tailLights, tyreWheel } from './parts';
import type { KartSpec } from './rig';

type Outline = ReadonlyArray<readonly [number, number]>;

// The boat from above, as [x, z]: pointed at both ends.
const BOAT: Outline = [
  [0, 1.2],
  [-0.3, 0.8],
  [-0.46, 0.1],
  [-0.42, -0.56],
  [-0.2, -1.02],
  [0, -1.14],
  [0.2, -1.02],
  [0.42, -0.56],
  [0.46, 0.1],
  [0.3, 0.8],
];

// The scythe blade seen from behind, as [x, y]: it sweeps from the shaft over the hood.
const BLADE: Outline = [
  [-0.46, 2.06],
  [-0.14, 2.12],
  [0.18, 2.08],
  [0.56, 1.86],
  [0.26, 2.2],
  [-0.1, 2.32],
  [-0.46, 2.24],
];

export function reaperKart(): KartSpec {
  const accent = ACCENTS.reaper;
  const body = new Sculpt();
  const glow = new Sculpt();
  const brakes = new Sculpt();
  const front = { sculpt: tyreWheel(0.26, 0.2, TINTS.stoneDark, accent), r: 0.26, x: 0.62, z: 0.74 };
  const rear = { sculpt: tyreWheel(0.32, 0.24, TINTS.stoneDark, accent), r: 0.32, x: 0.65, z: -0.66 };
  axles(body, front, rear);
  const tar = mix(TINTS.woodDark, TOKENS.ink, 0.35);
  const plank = mix(TINTS.wood, TOKENS.ink3, 0.5);

  // The hull, a pale gunwale so the boat shape shows in the dark, and a dark well.
  slab(body, grow(BOAT, 0.86, 0.95), 0.2, 0.14, tar, 0.04);
  slab(body, BOAT, 0.3, 0.28, plank, 0.05);
  slab(body, grow(BOAT, 1.04, 1.02), 0.55, 0.05, TINTS.stone, 0.02);
  slab(body, grow(BOAT, 0.84, 0.9), 0.58, 0.04, TOKENS.ink, 0.01);
  for (const z of [0.5, -0.1, -0.6]) body.rbox(0.8, 0.05, 0.1, 0.02, plank, { p: [0, 0.6, z] });

  // The prow and the stern curl up and over, each with a lantern on a hook. The stern curl
  // bends to the left as well, so its lantern hangs clear of the post when seen from behind.
  const curl = (dir: 1 | -1, reach: number, top: number, lean: number): void => {
    const tip: V3 = [lean, top - 0.1, dir * (reach - 0.16)];
    body.tube(
      [
        [0, 0.46, dir * reach],
        [0, 0.8, dir * (reach + 0.2)],
        [lean * 0.22, top - 0.12, dir * (reach + 0.16)],
        [lean * 0.72, top, dir * (reach - 0.04)],
        tip,
      ],
      (t) => 0.1 * (1 - t) + 0.035,
      [tar, plank],
      undefined,
      7,
      12,
    );
    body.tube([tip, [tip[0], tip[1] - 0.16, tip[2]]], 0.012, TINTS.ironLight, undefined, 4, 1);
    lantern(body, glow, [tip[0], tip[1] - 0.3, tip[2]], 0.19);
  };
  curl(1, 1.08, 1.26, 0);
  curl(-1, 1.02, 1.5, 0.4);

  // The scythe stands on the right side like a mast.
  body.tube(
    [
      [-0.43, 0.5, -0.2],
      [-0.45, 1.3, -0.26],
      [-0.46, 2.2, -0.3],
    ],
    0.03,
    TINTS.woodLight,
    undefined,
    5,
    4,
  );
  body.prism(BLADE, 0.03, [TOKENS.boneDim, mix(TOKENS.bone, TOKENS.spectral, 0.2)], { p: [0, 0, -0.3] }, 0.008);
  body.rbox(0.07, 0.14, 0.07, 0.02, TINTS.ironLight, { p: [-0.46, 2.14, -0.3] });

  tailLights({ body, brakes }, [
    [0.22, 0.42, -1.04],
    [-0.22, 0.42, -1.04],
  ]);
  const exhausts: V3[] = [];
  for (const side of [-1, 1]) {
    body.cyl(0.055, 0.045, 0.3, TINTS.ironLight, { p: [side * 0.26, 0.26, -0.86], r: [Math.PI / 2, 0, 0] }, 7);
    exhausts.push([side * 0.26, 0.26, -1.02]);
  }

  // Mr Toll: a long robe with a ragged hem and a hood drawn up to a point.
  const rider = new Sculpt();
  const riderGlow = new Sculpt();
  const cz = -0.2;
  const robe = [TOKENS.ink2, mix(TOKENS.ink3, TOKENS.boneDim, 0.2)] as const;
  rider.lathe(
    [
      [0.36, 0.6],
      [0.31, 0.9],
      [0.26, 1.18],
      [0.22, 1.34],
    ],
    robe,
    {
      p: [0, 0, cz],
      warp: (v) => {
        if (v.y < 0.7) v.y += Math.abs(Math.sin(Math.atan2(v.z, v.x) * 5)) * 0.1;
      },
    },
    15,
  );
  rider.tube(
    [
      [0, 1.3, cz],
      [0, 1.52, cz + 0.01],
      [0, 1.72, cz - 0.07],
      [0, 1.86, cz - 0.24],
    ],
    (t) => (t < 0.45 ? 0.235 : 0.235 * (1 - (t - 0.45) / 0.55) ** 0.8 + 0.02),
    robe,
    undefined,
    11,
    10,
  );
  // The face is a dark hollow with two teal points of light, and a pale edge to the hood.
  rider.ball(0.17, TOKENS.ink, { p: [0, 1.5, cz + 0.13], s: [0.95, 1.2, 0.6] }, 10, 8);
  rider.torus(0.175, 0.03, TINTS.stoneDark, { p: [0, 1.51, cz + 0.17], r: [Math.PI / 2 - 0.1, 0, 0], s: [1, 1, 1.22] }, 14, 5);
  for (const side of [-1, 1]) riderGlow.ball(0.026, 0xffffff, { p: [side * 0.06, 1.53, cz + 0.225] }, 6, 4);
  // One sleeve goes to the scythe, the other holds out a bony hand with a coin on it.
  rider.tube(
    [
      [-0.2, 1.24, cz],
      [-0.36, 1.12, cz + 0.02],
      [-0.44, 1.2, cz - 0.04],
    ],
    (t) => 0.085 - t * 0.02,
    robe,
    undefined,
    6,
    5,
  );
  rider.ball(0.05, TOKENS.bone, { p: [-0.45, 1.22, cz - 0.05] }, 6, 4);
  rider.tube(
    [
      [0.2, 1.24, cz],
      [0.38, 1.1, cz + 0.12],
      [0.5, 1.12, cz + 0.26],
    ],
    (t) => 0.085 - t * 0.02,
    robe,
    undefined,
    6,
    5,
  );
  rider.ball(0.055, TOKENS.bone, { p: [0.53, 1.13, cz + 0.3], s: [1.2, 0.5, 1.2] }, 6, 4);
  rider.cyl(0.035, 0.035, 0.012, TINTS.straw, { p: [0.53, 1.165, cz + 0.3] }, 8);

  return {
    body,
    glows: [{ sculpt: glow, color: accent, strength: 3.4 }],
    rider,
    riderGlows: [{ sculpt: riderGlow, color: accent, strength: 3.4 }],
    seat: [0, 0.6, cz],
    front,
    rear,
    brakes,
    exhausts,
    flame: TOKENS.spectral,
  };
}
