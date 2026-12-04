// The mausoleum: about 4 m wide, 5 m deep and 4.5 m tall, with its door to +Z.
// Steps, a porch of columns, a chamber and a roof. The four differ in roof and state:
// a pediment, a dome, a stepped pyramid, and a ruin with a door left ajar.

import { Sculpt } from '../kit';
import type { Tint } from '../kit';
import { TINTS, TOKENS, mix } from '../palette';
import { frame, stroke } from './shared';
import type { Built, Outline } from './shared';

const STONE: Tint = [TINTS.stoneDark, TINTS.stoneLight];
const STONE_PALE: Tint = [TINTS.stone, mix(TINTS.stoneLight, TOKENS.boneDim, 0.35)];
const STONE_DIM: Tint = [mix(TINTS.stoneDark, TOKENS.ink2, 0.45), TINTS.stoneDark];
const ROOF: Tint = [TINTS.stoneDark, TINTS.stone];
const DOOR: Tint = [TOKENS.ink, TINTS.iron];
const TRIM = TINTS.ironLight;
const MOSS: Tint = [TINTS.moss, TINTS.mossLight];

const FLOOR = 0.45; // top of the steps

function steps(sc: Sculpt): void {
  sc.box(4.0, 0.15, 5.0, STONE_DIM, { p: [0, 0.075, 0] });
  sc.box(3.7, 0.15, 4.7, STONE, { p: [0, 0.225, 0] });
  sc.box(3.4, 0.15, 4.4, STONE_PALE, { p: [0, 0.375, 0] });
}

/** The closed room at the back, with a framed door on its front wall. */
function chamber(sc: Sculpt, h: number, ajar: boolean): void {
  sc.box(3.0, h, 3.3, STONE, { p: [0, FLOOR + h / 2, -0.4], flat: true });
  const front = 1.25;
  sc.box(0.18, 1.95, 0.14, STONE_PALE, { p: [-0.58, FLOOR + 0.975, front] });
  sc.box(0.18, 1.95, 0.14, STONE_PALE, { p: [0.58, FLOOR + 0.975, front] });
  sc.box(1.5, 0.2, 0.18, STONE_PALE, { p: [0, FLOOR + 2.05, front] });
  if (ajar) {
    // The door hangs open on its left hinge.
    const hinge = frame([-0.49, FLOOR, front + 0.03], [0, -0.7, 0]);
    sc.box(0.98, 1.9, 0.07, DOOR, hinge([0.49, 0.95, 0]));
    sc.torus(0.07, 0.016, TRIM, hinge([0.78, 0.95, 0.05], [Math.PI / 2, 0, 0]), 8, 3);
  } else {
    sc.box(0.98, 1.9, 0.07, DOOR, { p: [0, FLOOR + 0.95, front + 0.03] });
    sc.box(0.03, 1.9, 0.03, TRIM, { p: [0, FLOOR + 0.95, front + 0.07] });
    sc.torus(0.07, 0.016, TRIM, { p: [-0.16, FLOOR + 0.95, front + 0.08], r: [Math.PI / 2, 0, 0] }, 8, 3);
    sc.torus(0.07, 0.016, TRIM, { p: [0.16, FLOOR + 0.95, front + 0.08], r: [Math.PI / 2, 0, 0] }, 8, 3);
  }
}

/** A round column with a square foot and head. `h` is its whole height from the floor. */
function column(sc: Sculpt, x: number, z: number, h: number): void {
  sc.box(0.46, 0.12, 0.46, STONE_PALE, { p: [x, FLOOR + 0.06, z] });
  sc.cyl(0.15, 0.185, h - 0.24, STONE_PALE, { p: [x, FLOOR + h / 2, z] }, 10);
  sc.box(0.46, 0.12, 0.46, STONE_PALE, { p: [x, FLOOR + h - 0.06, z] });
}

function pillar(sc: Sculpt, x: number, z: number, h: number): void {
  sc.rbox(0.4, h, 0.4, 0.03, STONE_PALE, { p: [x, FLOOR + h / 2, z] });
  sc.box(0.5, 0.1, 0.5, STONE, { p: [x, FLOOR + h - 0.05, z] });
}

/** The beam that sits on the columns and the chamber. Returns the height of its top. */
function beam(sc: Sculpt, y: number): number {
  sc.rbox(3.7, 0.36, 4.5, 0.03, STONE, { p: [0, y + 0.18, 0] });
  sc.box(3.92, 0.08, 4.72, STONE_PALE, { p: [0, y + 0.4, 0] });
  return y + 0.44;
}

function mossOn(sc: Sculpt, x: number, y: number, z: number, r: number): void {
  sc.ball(r, MOSS, { p: [x, y, z], s: [1.3, 0.4, 1] }, 7, 5);
}

const PORCH = 1.95; // where the columns stand, along Z

export function mausoleum(variant: number): Built {
  const sc = new Sculpt();
  steps(sc);
  if (variant === 0) {
    // Four columns and a pediment with a ring in it. An urn on the peak.
    chamber(sc, 2.4, false);
    for (const x of [-1.4, -0.5, 0.5, 1.4]) column(sc, x, PORCH, 2.4);
    const top = beam(sc, FLOOR + 2.4);
    const gable: Outline = [
      [-1.96, 0],
      [1.96, 0],
      [0, 0.95],
    ];
    sc.prism(gable, 4.7, ROOF, { p: [0, top, 0], flat: true });
    sc.torus(0.22, 0.045, STONE_PALE, { p: [0, top + 0.34, 2.36], r: [Math.PI / 2, 0, 0] }, 10, 4);
    sc.lathe(
      [
        [0.06, 0],
        [0.14, 0.1],
        [0.1, 0.22],
        [0, 0.26],
      ],
      STONE_PALE,
      { p: [0, top + 0.93, 2.1] },
      8,
    );
    mossOn(sc, -1.5, 0.47, 2.0, 0.3);
  } else if (variant === 1) {
    // A low attic, a drum and a dome with a ball on top.
    chamber(sc, 2.05, false);
    for (const x of [-1.4, -0.5, 0.5, 1.4]) column(sc, x, PORCH, 2.05);
    const top = beam(sc, FLOOR + 2.05);
    sc.box(3.0, 0.24, 3.4, STONE, { p: [0, top + 0.12, 0], flat: true });
    sc.cyl(1.12, 1.18, 0.3, STONE_PALE, { p: [0, top + 0.39, 0] }, 12);
    sc.lathe(
      [
        [1.05, 0],
        [1.0, 0.3],
        [0.86, 0.58],
        [0.62, 0.82],
        [0.33, 0.97],
        [0, 1.02],
      ],
      ROOF,
      { p: [0, top + 0.54, 0] },
      12,
    );
    sc.ball(0.13, STONE_PALE, { p: [0, top + 1.62, 0] }, 8, 6);
    sc.cyl(0.04, 0.06, 0.3, STONE_PALE, { p: [0, top + 1.86, 0] }, 6);
    // An urn on each front corner.
    for (const x of [-1.6, 1.6]) {
      sc.lathe(
        [
          [0.07, 0],
          [0.17, 0.12],
          [0.12, 0.3],
          [0, 0.36],
        ],
        STONE_PALE,
        { p: [x, top, 1.95] },
        8,
      );
    }
    mossOn(sc, 1.4, 0.47, 2.1, 0.28);
  } else if (variant === 2) {
    // Square pillars and a roof of shrinking steps with a pointed cap.
    chamber(sc, 2.2, false);
    for (const x of [-1.42, 1.42]) pillar(sc, x, PORCH, 2.2);
    for (const x of [-0.52, 0.52]) pillar(sc, x, PORCH, 2.2);
    const top = beam(sc, FLOOR + 2.2);
    const tiers: readonly (readonly [number, number])[] = [
      [3.3, 4.1],
      [2.6, 3.3],
      [1.9, 2.5],
      [1.2, 1.7],
    ];
    tiers.forEach((tier, i) => {
      sc.box(tier[0], 0.3, tier[1], i % 2 === 0 ? ROOF : STONE, { p: [0, top + 0.15 + i * 0.3, 0] });
    });
    sc.cone(0.62, 0.55, STONE_PALE, { p: [0, top + 1.2 + 0.27, 0], r: [0, Math.PI / 4, 0], flat: true }, 4);
    mossOn(sc, -1.0, top + 0.32, 1.7, 0.3);
  } else {
    // A ruin: one column has fallen, the pediment has lost a piece, and the door is ajar
    // with a pale light behind it.
    chamber(sc, 2.4, true);
    for (const x of [-1.4, -0.5, 1.4]) column(sc, x, PORCH, 2.4);
    // The stump of the fourth column, and its drums on the steps.
    sc.box(0.46, 0.12, 0.46, STONE_PALE, { p: [0.5, FLOOR + 0.06, PORCH] });
    sc.cyl(0.17, 0.185, 0.6, STONE_PALE, { p: [0.5, FLOOR + 0.4, PORCH] }, 10);
    sc.cone(0.17, 0.2, STONE, { p: [0.47, FLOOR + 0.78, PORCH], r: [0.2, 0, 0.3], flat: true }, 5);
    sc.cyl(0.16, 0.17, 0.8, STONE_PALE, { p: [1.0, 0.33, 2.3], r: [Math.PI / 2, 0.5, 0] }, 10);
    sc.cyl(0.15, 0.16, 0.5, STONE_PALE, { p: [0.2, 0.47, 2.2], r: [Math.PI / 2, -0.9, 0] }, 10);
    const top = beam(sc, FLOOR + 2.4);
    const broken: Outline = [
      [-1.96, 0],
      [1.96, 0],
      [1.2, 0.37],
      [1.05, 0.18],
      [0.75, 0.27],
      [0.55, 0.1],
      [0.3, 0.3],
      [0.3, 0.8],
      [0, 0.95],
    ];
    sc.prism(broken, 4.7, ROOF, { p: [0, top, 0], flat: true });
    stroke(sc, [-0.9, FLOOR + 2.2], [-1.1, FLOOR + 1.6], 1.26, 0.04, TOKENS.ink);
    stroke(sc, [-1.1, FLOOR + 1.6], [-0.95, FLOOR + 1.1], 1.26, 0.04, TOKENS.ink);
    sc.rbox(0.5, 0.3, 0.4, 0.04, STONE, { p: [1.55, 0.6, 2.2], r: [0.3, 0.6, 0.2] });
    mossOn(sc, -1.3, top + 0.35, 1.6, 0.4);
    mossOn(sc, -1.55, 0.47, 2.05, 0.32);
    mossOn(sc, 0.9, top + 0.3, -1.2, 0.35);
    // Ivy up the left column.
    const ivy: [number, number, number][] = [];
    for (let i = 0; i <= 10; i += 1) {
      const t = i / 10;
      const a = t * Math.PI * 4;
      ivy.push([-1.4 + Math.cos(a) * 0.21, FLOOR + 0.1 + t * 2.1, PORCH + Math.sin(a) * 0.21]);
    }
    sc.tube(ivy, 0.03, TINTS.mossLight, undefined, 4, 14);
    const glow = new Sculpt();
    glow.box(0.96, 1.86, 0.04, TOKENS.spectral, { p: [0, FLOOR + 0.94, 1.275] });
    return {
      solid: sc,
      glows: [{ sculpt: glow, color: TOKENS.spectral }],
      light: { color: TOKENS.spectral, strength: 0.5 },
    };
  }
  return { solid: sc, glows: [], light: null };
}
