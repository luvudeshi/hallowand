// Iron lamp posts with a glowing glazed lantern, and 4 m runs of iron fence with spear tips.
// A fence runs along X. Bars are 5 cm or thicker so they still read from far away.

import { Sculpt, seeded } from '../kit';
import type { Tint, V3 } from '../kit';
import { TINTS, TOKENS, mix } from '../palette';
import { HERE, frame, mound } from './shared';
import type { Built, Framer } from './shared';

const IRON: Tint = [TINTS.iron, TINTS.ironLight];
const IRON_LIGHT: Tint = [TINTS.ironLight, mix(TINTS.ironLight, TOKENS.boneDim, 0.25)];
const STONE: Tint = [TINTS.stoneDark, TINTS.stoneLight];
const WEED: Tint = [TINTS.moss, TINTS.mossLight];
const GLASS = TOKENS.ember;

/** A four-sided lantern. The frame's origin is the middle of the glass. It is 0.75 m from knob to finial. */
function lantern(solid: Sculpt, glow: Sculpt, f: Framer): void {
  glow.cyl(0.16, 0.105, 0.34, GLASS, f(), 4);
  const lean = 0.16;
  solid.box(0.028, 0.37, 0.028, IRON, f([0.134, 0, 0], [0, 0, -lean]));
  solid.box(0.028, 0.37, 0.028, IRON, f([-0.134, 0, 0], [0, 0, lean]));
  solid.box(0.028, 0.37, 0.028, IRON, f([0, 0, 0.134], [lean, 0, 0]));
  solid.box(0.028, 0.37, 0.028, IRON, f([0, 0, -0.134], [-lean, 0, 0]));
  solid.cyl(0.21, 0.21, 0.035, IRON, f([0, 0.185, 0]), 4);
  solid.cone(0.24, 0.17, IRON_LIGHT, f([0, 0.285, 0]), 4);
  solid.ball(0.04, IRON, f([0, 0.39, 0]), 6, 4);
  solid.cyl(0.13, 0.1, 0.035, IRON, f([0, -0.185, 0]), 4);
  solid.ball(0.045, IRON, f([0, -0.22, 0]), 6, 4);
}

function base(solid: Sculpt): void {
  solid.lathe(
    [
      [0.25, 0],
      [0.25, 0.08],
      [0.17, 0.15],
      [0.13, 0.5],
      [0.17, 0.56],
      [0.1, 0.63],
      [0.075, 0.92],
    ],
    IRON,
    undefined,
    8,
  );
}

function collar(solid: Sculpt, at: V3, r: number): void {
  solid.torus(r, 0.022, IRON_LIGHT, { p: at }, 8, 4);
}

export function lampPost(variant: number): Built {
  const solid = new Sculpt();
  const glow = new Sculpt();
  let strength = 1.2;
  base(solid);
  if (variant === 0) {
    // A straight post with the lantern on top and a ladder bar under it.
    solid.cyl(0.05, 0.075, 2.4, IRON, { p: [0, 2.1, 0] }, 8);
    collar(solid, [0, 1.25, 0], 0.075);
    collar(solid, [0, 3.22, 0], 0.06);
    solid.box(0.56, 0.04, 0.04, IRON, { p: [0, 3.0, 0] });
    solid.ball(0.04, IRON_LIGHT, { p: [0.29, 3.0, 0] }, 6, 4);
    solid.ball(0.04, IRON_LIGHT, { p: [-0.29, 3.0, 0] }, 6, 4);
    solid.lathe(
      [
        [0.05, 0],
        [0.13, 0.08],
        [0.13, 0.11],
      ],
      IRON,
      { p: [0, 3.3, 0] },
      8,
    );
    lantern(solid, glow, frame([0, 3.63, 0]));
  } else if (variant === 1) {
    // A crooked post: it kinks twice and the lantern sits askew.
    solid.tube(
      [
        [0, 0.9, 0],
        [0.07, 1.8, 0.02],
        [-0.09, 2.6, 0.05],
        [0.13, 3.32, 0],
      ],
      (t) => 0.075 - 0.025 * t,
      IRON,
      undefined,
      7,
      9,
    );
    collar(solid, [0.04, 1.4, 0.01], 0.075);
    solid.ball(0.07, IRON_LIGHT, { p: [-0.09, 2.6, 0.05] }, 6, 4);
    const tilt = frame([0.15, 3.36, 0], [0, 0.3, -0.24]);
    solid.cyl(0.13, 0.05, 0.1, IRON, tilt([0, 0.05, 0]), 8);
    lantern(solid, glow, frame(tilt([0, 0.34, 0]).p ?? [0.15, 3.7, 0], [0, 0.3, -0.24]));
    strength = 1.0;
  } else if (variant === 2) {
    // Two scroll arms, each with a hanging lantern, and a spike on top.
    solid.cyl(0.05, 0.075, 2.7, IRON, { p: [0, 2.25, 0] }, 8);
    collar(solid, [0, 1.25, 0], 0.075);
    collar(solid, [0, 3.05, 0], 0.065);
    solid.cone(0.07, 0.42, IRON_LIGHT, { p: [0, 3.8, 0] }, 6);
    solid.ball(0.07, IRON, { p: [0, 3.6, 0] }, 6, 4);
    for (const side of [-1, 1]) {
      solid.tube(
        [
          [0, 3.05, 0],
          [side * 0.3, 3.3, 0],
          [side * 0.6, 3.36, 0],
          [side * 0.72, 3.2, 0],
        ],
        (t) => 0.04 - 0.012 * t,
        IRON,
        undefined,
        5,
        7,
      );
      solid.torus(0.1, 0.02, IRON_LIGHT, { p: [side * 0.3, 3.12, 0], r: [Math.PI / 2, 0, 0] }, 8, 4);
      lantern(solid, glow, frame([side * 0.72, 2.78, 0]));
    }
    strength = 1.7;
  } else {
    // A shepherd's crook: the post curls over and the lantern hangs from the tip.
    solid.tube(
      [
        [0, 0.9, 0],
        [0, 2.5, 0],
        [0, 3.5, 0],
        [0.2, 3.98, 0],
        [0.55, 4.08, 0],
        [0.8, 3.86, 0],
        [0.8, 3.62, 0],
      ],
      (t) => 0.07 - 0.035 * t,
      IRON,
      undefined,
      7,
      16,
    );
    collar(solid, [0, 1.3, 0], 0.075);
    collar(solid, [0, 3.3, 0], 0.055);
    solid.torus(0.045, 0.014, IRON_LIGHT, { p: [0.8, 3.57, 0], r: [Math.PI / 2, 0, 0] }, 8, 4);
    lantern(solid, glow, frame([0.8, 3.12, 0]));
  }
  return { solid, glows: [{ sculpt: glow, color: GLASS }], light: { color: TOKENS.ember, strength } };
}

/** One upright bar with a spear tip. The frame's origin is where the bar meets the ground. */
function bar(sc: Sculpt, f: Framer, x: number, h: number, tipped = true): void {
  sc.box(0.05, h, 0.05, IRON, f([x, h / 2, 0], [0, Math.PI / 4, 0]));
  if (!tipped) return;
  sc.box(0.09, 0.03, 0.09, IRON_LIGHT, f([x, h - 0.02, 0], [0, Math.PI / 4, 0]));
  sc.cone(0.06, 0.22, IRON_LIGHT, f([x, h + 0.1, 0]), 4);
}

function post(sc: Sculpt, f: Framer, x: number, h: number): void {
  sc.box(0.1, h, 0.1, IRON, f([x, h / 2, 0]));
  sc.ball(0.085, IRON_LIGHT, f([x, h + 0.06, 0]), 8, 6);
}

function rails(sc: Sculpt, f: Framer, from: number, to: number, heights: readonly number[]): void {
  for (const y of heights) sc.box(to - from, 0.055, 0.04, IRON, f([(from + to) / 2, y, 0]));
}

export function fence(variant: number): Built {
  const sc = new Sculpt();
  const rnd = seeded(9100 + variant);
  if (variant === 0) {
    // A straight run with rings under the top rail.
    rails(sc, HERE, -1.95, 1.95, [0.25, 1.05]);
    for (let i = 0; i < 15; i += 1) bar(sc, HERE, -1.75 + i * 0.25, 1.3);
    post(sc, HERE, -1.95, 1.5);
    post(sc, HERE, 1.95, 1.5);
    for (let i = 0; i < 7; i += 1) {
      sc.torus(0.085, 0.02, IRON_LIGHT, { p: [-1.625 + i * 0.5, 0.94, 0], r: [Math.PI / 2, 0, 0] }, 8, 3);
    }
  } else if (variant === 1) {
    // Tall and short bars in turn. One is missing, one is a stump, one is bent, one lies in the grass.
    rails(sc, HERE, -1.95, 1.95, [0.25, 0.95]);
    for (let i = 0; i < 15; i += 1) {
      const x = -1.75 + i * 0.25;
      const h = i % 2 === 0 ? 1.4 : 1.12;
      if (i === 5) continue;
      if (i === 6) {
        sc.box(0.05, 0.5, 0.05, IRON, { p: [x, 0.25, 0], r: [0, Math.PI / 4, 0] });
      } else if (i === 10) {
        sc.box(0.05, 0.72, 0.05, IRON, { p: [x, 0.36, 0], r: [0, Math.PI / 4, 0] });
        bar(sc, frame([x, 0.7, 0], [0.5, 0, -0.55]), 0, 0.62);
      } else {
        bar(sc, HERE, x, h);
      }
    }
    post(sc, HERE, -1.95, 1.55);
    post(sc, HERE, 1.95, 1.55);
    bar(sc, frame([-1.1, 0.05, 0.3], [1.5, 1.38, 0]), 0, 1.2);
    for (let i = 0; i < 5; i += 1) {
      sc.cone(0.05, 0.3 + rnd() * 0.2, WEED, { p: [-0.6 + rnd() * 0.5, 0.14, 0.05 + rnd() * 0.1], r: [rnd() * 0.3, 0, rnd() * 0.5 - 0.25] }, 4);
    }
  } else if (variant === 2) {
    // A stone gate pillar with a ball on top, and a run of bars that rise to a point in the middle.
    sc.rbox(0.5, 1.9, 0.5, 0.04, STONE, { p: [-1.75, 0.95, 0], flat: true });
    sc.rbox(0.62, 0.12, 0.62, 0.03, STONE, { p: [-1.75, 1.94, 0] });
    sc.rbox(0.6, 0.14, 0.6, 0.03, STONE, { p: [-1.75, 0.07, 0] });
    sc.ball(0.17, STONE, { p: [-1.75, 2.15, 0] }, 10, 7);
    rails(sc, HERE, -1.5, 1.95, [0.25, 0.92]);
    const count = 13;
    for (let i = 0; i < count; i += 1) {
      const t = i / (count - 1);
      bar(sc, HERE, -1.32 + i * 0.255, 1.08 + 0.42 * Math.sin(Math.PI * t));
    }
    post(sc, HERE, 1.95, 1.4);
  } else {
    // An old run that leans back. Bars tilt each their own way, two are gone and one post has snapped.
    const f = frame([0, 0, 0.14], [-0.22, 0, 0]);
    sc.box(3.9, 0.055, 0.04, IRON, f([0, 0.26, 0], [0, 0, 0.012]));
    sc.box(3.9, 0.055, 0.04, IRON, f([0, 1.02, 0], [0, 0, -0.035]));
    for (let i = 0; i < 15; i += 1) {
      const x = -1.75 + i * 0.25;
      const tilt = (rnd() - 0.5) * 0.2;
      const h = 1.22 + rnd() * 0.14;
      if (i === 3 || i === 11) continue;
      bar(sc, frame([x, 0, 0.14], [-0.22 + (rnd() - 0.5) * 0.1, 0, tilt]), 0, h);
    }
    post(sc, f, -1.95, 1.5);
    sc.box(0.1, 0.75, 0.1, IRON, f([1.95, 0.37, 0], [0, 0, -0.12]));
    sc.cone(0.07, 0.14, IRON_LIGHT, f([2.0, 0.78, 0], [0, 0, -0.5], [1, 1, 1]), 4);
    for (let i = 0; i < 7; i += 1) {
      sc.cone(0.05, 0.28 + rnd() * 0.25, WEED, { p: [-1.7 + i * 0.55 + rnd() * 0.2, 0.14, 0.12 + rnd() * 0.12], r: [rnd() * 0.3, 0, rnd() * 0.5 - 0.25] }, 4);
    }
    mound(sc, 0.3, 0.1, [1.68, 0, 0.1]);
  }
  return { solid: sc, glows: [], light: null };
}
