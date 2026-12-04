// Tombstones and stone crosses. Four of each: the outlines differ, not only the sizes.
// Each stands on a small grass mound so it never floats above the ground.

import { Sculpt } from '../kit';
import type { Tint } from '../kit';
import { TINTS, TOKENS, mix } from '../palette';
import { HERE, frame, mound, stroke } from './shared';
import type { Built, Framer, Outline } from './shared';

const STONE: Tint = [TINTS.stoneDark, TINTS.stoneLight];
const STONE_DIM: Tint = [mix(TINTS.stoneDark, TOKENS.ink2, 0.4), TINTS.stone];
const CARVED = mix(TINTS.stoneDark, TOKENS.ink, 0.55);
const MOSS: Tint = [TINTS.moss, TINTS.mossLight];
const IVY = TINTS.mossLight;

function solidOnly(solid: Sculpt): Built {
  return { solid, glows: [], light: null };
}

/** A slab outline with a round top: `w` wide, straight up to `straight`, then a half circle. */
function archOutline(w: number, straight: number, steps: number): [number, number][] {
  const half = w / 2;
  const out: [number, number][] = [
    [-half, 0],
    [half, 0],
    [half, straight],
  ];
  for (let i = 1; i < steps; i += 1) {
    const a = (Math.PI * i) / steps;
    out.push([Math.cos(a) * half, straight + Math.sin(a) * half]);
  }
  out.push([-half, straight]);
  return out;
}

/** Carved lines of writing on the front of a slab. */
function lines(sc: Sculpt, f: Framer, top: number, z: number, widths: readonly number[]): void {
  widths.forEach((w, i) => {
    sc.box(w, 0.035, 0.03, CARVED, f([0, top - i * 0.12, z]));
  });
}

function mossPatch(sc: Sculpt, f: Framer, x: number, y: number, z: number, r: number): void {
  sc.ball(r, MOSS, f([x, y, z], [0, 0, 0], [1, 0.45, 0.8]), 7, 5);
}

/** An ivy stem that winds up a shaft, with a few leaves. */
function ivy(sc: Sculpt, f: Framer, from: number, to: number, r: number, turns: number, leaves: number): void {
  const points: [number, number, number][] = [];
  const steps = 10;
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const a = t * turns * Math.PI * 2;
    points.push([Math.cos(a) * r, from + (to - from) * t, Math.sin(a) * r]);
  }
  sc.tube(points, 0.022, IVY, f(), 4, 14);
  for (let i = 0; i < leaves; i += 1) {
    const t = (i + 0.5) / leaves;
    const a = t * turns * Math.PI * 2 + 0.4;
    sc.ball(
      0.06,
      MOSS,
      f([Math.cos(a) * (r + 0.03), from + (to - from) * t, Math.sin(a) * (r + 0.03)], [0.4, a, 0.3], [1, 0.35, 0.8]),
      5,
      3,
    );
  }
}

export function tombstone(variant: number): Built {
  const sc = new Sculpt();
  if (variant === 0) {
    // Round top, on a plinth, with a carved ring and three lines of writing.
    mound(sc, 0.8, 0.1);
    sc.rbox(0.96, 0.18, 0.5, 0.04, STONE_DIM, { p: [0, 0.14, 0] });
    sc.prism(archOutline(0.72, 0.72, 7), 0.22, STONE, { p: [0, 0.22, 0], flat: true }, 0.03);
    sc.torus(0.11, 0.028, CARVED, { p: [0, 1.0, 0.1], r: [Math.PI / 2, 0, 0] }, 10, 4);
    lines(sc, HERE, 0.74, 0.105, [0.4, 0.44, 0.26]);
    mossPatch(sc, HERE, -0.36, 0.26, 0.2, 0.14);
    mossPatch(sc, HERE, 0.2, 1.28, 0, 0.1);
  } else if (variant === 1) {
    // A shouldered block with a cross standing on top.
    mound(sc, 0.82, 0.1);
    sc.rbox(1.0, 0.16, 0.54, 0.04, STONE_DIM, { p: [0, 0.13, 0] });
    sc.rbox(0.84, 0.12, 0.44, 0.03, STONE, { p: [0, 0.26, 0] });
    const block: Outline = [
      [-0.36, 0],
      [0.36, 0],
      [0.36, 0.5],
      [0.22, 0.64],
      [-0.22, 0.64],
      [-0.36, 0.5],
    ];
    sc.prism(block, 0.24, STONE, { p: [0, 0.32, 0], flat: true }, 0.03);
    sc.rbox(0.15, 0.62, 0.15, 0.03, STONE, { p: [0, 1.25, 0] });
    sc.rbox(0.46, 0.15, 0.15, 0.03, STONE, { p: [0, 1.34, 0] });
    lines(sc, HERE, 0.78, 0.115, [0.46, 0.34, 0.42]);
    mossPatch(sc, HERE, 0.38, 0.3, 0.18, 0.13);
  } else if (variant === 2) {
    // Cracked, with a corner broken off and lying in the grass.
    mound(sc, 0.85, 0.1);
    sc.rbox(0.94, 0.16, 0.48, 0.04, STONE_DIM, { p: [0, 0.13, 0] });
    const broken: Outline = [
      [-0.37, 0],
      [0.37, 0],
      [0.37, 0.5],
      [0.25, 0.58],
      [0.28, 0.7],
      [0.1, 0.82],
      [0.06, 0.98],
      [-0.1, 1.1],
      [-0.27, 1.08],
      [-0.37, 0.95],
    ];
    sc.prism(broken, 0.22, STONE, { p: [0, 0.2, 0], flat: true }, 0.03);
    const crack: Outline = [
      [0.25, 0.78],
      [0.08, 0.64],
      [0.13, 0.5],
      [-0.04, 0.38],
      [-0.01, 0.26],
    ];
    for (let i = 0; i + 1 < crack.length; i += 1) {
      stroke(sc, crack[i] as readonly [number, number], crack[i + 1] as readonly [number, number], 0.105, 0.03, CARVED);
    }
    lines(sc, HERE, 1.0, 0.105, [0.3, 0.36]);
    const chunk: Outline = [
      [-0.16, -0.12],
      [0.18, -0.16],
      [0.2, 0.1],
      [0.02, 0.22],
      [-0.14, 0.12],
    ];
    sc.prism(chunk, 0.2, STONE, { ...frame([0.62, 0.13, 0.3], [-1.35, 0.6, 0])(), flat: true }, 0.02);
    sc.rbox(0.16, 0.12, 0.14, 0.03, STONE_DIM, { p: [0.3, 0.1, 0.42], r: [0.3, 0.8, 0.2] });
    mossPatch(sc, HERE, -0.3, 0.24, 0.2, 0.12);
  } else {
    // Pointed top, sunk on one side and leaning, half lost to moss and ivy.
    mound(sc, 0.8, 0.24);
    const f = frame([0.06, 0.1, 0], [-0.13, 0.15, 0.21]);
    const pointed: Outline = [
      [-0.33, 0],
      [0.33, 0],
      [0.33, 0.72],
      [0.2, 0.96],
      [0, 1.14],
      [-0.2, 0.96],
      [-0.33, 0.72],
    ];
    sc.prism(pointed, 0.2, STONE, { ...f(), flat: true }, 0.03);
    lines(sc, f, 0.78, 0.095, [0.36, 0.3]);
    mossPatch(sc, f, 0.02, 1.14, 0, 0.13);
    mossPatch(sc, f, -0.3, 0.74, 0.02, 0.12);
    mossPatch(sc, f, 0.22, 0.2, 0.12, 0.16);
    sc.tube(
      [
        [-0.28, 0.05, 0.12],
        [-0.16, 0.3, 0.125],
        [-0.24, 0.52, 0.125],
        [-0.08, 0.7, 0.125],
        [-0.12, 0.92, 0.12],
      ],
      0.022,
      IVY,
      f(),
      4,
      10,
    );
    for (const [x, y] of [
      [-0.12, 0.3],
      [-0.28, 0.5],
      [-0.03, 0.7],
    ] as const) {
      sc.ball(0.055, MOSS, f([x, y, 0.13], [1.2, 0, 0.5], [1, 0.35, 0.8]), 5, 3);
    }
  }
  return solidOnly(sc);
}

interface CrossShape {
  foot: number; // height where the shaft starts
  h: number; // shaft length
  armY: number; // arm height above the foot
  left: number; // arm reach to -X from the middle
  right: number; // arm reach to +X
  w: number; // bar width
  d: number; // bar depth
  caps: boolean; // wider blocks on the ends
}

function crossBars(sc: Sculpt, f: Framer, o: CrossShape): void {
  sc.rbox(o.w, o.h, o.d, 0.03, STONE, f([0, o.foot + o.h / 2, 0]));
  sc.rbox(o.left + o.right, o.w, o.d, 0.03, STONE, f([(o.right - o.left) / 2, o.foot + o.armY, 0]));
  if (!o.caps) return;
  sc.rbox(o.w + 0.1, 0.09, o.d + 0.05, 0.02, STONE, f([0, o.foot + o.h - 0.02, 0]));
  sc.rbox(0.09, o.w + 0.1, o.d + 0.05, 0.02, STONE, f([o.right - 0.02, o.foot + o.armY, 0]));
  sc.rbox(0.09, o.w + 0.1, o.d + 0.05, 0.02, STONE, f([-o.left + 0.02, o.foot + o.armY, 0]));
}

export function cross(variant: number): Built {
  const sc = new Sculpt();
  if (variant === 0) {
    // A plain cross with capped ends on two steps.
    mound(sc, 0.75, 0.08);
    sc.rbox(0.84, 0.2, 0.62, 0.04, STONE_DIM, { p: [0, 0.14, 0] });
    sc.rbox(0.58, 0.18, 0.42, 0.04, STONE, { p: [0, 0.32, 0] });
    crossBars(sc, HERE, { foot: 0.38, h: 1.6, armY: 1.12, left: 0.5, right: 0.5, w: 0.24, d: 0.2, caps: true });
    lines(sc, HERE, 0.36, 0.215, [0.34]);
  } else if (variant === 1) {
    // A ringed cross: a ring joins the arms, with a boss in the middle.
    mound(sc, 0.72, 0.1);
    sc.lathe(
      [
        [0.5, 0.04],
        [0.46, 0.2],
        [0.3, 0.3],
        [0.2, 0.36],
        [0, 0.36],
      ],
      STONE_DIM,
      { s: [1, 1, 0.8], flat: true },
      8,
    );
    crossBars(sc, HERE, { foot: 0.3, h: 1.85, armY: 1.3, left: 0.48, right: 0.48, w: 0.2, d: 0.18, caps: false });
    sc.torus(0.36, 0.065, STONE, { p: [0, 1.6, 0], r: [Math.PI / 2, 0, 0] }, 16, 5);
    sc.ball(0.1, STONE, { p: [0, 1.6, 0.08], s: [1, 1, 0.6] }, 8, 6);
    sc.ball(0.14, MOSS, { p: [-0.3, 0.34, 0.14], s: [1, 0.45, 0.8] }, 7, 5);
  } else if (variant === 2) {
    // One arm snapped off: a jagged stump, and the piece lies at the foot.
    mound(sc, 0.9, 0.08);
    sc.rbox(0.8, 0.2, 0.6, 0.04, STONE_DIM, { p: [0, 0.14, 0] });
    sc.rbox(0.54, 0.16, 0.4, 0.04, STONE, { p: [0, 0.31, 0] });
    crossBars(sc, HERE, { foot: 0.36, h: 1.55, armY: 1.1, left: 0.5, right: 0.2, w: 0.24, d: 0.2, caps: false });
    sc.rbox(0.09, 0.34, 0.25, 0.02, STONE, { p: [-0.48, 1.46, 0] });
    sc.cone(0.11, 0.16, STONE_DIM, { p: [0.24, 1.48, 0.02], r: [0, 0, -1.3], flat: true }, 5);
    sc.cone(0.07, 0.12, STONE_DIM, { p: [0.22, 1.4, -0.04], r: [0.3, 0, -1.8], flat: true }, 4);
    // The top is chipped too.
    sc.cone(0.13, 0.14, STONE_DIM, { p: [0.03, 1.94, 0], r: [0, 0.4, 0.25], flat: true }, 5);
    sc.rbox(0.34, 0.24, 0.2, 0.03, STONE, { p: [0.66, 0.15, 0.24], r: [0.25, 0.7, 0.12] });
    stroke(sc, [0.04, 1.2], [-0.06, 0.98], 0.1, 0.03, CARVED);
    stroke(sc, [-0.06, 0.98], [0.03, 0.8], 0.1, 0.03, CARVED);
    sc.ball(0.13, MOSS, { p: [0.34, 0.26, 0.2], s: [1, 0.45, 0.8] }, 7, 5);
  } else {
    // Tall and thin, leaning over, with ivy winding up the shaft.
    mound(sc, 0.7, 0.2);
    const f = frame([-0.05, 0.06, 0], [0.07, 0.3, -0.17]);
    crossBars(sc, f, { foot: 0, h: 2.05, armY: 1.5, left: 0.42, right: 0.42, w: 0.17, d: 0.15, caps: false });
    // Pointed ends.
    sc.cone(0.12, 0.2, STONE, f([0, 2.14, 0], [0, Math.PI / 4, 0]), 4);
    sc.cone(0.12, 0.2, STONE, f([0.5, 1.5, 0], [0, 0, -Math.PI / 2]), 4);
    sc.cone(0.12, 0.2, STONE, f([-0.5, 1.5, 0], [0, 0, Math.PI / 2]), 4);
    ivy(sc, f, 0.1, 1.45, 0.12, 2.2, 7);
    sc.ball(0.15, MOSS, f([0.3, 1.6, 0], [0, 0, 0], [1.2, 0.4, 0.8]), 7, 5);
  }
  return solidOnly(sc);
}
