// Clusters of candles with melted wax and small glowing flames: a trio, a ring of seven,
// one stuck on a skull, and an iron candelabra with two more at its foot.

import { Sculpt, seeded } from '../kit';
import type { Tint, V3 } from '../kit';
import { TINTS, TOKENS, mix } from '../palette';
import { frame } from './shared';
import type { Built, Framer } from './shared';

const WAX: Tint = [TINTS.boneShade, TOKENS.bone];
const WAX_POOL: Tint = [mix(TINTS.boneShade, TOKENS.boneDim, 0.4), TINTS.boneShade];
const WICK = TOKENS.ink;
const IRON: Tint = [TINTS.iron, TINTS.ironLight];
const SKULL: Tint = [TINTS.boneShade, TOKENS.bone];
const SOCKET = TOKENS.ink;

/**
 * One candle standing at the frame's origin. Returns nothing: the flame goes into `glow`.
 * `drips` wax runs go down its side, and `pool` adds a puddle at its foot.
 */
function candle(
  solid: Sculpt,
  glow: Sculpt,
  f: Framer,
  r: number,
  h: number,
  rnd: () => number,
  drips: number,
  pool: boolean,
): void {
  solid.cyl(r * 0.9, r, h, WAX, f([0, h / 2, 0]), 7);
  // A soft melted rim, on the candles that have room for the detail.
  if (drips >= 2) solid.cyl(r * 0.75, r * 0.98, 0.02, WAX, f([0, h + 0.008, 0]), 7);
  for (let i = 0; i < drips; i += 1) {
    const a = rnd() * Math.PI * 2;
    const run = Math.min(h * 0.7, 0.06 + rnd() * 0.12);
    solid.ball(
      r * 0.42,
      WAX,
      f([Math.cos(a) * r * 0.93, h - run / 2, Math.sin(a) * r * 0.93], [0, 0, 0], [0.85, run / (r * 0.84), 0.85]),
      6,
      4,
    );
  }
  if (pool) solid.cyl(r * 1.7, r * 2.1, 0.022, WAX_POOL, f([0, 0.011, 0]), 8);
  solid.box(0.012, 0.04, 0.012, WICK, f([0, h + 0.03, 0]));
  const size = 0.9 + r * 6;
  glow.lathe(
    [
      [0, 0],
      [0.022, 0.02],
      [0.03, 0.055],
      [0.015, 0.105],
      [0, 0.15],
    ],
    TINTS.flame,
    f([0, h + 0.035, 0], [0, 0, 0], size),
    5,
  );
}

function skull(solid: Sculpt, f: Framer): void {
  solid.ball(0.16, SKULL, f([0, 0.19, 0], [0, 0, 0], [1, 0.95, 1.15]), 10, 7);
  solid.rbox(0.2, 0.12, 0.17, 0.03, SKULL, f([0, 0.07, 0.07]));
  solid.ball(0.048, SOCKET, f([-0.065, 0.18, 0.15], [0, 0, 0], [1, 1.1, 0.6]), 6, 4);
  solid.ball(0.048, SOCKET, f([0.065, 0.18, 0.15], [0, 0, 0], [1, 1.1, 0.6]), 6, 4);
  solid.cone(0.025, 0.05, SOCKET, f([0, 0.115, 0.17], [0.2, 0, 0]), 4);
  for (let i = 0; i < 4; i += 1) {
    solid.box(0.006, 0.05, 0.012, SOCKET, f([-0.06 + i * 0.04, 0.045, 0.158]));
  }
}

export function candles(variant: number): Built {
  const solid = new Sculpt();
  const glow = new Sculpt();
  const rnd = seeded(5200 + variant);
  let count = 3;
  if (variant === 0) {
    // Three of different heights, melted together on one puddle of wax.
    solid.cyl(0.2, 0.25, 0.025, WAX_POOL, { p: [0, 0.0125, 0], s: [1, 1, 0.85] }, 9);
    candle(solid, glow, frame([-0.07, 0.02, -0.03]), 0.055, 0.56, rnd, 3, false);
    candle(solid, glow, frame([0.08, 0.02, 0.0]), 0.05, 0.38, rnd, 3, false);
    candle(solid, glow, frame([-0.01, 0.02, 0.1]), 0.045, 0.2, rnd, 2, false);
    solid.ball(0.07, WAX_POOL, { p: [0.14, 0.02, 0.11], s: [1, 0.35, 1] }, 6, 4);
  } else if (variant === 1) {
    // Seven in a loose ring, tall at the back and short at the front.
    count = 7;
    for (let i = 0; i < count; i += 1) {
      const a = (i / count) * Math.PI * 2 + 0.3;
      const out = 0.22 + rnd() * 0.12;
      const z = Math.sin(a) * out * 0.8;
      const h = 0.3 - z * 0.75 + rnd() * 0.12;
      candle(solid, glow, frame([Math.cos(a) * out, 0, z]), 0.036 + rnd() * 0.014, Math.max(0.15, h), rnd, 1, true);
    }
  } else if (variant === 2) {
    // One fat candle on a skull, its wax running over the bone, and two small ones beside it.
    skull(solid, frame([0, 0, 0], [0, 0.25, 0]));
    candle(solid, glow, frame([0, 0.33, -0.01]), 0.058, 0.2, rnd, 3, false);
    solid.ball(0.1, WAX, { p: [0, 0.33, -0.01], s: [1, 0.3, 1] }, 7, 4);
    solid.ball(0.04, WAX, { p: [0.09, 0.27, 0.09], s: [0.8, 2.0, 0.8] }, 6, 4);
    solid.ball(0.035, WAX, { p: [-0.12, 0.26, 0.03], s: [0.8, 2.2, 0.8] }, 6, 4);
    candle(solid, glow, frame([-0.3, 0, 0.08]), 0.04, 0.3, rnd, 2, true);
    candle(solid, glow, frame([0.28, 0, 0.14]), 0.042, 0.17, rnd, 2, true);
  } else {
    // An iron candelabra with three candles, and two more on the ground at its foot.
    count = 5;
    solid.lathe(
      [
        [0.17, 0],
        [0.16, 0.03],
        [0.06, 0.07],
        [0.035, 0.13],
      ],
      IRON,
      undefined,
      8,
    );
    solid.cyl(0.025, 0.032, 0.6, IRON, { p: [0, 0.42, 0] }, 6);
    solid.ball(0.05, IRON, { p: [0, 0.4, 0] }, 6, 4);
    const cups: V3[] = [
      [0, 0.72, 0],
      [-0.27, 0.66, 0],
      [0.27, 0.66, 0],
    ];
    for (const side of [-1, 1]) {
      solid.tube(
        [
          [0, 0.5, 0],
          [side * 0.14, 0.45, 0],
          [side * 0.25, 0.53, 0],
          [side * 0.27, 0.66, 0],
        ],
        0.02,
        IRON,
        undefined,
        4,
        6,
      );
    }
    cups.forEach((cup, i) => {
      solid.cyl(0.06, 0.022, 0.045, IRON, { p: [cup[0], cup[1] + 0.02, cup[2]] }, 6);
      candle(solid, glow, frame([cup[0], cup[1] + 0.04, cup[2]]), 0.03, i === 0 ? 0.2 : 0.17, rnd, 1, false);
    });
    candle(solid, glow, frame([-0.26, 0, 0.2]), 0.045, 0.24, rnd, 2, true);
    candle(solid, glow, frame([0.22, 0, 0.24]), 0.04, 0.15, rnd, 1, true);
  }
  return {
    solid,
    glows: [{ sculpt: glow, color: TINTS.flame }],
    light: { color: TINTS.flame, strength: 0.5 + count * 0.12 },
  };
}
