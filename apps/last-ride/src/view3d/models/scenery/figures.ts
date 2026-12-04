// The scarecrow: a post and a crossbar, a straw-stuffed shirt, a sack head and a hat.
// About 2.4 m tall, face to +Z. The four differ in pose and head: a floppy hat, a pumpkin
// head with raised arms, a slumped one with a pointed hat, and a tall hat with a crow on the arm.

import { Sculpt } from '../kit';
import type { Tint, V3 } from '../kit';
import { TINTS, TOKENS, mix } from '../palette';
import { carve, crow, frame, mirror, mound, mouth, pumpkinBody, stroke } from './shared';
import type { Built, Framer, Outline } from './shared';

const WOOD: Tint = [TINTS.woodDark, TINTS.woodLight];
const SHIRT: Tint = [mix(TINTS.cloth, TOKENS.ink, 0.35), mix(TINTS.cloth, TOKENS.blood, 0.25)];
const SHIRT_DARK = mix(TINTS.cloth, TOKENS.ink, 0.45);
const STRAW: Tint = [TINTS.strawDark, TINTS.straw];
const SACK: Tint = [TINTS.straw, mix(TINTS.straw, TOKENS.bone, 0.45)];
const HAT: Tint = [mix(TINTS.straw, TOKENS.ink3, 0.55), mix(TINTS.straw, TOKENS.ink3, 0.25)];
const HAT_DARK: Tint = [TOKENS.ink2, TINTS.ironLight];
const STITCH = TOKENS.ink;
const BAND = TOKENS.emberDeep;

const SHOULDER = 1.54;
const REACH = 0.9;

interface Pose {
  riseLeft: number; // how far the left hand (-X) is above the shoulder
  riseRight: number;
  head: V3;
}

function armY(pose: Pose, x: number): number {
  const rise = x < 0 ? pose.riseLeft : pose.riseRight;
  return SHOULDER + (rise * Math.abs(x)) / REACH;
}

function body(sc: Sculpt, f: Framer, pose: Pose): void {
  // Post and crossbar.
  sc.tube(
    [
      [0, 0, 0],
      [0.035, 1.0, 0],
      [0, 2.0, 0],
    ],
    0.055,
    WOOD,
    f(),
    6,
    4,
  );
  sc.tube(
    [
      [-REACH, armY(pose, -REACH), 0],
      [0, SHOULDER, 0],
      [REACH, armY(pose, REACH), 0],
    ],
    0.045,
    WOOD,
    f(),
    6,
    4,
  );
  // The shirt, stuffed fat, with a ragged hem and straw falling out of it.
  sc.lathe(
    [
      [0, 0],
      [0.25, 0.04],
      [0.31, 0.3],
      [0.28, 0.55],
      [0.19, 0.72],
      [0.08, 0.8],
    ],
    SHIRT,
    f([0, 0.92, 0], [0, 0, 0], [1, 1, 0.64]),
    10,
  );
  for (let i = 0; i < 6; i += 1) {
    const a = (i / 6) * Math.PI * 2 + 0.3;
    sc.cone(0.085, 0.24, SHIRT_DARK, f([Math.cos(a) * 0.2, 0.86, Math.sin(a) * 0.13], [Math.PI, 0, 0]), 4);
  }
  for (let i = 0; i < 5; i += 1) {
    const a = (i / 5) * Math.PI * 2;
    sc.cone(0.04, 0.34, STRAW, f([Math.cos(a) * 0.13, 0.76, Math.sin(a) * 0.08], [Math.PI + Math.sin(a) * 0.3, 0, Math.cos(a) * 0.3]), 4);
  }
  sc.torus(0.3, 0.026, STRAW, f([0, 1.2, 0], [0, 0, 0], [1, 1, 0.64]), 10, 3);
  sc.box(0.15, 0.15, 0.03, SACK, f([-0.1, 1.38, 0.185], [0, 0, 0.25]));
  stroke(sc, [-0.16, 1.44], [-0.04, 1.32], 0.2, 0.018, STITCH, f);
  // Sleeves along the bar, and straw at the cuffs.
  for (const side of [-1, 1]) {
    const inner = side * 0.18;
    const outer = side * 0.68;
    sc.tube(
      [
        [inner, armY(pose, inner), 0],
        [(inner + outer) / 2, armY(pose, (inner + outer) / 2) - 0.02, 0],
        [outer, armY(pose, outer), 0],
      ],
      (t) => 0.125 - 0.03 * t,
      SHIRT,
      f(),
      6,
      2,
    );
    const rise = side < 0 ? pose.riseLeft : pose.riseRight;
    const slope = Math.atan2(rise, REACH);
    for (let j = 0; j < 4; j += 1) {
      const turn = side * (-Math.PI / 2 + slope) + (j - 1.5) * 0.32;
      const length = 0.3;
      sc.cone(
        0.04,
        length,
        STRAW,
        f([outer - (Math.sin(turn) * length) / 2, armY(pose, outer) + (Math.cos(turn) * length) / 2, 0], [0, j % 2 === 0 ? 0.3 : -0.3, turn]),
        4,
      );
    }
  }
  // Straw at the neck.
  for (let i = 0; i < 5; i += 1) {
    const a = (i / 5) * Math.PI * 2 + 0.5;
    sc.cone(0.04, 0.22, STRAW, f([Math.cos(a) * 0.13, 1.72, Math.sin(a) * 0.1], [Math.sin(a) * 1.1, 0, -Math.cos(a) * 1.1]), 4);
  }
}

/** A sack head with stitched cross eyes and a zigzag mouth. */
function sackHead(sc: Sculpt, f: Framer, head: V3): void {
  sc.ball(0.215, SACK, f(head, [0, 0, 0], [1, 1.08, 1]), 10, 7);
  const [x, y, z] = head;
  const face = z + 0.195;
  for (const side of [-1, 1]) {
    stroke(sc, [x + side * 0.085 - 0.035, y + 0.07], [x + side * 0.085 + 0.035, y + 0.01], face, 0.022, STITCH, f);
    stroke(sc, [x + side * 0.085 - 0.035, y + 0.01], [x + side * 0.085 + 0.035, y + 0.07], face, 0.022, STITCH, f);
  }
  const smile: readonly (readonly [number, number])[] = [
    [-0.1, -0.06],
    [-0.05, -0.1],
    [0, -0.07],
    [0.05, -0.1],
    [0.1, -0.06],
  ];
  for (let i = 0; i + 1 < smile.length; i += 1) {
    const a = smile[i] as readonly [number, number];
    const b = smile[i + 1] as readonly [number, number];
    stroke(sc, [x + a[0], y + a[1]], [x + b[0], y + b[1]], face - 0.01, 0.02, STITCH, f);
  }
}

export function scarecrow(variant: number): Built {
  const sc = new Sculpt();
  mound(sc, 0.5, 0.1);
  if (variant === 0) {
    // Arms out straight, under a floppy wide hat.
    const pose: Pose = { riseLeft: -0.04, riseRight: 0.02, head: [0, 1.93, 0.02] };
    const f = frame();
    body(sc, f, pose);
    sackHead(sc, f, pose.head);
    sc.lathe(
      [
        [0, 0],
        [0.44, 0],
        [0.44, 0.03],
        [0.21, 0.06],
        [0.19, 0.24],
        [0.12, 0.33],
        [0, 0.35],
      ],
      HAT,
      {
        ...f([0, 2.06, 0], [0.1, 0, -0.14]),
        warp: (v) => {
          const out = Math.hypot(v.x, v.z);
          if (out > 0.22) v.y -= (out - 0.22) * (0.45 + 0.4 * Math.sin(Math.atan2(v.z, v.x) * 3));
        },
      },
      12,
    );
    sc.torus(0.205, 0.028, BAND, f([0.01, 2.14, 0], [0.1, 0, -0.14]), 10, 3);
  } else if (variant === 1) {
    // A pumpkin for a head, and both arms thrown up.
    const pose: Pose = { riseLeft: 0.3, riseRight: 0.36, head: [0, 1.95, 0.02] };
    const f = frame();
    body(sc, f, pose);
    const radii: V3 = [0.29, 0.25, 0.28];
    pumpkinBody(sc, pose.head, radii, 8, 16);
    sc.tube(
      [
        [0, 2.15, 0.02],
        [0.03, 2.27, 0.02],
        [0.1, 2.34, 0.04],
      ],
      (t) => 0.045 - 0.018 * t,
      [TINTS.moss, TINTS.mossLight],
      undefined,
      5,
      4,
    );
    const eye: Outline = [
      [-0.5, 0.1],
      [-0.16, 0.14],
      [-0.3, 0.46],
    ];
    carve(sc, pose.head, radii, [eye, mirror(eye), mouth(0.55, -0.2, 0.2, 0.28, 6)], TOKENS.ink);
  } else if (variant === 2) {
    // Slumped: the post leans, one arm hangs, the head droops and the pointed hat is slipping off.
    const pose: Pose = { riseLeft: -0.5, riseRight: -0.12, head: [0.06, 1.84, 0.13] };
    const f = frame([0, 0, 0], [0.1, 0, 0.1]);
    body(sc, f, pose);
    sackHead(sc, f, pose.head);
    sc.lathe(
      [
        [0, 0],
        [0.33, 0],
        [0.33, 0.03],
        [0.18, 0.06],
        [0.11, 0.28],
        [0.04, 0.52],
        [0, 0.56],
      ],
      HAT_DARK,
      {
        ...f([0.02, 1.96, 0.02], [-0.5, 0, 0.42]),
        warp: (v) => {
          v.x += v.y * v.y * 0.7;
        },
      },
      10,
    );
  } else {
    // A battered tall hat, and a crow that is not afraid of it.
    const pose: Pose = { riseLeft: 0.03, riseRight: -0.07, head: [0, 1.93, 0.02] };
    const f = frame();
    body(sc, f, pose);
    sackHead(sc, f, pose.head);
    sc.lathe(
      [
        [0, 0],
        [0.34, 0],
        [0.34, 0.03],
        [0.2, 0.04],
        [0.18, 0.36],
        [0.22, 0.42],
        [0, 0.42],
      ],
      HAT_DARK,
      f([0.01, 2.08, 0], [0.06, 0, 0.16]),
      10,
    );
    crow(sc, frame([-0.6, armY(pose, -0.6) + 0.1, 0], [0, 0.5, 0], 1.15));
  }
  return { solid: sc, glows: [], light: null };
}
