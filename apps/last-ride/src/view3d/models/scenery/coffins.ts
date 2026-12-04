// Piles of coffins. Each coffin is a six-sided outline pushed up into a box, with a lid,
// a cross on the lid and iron handles. Four piles: one leaning on another, a stack of three
// with a shovel, an open one with its lid set aside, and one stood up against a stack.

import { Sculpt } from '../kit';
import type { Tint } from '../kit';
import { TINTS, TOKENS, mix } from '../palette';
import { frame, mound } from './shared';
import type { Built, Framer, Outline } from './shared';

const BODY: Tint = [TINTS.woodDark, TINTS.wood];
const LID: Tint = [TINTS.wood, mix(TINTS.wood, TINTS.woodLight, 0.6)];
const CROSS = mix(TINTS.woodLight, TOKENS.boneDim, 0.5);
const IRON = TINTS.ironLight;
const INSIDE = TOKENS.ink;
const BONE: Tint = [TINTS.boneShade, TOKENS.bone];

// The outline seen from above, foot at the bottom: 2 m long, widest at the shoulders.
const OUTLINE: Outline = [
  [-0.2, -1.0],
  [0.2, -1.0],
  [0.36, 0.45],
  [0.22, 1.0],
  [-0.22, 1.0],
  [-0.36, 0.45],
];
const HEIGHT = 0.42;
const LID_THICK = 0.07;
/** Height of a closed coffin, lid and all. */
const CLOSED = HEIGHT + LID_THICK;
const LAY_FLAT: readonly [number, number, number] = [-Math.PI / 2, 0, 0];

function scaled(outline: Outline, k: number): [number, number][] {
  return outline.map((p): [number, number] => [p[0] * k, p[1] * k]);
}

/** A lid lying at the frame's origin (its underside on the frame's ground), head to -Z. */
function lid(sc: Sculpt, f: Framer): void {
  sc.prism(scaled(OUTLINE, 1.03), LID_THICK, LID, f([0, LID_THICK / 2, 0], LAY_FLAT), 0.02);
  sc.box(0.07, 0.025, 0.66, CROSS, f([0, LID_THICK + 0.01, -0.28]));
  sc.box(0.32, 0.025, 0.07, CROSS, f([0, LID_THICK + 0.01, -0.44]));
  sc.box(0.012, 0.012, 1.5, INSIDE, f([-0.13, LID_THICK + 0.004, 0.05], [0, -0.05, 0]));
  sc.box(0.012, 0.012, 1.5, INSIDE, f([0.13, LID_THICK + 0.004, 0.05], [0, 0.05, 0]));
}

/** A coffin standing on the frame's ground, head to -Z. Without a lid it shows a dark inside. */
function coffin(sc: Sculpt, f: Framer, closed: boolean): void {
  sc.prism(OUTLINE, HEIGHT, BODY, { ...f([0, HEIGHT / 2, 0], LAY_FLAT), flat: true }, 0.025);
  for (const side of [-1, 1]) {
    sc.box(0.035, 0.05, 0.24, IRON, f([side * 0.37, HEIGHT * 0.55, -0.02], [0, side * 0.11, 0]));
    sc.box(0.035, 0.05, 0.24, IRON, f([side * 0.3, HEIGHT * 0.55, 0.55], [0, side * 0.11, 0]));
  }
  if (closed) {
    lid(sc, frameOn(f, HEIGHT));
  } else {
    sc.prism(scaled(OUTLINE, 0.9), 0.02, INSIDE, f([0, HEIGHT + 0.012, 0], LAY_FLAT));
  }
}

/** The same frame, moved up by `y` in its own up direction. */
function frameOn(f: Framer, y: number): Framer {
  return (p = [0, 0, 0], r, s) => f([p[0], p[1] + y, p[2]], r, s);
}

export function coffins(variant: number): Built {
  const sc = new Sculpt();
  if (variant === 0) {
    // One flat on the ground, and one leaning with its head end up on the first.
    coffin(sc, frame([-0.3, 0, 0], [0, 0.35, 0]), true);
    coffin(sc, frame([0.32, 0.33, 0.05], [0.33, 1.25, 0.03]), true);
    mound(sc, 0.5, 0.08, [0.9, 0, 0.35]);
  } else if (variant === 1) {
    // Two side by side, a third across the top, and a shovel leaning on the pile.
    coffin(sc, frame([-0.42, 0, 0], [0, 0.08, 0]), true);
    coffin(sc, frame([0.42, 0, 0.1], [0, -0.12, 0]), true);
    coffin(sc, frame([0, CLOSED, 0.02], [0, 1.42, 0.03]), true);
    const lean = frame([0.95, 0, 0.75], [-0.3, 0.3, 0.12]);
    sc.cyl(0.028, 0.028, 1.25, [TINTS.woodDark, TINTS.woodLight], lean([0, 0.85, 0]), 6);
    sc.rbox(0.24, 0.32, 0.03, 0.012, [TINTS.iron, TINTS.stoneLight], lean([0, 0.14, 0]));
    sc.box(0.2, 0.035, 0.035, TINTS.woodLight, lean([0, 1.48, 0]));
  } else if (variant === 2) {
    // One open, with a skull looking over the rim and the lid leaning on its side. A closed one behind.
    const open = frame([-0.22, 0, 0.25], [0, 0.2, 0]);
    coffin(sc, open, false);
    sc.ball(0.13, BONE, open([0, HEIGHT + 0.05, -0.62], [0.15, 0, 0], [1, 1, 1.1]), 9, 6);
    sc.ball(0.04, INSIDE, open([-0.05, HEIGHT + 0.07, -0.5], [0, 0, 0], [1, 1.1, 0.6]), 5, 3);
    sc.ball(0.04, INSIDE, open([0.05, HEIGHT + 0.07, -0.5], [0, 0, 0], [1, 1.1, 0.6]), 5, 3);
    // Finger bones on the rim.
    for (let i = 0; i < 3; i += 1) {
      sc.box(0.022, 0.03, 0.1, BONE, open([0.3 + i * 0.012, HEIGHT + 0.03, -0.2 + i * 0.045], [0, 1.4, 0.3]));
    }
    lid(sc, frame([0.42, 0.37, 0.3], [0, 0.2, -1.15]));
    coffin(sc, frame([0.1, 0, -0.75], [0, 1.5, 0]), true);
  } else {
    // Two stacked flat, and a third stood on its foot, leaning back against them.
    coffin(sc, frame([0, 0, -0.42], [0, 1.57, 0]), true);
    coffin(sc, frame([0.06, CLOSED, -0.42], [0, 1.46, 0]), true);
    coffin(sc, frame([-0.12, 0.97, 0.1], [1.25, 0.1, 0]), true);
    mound(sc, 0.45, 0.08, [-0.12, 0, 0.42]);
  }
  return { solid: sc, glows: [], light: null };
}
