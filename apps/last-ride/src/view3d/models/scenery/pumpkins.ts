// Jack-o'-lanterns. The body is a ribbed ball, the stem a bent tube, and the carved face is a
// set of glowing shapes bent to sit just proud of the skin on the +Z side.

import { Sculpt } from '../kit';
import type { Tint, V3 } from '../kit';
import { TINTS, TOKENS, mix } from '../palette';
import { PUMPKIN_SKIN, carve, mirror, mouth, mound, pumpkinBody } from './shared';
import type { Built, Outline } from './shared';

const STEM: Tint = [TINTS.moss, TINTS.mossLight];
const LEAF: Tint = [TINTS.moss, TINTS.mossLight];
const DULL: Tint = [TINTS.pumpkinDark, mix(TINTS.pumpkin, TINTS.pumpkinDark, 0.3)];

function stem(sc: Sculpt, c: V3, radii: V3, lean: number): void {
  const top = c[1] + radii[1] * 0.82;
  const size = Math.max(radii[0], radii[2]);
  sc.tube(
    [
      [c[0], top, c[2]],
      [c[0] + lean * 0.03, top + size * 0.25, c[2]],
      [c[0] + lean * 0.14, top + size * 0.46, c[2] + 0.03],
    ],
    (t) => size * (0.15 - 0.06 * t),
    STEM,
    undefined,
    5,
    4,
  );
}

/** A curly vine on the ground beside a pumpkin, with one leaf. */
function vine(sc: Sculpt, from: V3, side: number): void {
  const points: V3[] = [];
  for (let i = 0; i <= 8; i += 1) {
    const t = i / 8;
    const a = t * Math.PI * 2.4;
    const r = 0.16 * (1 - t * 0.7);
    points.push([from[0] + side * (t * 0.3 + Math.cos(a) * r), 0.04 + Math.abs(Math.sin(a)) * 0.07, from[2] + Math.sin(a) * r]);
  }
  sc.tube(points, 0.018, STEM, undefined, 4, 10);
  sc.ball(0.1, LEAF, { p: [from[0] + side * 0.1, 0.05, from[2] + 0.1], r: [0.2, 0.5, 0.2], s: [1.2, 0.25, 0.9] }, 6, 4);
}

const TRIANGLE_EYE: Outline = [
  [-0.52, 0.12],
  [-0.18, 0.12],
  [-0.35, 0.5],
];
const NOSE: Outline = [
  [-0.09, -0.1],
  [0.09, -0.1],
  [0, 0.08],
];
const TALL_EYE: Outline = [
  [-0.4, 0.14],
  [-0.24, 0.14],
  [-0.17, 0.34],
  [-0.24, 0.54],
  [-0.4, 0.54],
  [-0.47, 0.34],
];
const WICKED_EYE: Outline = [
  [-0.6, 0.38],
  [-0.14, 0.06],
  [-0.2, 0.34],
];

export function pumpkin(variant: number): Built {
  const solid = new Sculpt();
  const glow = new Sculpt();
  let strength = 1;
  if (variant === 0) {
    // Round, with a wide toothy grin.
    const c: V3 = [0, 0.33, 0];
    const radii: V3 = [0.42, 0.34, 0.42];
    pumpkinBody(solid, c, radii, 8, 24);
    stem(solid, c, radii, 1);
    carve(glow, c, radii, [TRIANGLE_EYE, mirror(TRIANGLE_EYE), NOSE, mouth(0.58, -0.22, 0.24, 0.3)], TOKENS.ember);
    vine(solid, [0.42, 0, 0.1], 1);
  } else if (variant === 1) {
    // Tall and narrow, with long eyes and a worried mouth.
    const c: V3 = [0, 0.4, 0];
    const radii: V3 = [0.28, 0.41, 0.28];
    pumpkinBody(solid, c, radii, 6, 18);
    stem(solid, c, radii, -1.4);
    const small: Outline = [
      [-0.2, -0.32],
      [0, -0.4],
      [0.2, -0.32],
      [0.22, -0.2],
      [0, -0.12],
      [-0.22, -0.2],
    ];
    carve(glow, c, radii, [TALL_EYE, mirror(TALL_EYE), small], TOKENS.ember);
    vine(solid, [-0.3, 0, 0.1], -1);
    strength = 0.8;
  } else if (variant === 2) {
    // Squat and wide, with slanted eyes and a jagged grin.
    const c: V3 = [0, 0.27, 0];
    const radii: V3 = [0.5, 0.28, 0.46];
    pumpkinBody(solid, c, radii, 10, 20);
    stem(solid, c, radii, 1.6);
    const slit: Outline = [
      [-0.05, -0.02],
      [0.05, -0.02],
      [0, 0.14],
    ];
    carve(glow, c, radii, [WICKED_EYE, mirror(WICKED_EYE), slit, mouth(0.66, -0.2, 0.26, 0.34, 10)], TOKENS.ember);
    vine(solid, [0.5, 0, 0], 1);
    strength = 1.1;
  } else {
    // A pile of three: one lit at the front, two dark ones behind.
    const back: V3 = [-0.18, 0.31, -0.28];
    const backRadii: V3 = [0.4, 0.32, 0.4];
    pumpkinBody(solid, back, backRadii, 8, 16, 0.4, DULL);
    stem(solid, back, backRadii, -1);
    const side: V3 = [0.42, 0.2, -0.12];
    const sideRadii: V3 = [0.26, 0.21, 0.26];
    pumpkinBody(solid, side, sideRadii, 6, 14, 1.1, PUMPKIN_SKIN);
    stem(solid, side, sideRadii, 1.5);
    const front: V3 = [0.02, 0.24, 0.26];
    const frontRadii: V3 = [0.31, 0.25, 0.3];
    pumpkinBody(solid, front, frontRadii, 8, 16);
    stem(solid, front, frontRadii, 1);
    carve(glow, front, frontRadii, [TRIANGLE_EYE, mirror(TRIANGLE_EYE), mouth(0.55, -0.2, 0.22, 0.3, 6)], TOKENS.ember);
    strength = 0.9;
  }
  mound(solid, 0.55, 0.04);
  return { solid, glows: [{ sculpt: glow, color: TOKENS.ember }], light: { color: TOKENS.ember, strength } };
}
