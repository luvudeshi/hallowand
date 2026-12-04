// The mansion at the end of the road. Its front faces +Z and it is about 30 m wide.
// A main block with a steep roof, a tall middle tower with a leaning spire, two wings of
// different heights, a thin tower behind the left wing, a round turret with a bent
// witch-hat roof on the right corner, a porch, a balcony, chimneys and dormers.
// Most windows are lit ember, a few are dark, and one attic window is spectral.

import { Euler, Group, Vector3 } from 'three';
import { Sculpt, glowMaterial, matte, seeded } from './kit';
import type { Tint, V3 } from './kit';
import { TINTS, TOKENS, mix } from './palette';

type Outline = ReadonlyArray<readonly [number, number]>;
type Light = 'ember' | 'flame' | 'spectral' | 'dark';

interface Parts {
  solid: Sculpt;
  ember: Sculpt;
  flame: Sculpt;
  spectral: Sculpt;
}

/** A flat wall: `at` turns a place along the wall, a height and a distance out from it into a point. */
interface Face {
  ry: number;
  at(u: number, y: number, out: number): V3;
}

const WALL: Tint = [mix(TINTS.wall, TOKENS.ink, 0.55), TINTS.wall];
const WALL_TOP = TINTS.wall;
const ROOF: Tint = [TINTS.roof, mix(TINTS.roof, TOKENS.boneDim, 0.14)];
const TRIM = TINTS.stone;
const TRIM_DARK = TINTS.stoneDark;
const FRAME = mix(TOKENS.ink, TOKENS.ink3, 0.6);
const PANE = TOKENS.ink;
const GLASS: Readonly<Record<Exclude<Light, 'dark'>, number>> = {
  ember: TOKENS.ember,
  flame: TINTS.flame,
  spectral: TOKENS.spectral,
};

const frontOf = (z: number): Face => ({ ry: 0, at: (u, y, out) => [u, y, z + out] });
const leftOf = (x: number): Face => ({ ry: -Math.PI / 2, at: (u, y, out) => [x - out, y, u] });
const rightOf = (x: number): Face => ({ ry: Math.PI / 2, at: (u, y, out) => [x + out, y, u] });

const scratchEuler = new Euler();
const scratchVector = new Vector3();

/** The point `v` in the space of something that stands at `base` and is turned by `r`. */
function local(base: V3, r: V3, v: V3): V3 {
  scratchVector.set(v[0], v[1], v[2]).applyEuler(scratchEuler.set(r[0], r[1], r[2], 'XYZ'));
  return [base[0] + scratchVector.x, base[1] + scratchVector.y, base[2] + scratchVector.z];
}

function glassOf(m: Parts, light: Light): { sculpt: Sculpt; tint: number } {
  if (light === 'dark') return { sculpt: m.solid, tint: PANE };
  return { sculpt: m[light], tint: GLASS[light] };
}

function archOutline(w: number, h: number): Outline {
  const r = w / 2;
  const outline: Array<readonly [number, number]> = [
    [-r, 0],
    [r, 0],
    [r, h - r],
  ];
  for (const degrees of [30, 60, 90, 120, 150]) {
    const a = (degrees / 180) * Math.PI;
    outline.push([r * Math.cos(a), h - r + r * Math.sin(a)]);
  }
  outline.push([-r, h - r]);
  return outline;
}

/** A tall window with an arched top: glass, a dark cross of bars, stone jambs and a sill. */
function tallWindow(m: Parts, face: Face, u: number, y: number, w: number, h: number, light: Light, shutter = 0): void {
  const r: V3 = [0, face.ry, 0];
  const glass = glassOf(m, light);
  glass.sculpt.prism(archOutline(w, h), 0.12, glass.tint, { p: face.at(u, y, 0.02), r });
  m.solid.box(0.09, h - w * 0.12, 0.06, FRAME, { p: face.at(u, y + (h - w * 0.12) / 2, 0.11), r });
  m.solid.box(w, 0.09, 0.06, FRAME, { p: face.at(u, y + h * 0.56, 0.11), r });
  m.solid.box(w + 0.4, 0.16, 0.36, TRIM, { p: face.at(u, y - 0.08, 0.12), r });
  const jamb = h - w / 2;
  for (const side of [-1, 1]) {
    m.solid.box(0.13, jamb, 0.16, TRIM_DARK, { p: face.at(u + side * (w / 2 + 0.065), y + jamb / 2, 0.04), r });
  }
  if (shutter !== 0) {
    // One shutter left, hanging by a single hinge.
    m.solid.box(w * 0.5, h * 0.8, 0.06, mix(TINTS.woodDark, TOKENS.ink3, 0.4), {
      p: face.at(u + shutter * (w * 0.82), y + h * 0.4, 0.14),
      r: [0, face.ry, shutter * 0.14],
    });
  }
}

/** A round window with a stone ring and a cross of bars. */
function roundWindow(m: Parts, face: Face, u: number, y: number, radius: number, light: Light): void {
  const turn: V3 = [Math.PI / 2, 0, -face.ry];
  const glass = glassOf(m, light);
  glass.sculpt.cyl(radius, radius, 0.12, glass.tint, { p: face.at(u, y, 0.02), r: turn }, 12);
  m.solid.torus(radius + 0.06, 0.1, TRIM, { p: face.at(u, y, 0.06), r: turn }, 12, 4);
  m.solid.box(radius * 2, 0.08, 0.06, FRAME, { p: face.at(u, y, 0.11), r: [0, face.ry, 0] });
  m.solid.box(0.08, radius * 2, 0.06, FRAME, { p: face.at(u, y, 0.11), r: [0, face.ry, 0] });
}

/** A roof with its ridge along X. The eaves hang over the front and back walls; the ends are wall. */
function roofAlongX(
  m: Parts,
  x0: number,
  x1: number,
  zc: number,
  halfDepth: number,
  baseY: number,
  rise: number,
  eave: number,
): void {
  const drop = (rise * eave) / halfDepth;
  const turn: V3 = [0, Math.PI / 2, 0];
  m.solid.prism(
    [
      [-halfDepth - eave, -drop],
      [halfDepth + eave, -drop],
      [0, rise],
    ],
    x1 - x0 - 0.1,
    ROOF,
    { p: [(x0 + x1) / 2, baseY, zc], r: turn },
  );
  const gable: Outline = [
    [-halfDepth, 0],
    [halfDepth, 0],
    [0, rise - 0.18],
  ];
  m.solid.prism(gable, 0.14, WALL_TOP, { p: [x0 + 0.05, baseY, zc], r: turn });
  m.solid.prism(gable, 0.14, WALL_TOP, { p: [x1 - 0.05, baseY, zc], r: turn });
}

/** A chimney that leans, with a wide cap and two pots. */
function chimney(m: Parts, base: V3, height: number, r: V3): void {
  m.solid.box(1.05, height, 1.05, [TINTS.stoneDark, TINTS.stone], { p: local(base, r, [0, height / 2, 0]), r });
  m.solid.rbox(1.45, 0.4, 1.45, 0.08, TRIM, { p: local(base, r, [0, height + 0.1, 0]), r });
  for (const dx of [-0.28, 0.28]) {
    m.solid.cyl(0.16, 0.2, 0.55, TINTS.woodDark, { p: local(base, r, [dx, height + 0.55, 0]), r }, 6);
  }
}

export function buildMansion(): Group {
  const m: Parts = { solid: new Sculpt(), ember: new Sculpt(), flame: new Sculpt(), spectral: new Sculpt() };
  const s = m.solid;
  const rng = seeded(1313);
  const pick = (): Light => {
    const v = rng();
    if (v < 0.24) return 'dark';
    return v < 0.66 ? 'ember' : 'flame';
  };

  // ---- the main block: two storeys under a steep roof ----
  s.box(14.5, 0.6, 10.5, TRIM_DARK, { p: [0, 0.3, 0] });
  s.box(14, 9, 10, WALL, { p: [0, 4.5, 0] });
  s.box(14.3, 0.25, 10.3, TRIM, { p: [0, 4.75, 0] });
  s.box(14.4, 0.3, 10.4, TRIM, { p: [0, 8.95, 0] });
  roofAlongX(m, -7, 7, 0, 5, 9, 5.6, 0.5);
  // Iron spikes along the ridge.
  for (let i = 0; i < 13; i += 1) {
    s.cone(0.12, 0.55 + (i % 3) * 0.08, FRAME, { p: [-6 + i, 14.85, 0], r: [0, 0, (rng() - 0.5) * 0.3] }, 4);
  }
  const mainFront = frontOf(5);
  for (const x of [-5.7, -3.9]) {
    tallWindow(m, mainFront, x, 1.5, 1.1, 2.5, pick(), x === -5.7 ? -1 : 0);
    tallWindow(m, mainFront, x, 5.5, 1.1, 2.4, pick());
  }
  for (const x of [3.9, 5.7]) tallWindow(m, mainFront, x, 1.5, 1.1, 2.5, pick());

  // The balcony on the right, with a tall lit door behind it.
  tallWindow(m, mainFront, 4.8, 5.2, 1.4, 2.9, 'ember');
  s.box(3.9, 0.25, 1.4, TRIM, { p: [4.8, 5.0, 5.7] });
  for (const x of [3.3, 6.3]) {
    s.box(0.2, 0.9, 1.0, TRIM_DARK, { p: [x, 4.5, 5.45], r: [0.5, 0, 0] });
  }
  s.box(3.9, 0.1, 0.1, FRAME, { p: [4.8, 6.05, 6.34] });
  for (let i = 0; i < 8; i += 1) {
    s.box(0.07, 0.95, 0.07, FRAME, { p: [2.95 + i * 0.53, 5.6, 6.34], r: [0, 0, i === 5 ? 0.2 : 0] });
  }
  for (const x of [2.9, 6.7]) {
    s.box(0.1, 0.1, 1.3, FRAME, { p: [x, 6.05, 5.7] });
    s.box(0.07, 0.95, 0.07, FRAME, { p: [x, 5.6, 5.7] });
  }

  // Two dormers in the front slope of the roof.
  for (const x of [-4.6, 4.3]) {
    s.box(1.5, 1.8, 1.9, WALL_TOP, { p: [x, 11.4, 2.95] });
    s.prism(
      [
        [-1.05, -0.1],
        [1.05, -0.1],
        [0, 0.95],
      ],
      2.3,
      ROOF,
      { p: [x, 12.3, 2.9] },
    );
    tallWindow(m, frontOf(3.9), x, 10.85, 0.8, 1.25, x < 0 ? 'flame' : 'dark');
  }
  chimney(m, [-4.2, 11, -1.6], 6.2, [-0.03, 0, 0.05]);

  // ---- the middle tower, with the front door at its foot ----
  s.box(5.4, 0.7, 5.4, TRIM_DARK, { p: [0, 0.35, 4.2] });
  s.box(5, 16.5, 5, WALL, { p: [0, 8.25, 4.2] });
  for (const y of [6.45, 10.9, 14.0]) s.box(5.3, 0.25, 5.3, TRIM, { p: [0, y, 4.2] });
  s.box(5.7, 0.5, 5.7, TRIM, { p: [0, 16.45, 4.2] });
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      s.cone(0.38, 1.5, ROOF, { p: [sx * 2.55, 17.4, 4.2 + sz * 2.55], r: [0, Math.PI / 4, 0], flat: true }, 4);
    }
  }
  // The spire leans, as if the wind had been at it for a hundred years.
  const spireBase: V3 = [0, 16.4, 4.2];
  const spireTurn: V3 = [0.04, Math.PI / 4, 0.07];
  s.lathe(
    [
      [3.9, 0],
      [3.1, 0.5],
      [1.7, 3.0],
      [0.7, 5.8],
      [0.15, 7.6],
      [0, 7.9],
    ],
    ROOF,
    { p: spireBase, r: spireTurn, flat: true },
    4,
  );
  // A weather vane on the tip: a rod, an arrow and a ball.
  const tip = local(spireBase, spireTurn, [0, 7.8, 0]);
  s.cyl(0.05, 0.05, 1.6, FRAME, { p: [tip[0], tip[1] + 0.7, tip[2]] }, 5);
  s.box(1.5, 0.07, 0.07, FRAME, { p: [tip[0], tip[1] + 1.0, tip[2]], r: [0, 0.5, 0] });
  s.cone(0.16, 0.36, FRAME, { p: local([tip[0], tip[1] + 1.0, tip[2]], [0, 0.5, 0], [0.85, 0, 0]), r: [0, 0.5, -Math.PI / 2] }, 4);
  s.box(0.4, 0.34, 0.04, FRAME, { p: local([tip[0], tip[1] + 1.0, tip[2]], [0, 0.5, 0], [-0.7, 0, 0]), r: [0, 0.5, 0] });
  s.ball(0.13, TRIM, { p: [tip[0], tip[1] + 1.56, tip[2]] }, 6, 4);

  const towerFront = frontOf(6.7);
  tallWindow(m, towerFront, 0, 7.2, 1.4, 3.0, 'ember');
  tallWindow(m, towerFront, -0.95, 11.5, 0.9, 2.2, 'flame');
  tallWindow(m, towerFront, 0.95, 11.5, 0.9, 2.2, pick());
  roundWindow(m, towerFront, 0, 15.2, 0.8, 'flame');
  tallWindow(m, leftOf(-2.5), 4.2, 11.5, 0.9, 2.2, pick());
  tallWindow(m, rightOf(2.5), 4.2, 11.5, 0.9, 2.2, 'ember');

  // The door, two lit side panes, and the porch over them.
  s.prism(archOutline(1.7, 3.0), 0.14, [TINTS.woodDark, TINTS.wood], { p: [0, 0.7, 6.72] });
  s.box(0.09, 2.2, 0.06, FRAME, { p: [0, 1.8, 6.82] });
  s.ball(0.07, TINTS.straw, { p: [0.22, 1.9, 6.84] }, 6, 4);
  for (const side of [-1, 1]) {
    s.box(0.16, 2.2, 0.2, TRIM, { p: [side * 0.95, 1.8, 6.76] });
    m.ember.box(0.36, 1.9, 0.1, TOKENS.ember, { p: [side * 1.4, 1.95, 6.72] });
    s.box(0.36, 0.07, 0.06, FRAME, { p: [side * 1.4, 2.1, 6.8] });
  }
  s.box(7.6, 0.7, 2.9, TRIM_DARK, { p: [0, 0.35, 8.1] });
  s.box(4.2, 0.46, 0.5, TRIM, { p: [0, 0.23, 9.78] });
  s.box(4.6, 0.23, 0.5, TRIM_DARK, { p: [0, 0.115, 10.05] });
  for (const x of [-3.4, -1.4, 1.4, 3.4]) {
    const tilt: V3 = [0, 0, x === 3.4 ? 0.035 : 0];
    s.box(0.6, 0.2, 0.6, TRIM, { p: [x, 0.8, 9.2] });
    s.cyl(0.17, 0.22, 2.9, [TINTS.stoneDark, TINTS.stoneLight], { p: [x, 2.35, 9.2], r: tilt }, 8);
    s.box(0.6, 0.2, 0.6, TRIM, { p: [x, 3.85, 9.2] });
  }
  s.box(7.9, 0.3, 3.1, TRIM_DARK, { p: [0, 4.1, 8.15] });
  s.prism(
    [
      [-4.2, 0],
      [4.2, 0],
      [0, 1.9],
    ],
    3.2,
    ROOF,
    { p: [0, 4.25, 8.15] },
  );
  // A lamp over the door.
  s.cyl(0.02, 0.02, 0.5, FRAME, { p: [0, 3.7, 8.6] }, 4);
  s.box(0.36, 0.06, 0.36, FRAME, { p: [0, 3.45, 8.6] });
  m.ember.box(0.28, 0.36, 0.28, TOKENS.ember, { p: [0, 3.24, 8.6] });
  s.box(0.36, 0.06, 0.36, FRAME, { p: [0, 3.03, 8.6] });

  // ---- the left wing: long and low, with a thin tower rising behind it ----
  s.box(7.9, 0.6, 8.1, TRIM_DARK, { p: [-10.75, 0.3, -0.5] });
  s.box(7.6, 6.6, 7.8, WALL, { p: [-10.8, 3.3, -0.5] });
  s.box(7.8, 0.2, 8.0, TRIM, { p: [-10.8, 3.6, -0.5] });
  roofAlongX(m, -14.6, -7, -0.5, 3.9, 6.6, 4, 0.45);
  const leftFront = frontOf(3.4);
  for (const x of [-13.1, -11.2, -9.3]) {
    tallWindow(m, leftFront, x, 1.3, 1.0, 2.0, pick(), x === -9.3 ? 1 : 0);
    tallWindow(m, leftFront, x, 3.9, 1.0, 1.9, pick());
  }
  const leftEnd = leftOf(-14.6);
  tallWindow(m, leftEnd, -2.6, 1.3, 1.0, 2.0, pick());
  tallWindow(m, leftEnd, 1.4, 1.3, 1.0, 2.0, 'ember');
  tallWindow(m, leftEnd, -0.6, 3.9, 1.0, 1.9, pick());
  roundWindow(m, leftEnd, -0.5, 8.2, 0.55, 'dark');
  chimney(m, [-13, 8, -1.8], 4.4, [0.02, 0, -0.06]);

  const thinBase: V3 = [-11.5, 0, -2.2];
  const thinTurn: V3 = [0, 0, -0.03];
  s.box(3.6, 13.2, 3.6, WALL, { p: local(thinBase, thinTurn, [0, 6.7, 0]), r: thinTurn });
  s.box(4.0, 0.4, 4.0, TRIM, { p: local(thinBase, thinTurn, [0, 13.2, 0]), r: thinTurn });
  s.lathe(
    [
      [2.95, 0],
      [2.3, 0.4],
      [1.1, 2.6],
      [0.35, 4.9],
      [0, 5.7],
    ],
    ROOF,
    { p: local(thinBase, thinTurn, [0, 13.2, 0]), r: [0.05, Math.PI / 4, -0.09], flat: true },
    4,
  );
  const thinFront = frontOf(-0.4);
  tallWindow(m, thinFront, -11.5 + 0.35, 10.9, 0.9, 1.7, 'flame');
  tallWindow(m, leftOf(-13.3 + 0.33), -2.2, 10.9, 0.9, 1.7, 'dark');

  // ---- the right wing: taller, with its gable to the front and the spectral attic window ----
  s.box(6.3, 0.6, 8.9, TRIM_DARK, { p: [10.05, 0.3, 0.3] });
  s.box(6, 8.2, 8.6, WALL, { p: [10, 4.1, 0.3] });
  s.box(6.2, 0.22, 8.8, TRIM, { p: [10, 4.45, 0.3] });
  s.prism(
    [
      [-3.45, -0.5],
      [3.45, -0.5],
      [0, 4.2],
    ],
    8.5,
    ROOF,
    { p: [10, 8.2, 0.3] },
  );
  s.prism(
    [
      [-3, 0],
      [3, 0],
      [0, 3.9],
    ],
    0.14,
    WALL_TOP,
    { p: [10, 8.2, 4.56] },
  );
  // Bargeboards along the two roof edges of the gable.
  for (const side of [-1, 1]) {
    s.box(5.9, 0.28, 0.3, TRIM_DARK, { p: [10 + side * 1.72, 10.12, 4.72], r: [0, 0, -side * Math.atan2(4.7, 3.45)] });
  }
  const rightFront = frontOf(4.6);
  roundWindow(m, rightFront, 10, 9.7, 0.7, 'spectral');
  for (const x of [8.3, 10.2]) {
    tallWindow(m, rightFront, x, 1.4, 1.1, 2.3, pick());
    tallWindow(m, rightFront, x, 5.0, 1.1, 2.3, x === 8.3 ? 'flame' : pick());
  }
  const rightEnd = rightOf(13);
  for (const z of [-2.6, 0.4]) {
    tallWindow(m, rightEnd, z, 1.4, 1.1, 2.3, pick());
    tallWindow(m, rightEnd, z, 5.0, 1.1, 2.3, pick(), z === 0.4 ? -1 : 0);
  }
  chimney(m, [11.4, 9.6, -1.4], 4.8, [0.05, 0, 0.04]);

  // ---- the round turret on the right corner, with a bent witch-hat roof ----
  const turretBase: V3 = [12.9, 0.15, 4.4];
  const turretTurn: V3 = [0.05, 0, -0.02];
  s.cyl(1.9, 2.0, 13.2, WALL, { p: local(turretBase, turretTurn, [0, 6.6, 0]), r: turretTurn }, 14);
  s.cyl(2.2, 2.3, 0.7, TRIM_DARK, { p: [12.9, 0.35, 4.4] }, 14);
  for (const y of [4.6, 9.2]) {
    s.torus(1.97, 0.13, TRIM, { p: local(turretBase, turretTurn, [0, y, 0]), r: turretTurn }, 14, 4);
  }
  s.lathe(
    [
      [2.65, 0],
      [2.15, 0.35],
      [1.45, 1.5],
      [0.8, 3.4],
      [0.36, 4.9],
    ],
    ROOF,
    { p: local(turretBase, turretTurn, [0, 13.0, 0]), r: turretTurn },
    14,
  );
  const hatBase = local(turretBase, turretTurn, [0, 13.0, 0]);
  s.tube(
    [
      local(hatBase, turretTurn, [0, 4.6, 0]),
      local(hatBase, turretTurn, [0.18, 5.5, 0.05]),
      local(hatBase, turretTurn, [0.75, 6.15, 0.15]),
      local(hatBase, turretTurn, [1.35, 6.05, 0.2]),
    ],
    (t) => 0.4 * (1 - 0.9 * t),
    ROOF,
    {},
    6,
    7,
  );
  // Three slit windows wind up the turret.
  const slits: ReadonlyArray<readonly [number, number, Light]> = [
    [-0.55, 2.2, 'ember'],
    [0.35, 6.2, 'flame'],
    [1.15, 10.4, 'ember'],
  ];
  for (const [angle, y, light] of slits) {
    const centre = local(turretBase, turretTurn, [0, y, 0]);
    const out = (distance: number, dy: number): V3 => [
      centre[0] + Math.sin(angle) * distance,
      centre[1] + dy,
      centre[2] + Math.cos(angle) * distance,
    ];
    const glass = glassOf(m, light);
    glass.sculpt.box(0.5, 1.6, 0.3, glass.tint, { p: out(1.92, 0), r: [0, angle, 0] });
    s.box(0.07, 1.6, 0.06, FRAME, { p: out(2.1, 0), r: [0, angle, 0] });
    s.box(0.8, 0.14, 0.4, TRIM, { p: out(2.0, -0.87), r: [0, angle, 0] });
    s.box(0.8, 0.14, 0.4, TRIM, { p: out(2.0, 0.87), r: [0, angle, 0] });
  }

  const group = new Group();
  group.name = 'mansion';
  const house = m.solid.mesh(matte());
  house.name = 'mansion-solid';
  const ember = m.ember.mesh(glowMaterial(TOKENS.ember, 2.6), true);
  ember.name = 'mansion-windows-ember';
  const flame = m.flame.mesh(glowMaterial(TINTS.flame, 2.2), true);
  flame.name = 'mansion-windows-flame';
  const spectral = m.spectral.mesh(glowMaterial(TOKENS.spectral, 2.6), true);
  spectral.name = 'mansion-attic';
  group.add(house, ember, flame, spectral);
  return group;
}
