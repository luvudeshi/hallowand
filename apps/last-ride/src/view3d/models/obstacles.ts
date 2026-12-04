// The things that sit on the road: one model for each kind in OBSTACLE_SPECS.
// Each is sized to its spec's half width, so what the player sees is what they hit.
// The player drives towards +Z, so every face here looks towards -Z.

import { Group } from 'three';
import type { Vector3 } from 'three';
import { OBSTACLE_SPECS } from '../../logic/obstacles';
import { Sculpt, glowMaterial, matte } from './kit';
import type { Tint } from './kit';
import { TINTS, TOKENS, mix } from './palette';

type Outline = ReadonlyArray<readonly [number, number]>;

function halfWidthOf(kind: keyof typeof OBSTACLE_SPECS): number {
  return OBSTACLE_SPECS[kind].halfWidth;
}

/** Bend a round ball into a pumpkin: ribs round the middle, flat on top, a dimple at each end. */
function pumpkinWarp(r: number, ribs: number): (v: Vector3) => void {
  return (v) => {
    const out = Math.hypot(v.x, v.z) / r;
    const bulge = 1 + 0.06 * Math.cos(Math.atan2(v.z, v.x) * ribs);
    v.x *= bulge;
    v.z *= bulge;
    v.y *= 0.82 * (0.85 + 0.15 * Math.min(1, out * 1.5));
  };
}

/** Press a flat carved shape onto the -Z side of a pumpkin of radius `r`, a little proud of the skin. */
function carveWarp(r: number): (v: Vector3) => void {
  return (v) => {
    const inside = 1 - (v.x / r) ** 2 - (v.y / (r * 0.8)) ** 2;
    const surface = r * Math.sqrt(Math.max(0.05, inside));
    v.z = -(v.z < 0 ? 1.085 : 0.8) * surface;
  };
}

function flip(outline: Outline): Outline {
  return outline.map((p) => [-p[0], p[1]] as const).reverse();
}

function buildPumpkin(): Group {
  const half = halfWidthOf('pumpkin');
  const k = half / 0.7;
  const solid = new Sculpt();
  const face = new Sculpt();
  const skin: Tint = [TINTS.pumpkinDark, TINTS.pumpkin];

  // The big one, a touch left of centre, with room for a small dark one beside it.
  const r = 0.47 * k;
  const cx = -0.19 * k;
  const cy = r * 0.74;
  solid.ball(r, skin, { p: [cx, cy, 0], warp: pumpkinWarp(r, 8) }, 24, 10);
  solid.tube(
    [
      [cx, cy + r * 0.62, 0],
      [cx + r * 0.04, cy + r * 0.86, 0.01],
      [cx + r * 0.2, cy + r * 1.04, 0.05],
      [cx + r * 0.42, cy + r * 1.06, 0.08],
    ],
    (t) => r * (0.13 - 0.07 * t),
    [TINTS.moss, TINTS.mossLight],
    {},
    6,
    6,
  );
  // A curl of vine on the ground at the front.
  solid.tube(
    [
      [cx + r * 0.5, 0.03, -r * 0.9],
      [cx + r * 0.95, 0.05, -r * 1.05],
      [cx + r * 1.2, 0.12, -r * 0.8],
      [cx + r * 1.05, 0.2, -r * 0.62],
      [cx + r * 0.9, 0.14, -r * 0.74],
    ],
    (t) => r * (0.045 - 0.025 * t),
    TINTS.mossLight,
    {},
    5,
    8,
  );

  // The carved face: slanted eyes, a notch of a nose and a grin full of teeth.
  const u = r / 0.5;
  const scale = (outline: Outline): Outline => outline.map((p) => [p[0] * u, p[1] * u] as const);
  const eye: Outline = [
    [0.06, 0.05],
    [0.3, 0.09],
    [0.27, 0.25],
  ];
  const nose: Outline = [
    [-0.045, -0.07],
    [0.045, -0.07],
    [0, 0.02],
  ];
  const grin: Outline = [
    [-0.33, -0.08],
    [-0.23, -0.16],
    [-0.15, -0.1],
    [-0.07, -0.18],
    [0, -0.12],
    [0.07, -0.18],
    [0.15, -0.1],
    [0.23, -0.16],
    [0.33, -0.08],
    [0.25, -0.23],
    [0.12, -0.29],
    [0.05, -0.24],
    [-0.02, -0.3],
    [-0.13, -0.28],
    [-0.25, -0.23],
  ];
  const carve = { p: [cx, cy, 0] as const, warp: carveWarp(r) };
  face.prism(scale(eye), 0.04, TOKENS.ember, carve);
  face.prism(scale(flip(eye)), 0.04, TOKENS.ember, carve);
  face.prism(scale(nose), 0.04, TOKENS.ember, carve);
  face.prism(scale(grin), 0.04, TOKENS.ember, carve);

  // The small dark one, leaning on its big brother.
  const r2 = 0.24 * k;
  const cx2 = 0.43 * k;
  solid.ball(
    r2,
    [mix(TINTS.pumpkinDark, TOKENS.ink, 0.3), TINTS.pumpkinDark],
    { p: [cx2, r2 * 0.74, -0.12 * k], r: [0.1, 0.6, -0.16], warp: pumpkinWarp(r2, 8) },
    16,
    8,
  );
  solid.tube(
    [
      [cx2 + 0.02, r2 * 1.32, -0.12 * k],
      [cx2 + 0.05, r2 * 1.62, -0.11 * k],
      [cx2 + 0.1, r2 * 1.78, -0.08 * k],
    ],
    (t) => r2 * (0.13 - 0.06 * t),
    TINTS.moss,
    {},
    5,
    4,
  );

  const group = new Group();
  group.name = 'obstacle-pumpkin';
  const body = solid.mesh(matte());
  body.name = 'pumpkin-solid';
  const glow = face.mesh(glowMaterial(TOKENS.ember, 3), true);
  glow.name = 'pumpkin-face';
  group.add(body, glow);
  return group;
}

function buildHeadstone(): Group {
  const half = halfWidthOf('headstone');
  const k = half / 0.8;
  const mound = new Sculpt();
  const slab = new Sculpt();

  // A mound of turned earth, wide and low, with a few clods.
  mound.lathe(
    [
      [0.78 * k, 0],
      [0.72 * k, 0.07],
      [0.5 * k, 0.19],
      [0.2 * k, 0.27],
      [0, 0.29],
    ],
    [TINTS.woodDark, mix(TINTS.woodDark, TINTS.moss, 0.6)],
    { s: [1, 1, 0.6] },
    14,
  );
  mound.rbox(0.2 * k, 0.14, 0.18, 0.04, TINTS.woodDark, { p: [0.52 * k, 0.13, -0.36], r: [0.3, 0.5, 0.2] });
  mound.rbox(0.14 * k, 0.1, 0.13, 0.03, TINTS.woodDark, { p: [-0.6 * k, 0.09, -0.28], r: [0.2, 1.1, -0.3] });
  // The corner that broke off, lying in front.
  mound.rbox(0.26 * k, 0.16, 0.2, 0.04, [TINTS.stoneDark, TINTS.stone], {
    p: [0.34 * k, 0.17, -0.42],
    r: [0.5, 0.4, 0.9],
    flat: true,
  });

  // The slab, in its own space with its foot at the origin. The top right corner is broken off.
  const w = 0.65 * k;
  const outline: Outline = [
    [-w, 0],
    [w, 0],
    [w, 0.85],
    [w * 0.92, 0.98],
    [w * 0.65, 1.0],
    [w * 0.55, 1.14],
    [0, 1.25],
    [-w * 0.5, 1.196],
    [-w * 0.866, 1.05],
    [-w, 0.85],
  ];
  slab.prism(outline, 0.24, [TINTS.stoneDark, TINTS.stoneLight], {}, 0.03);
  const carved = mix(TINTS.stoneDark, TOKENS.ink, 0.45);
  const front = -(0.12 + 0.006);
  // A small cross, cut into the face.
  slab.box(0.09 * k, 0.5, 0.02, carved, { p: [-0.12 * k, 0.72, front] });
  slab.box(0.34 * k, 0.09, 0.02, carved, { p: [-0.12 * k, 0.8, front] });
  // A crack running down from the broken corner.
  slab.prism(
    [
      [w * 0.53, 1.12],
      [w * 0.42, 0.93],
      [w * 0.54, 0.78],
      [w * 0.38, 0.56],
      [w * 0.46, 0.4],
      [w * 0.5, 0.4],
      [w * 0.45, 0.56],
      [w * 0.61, 0.78],
      [w * 0.49, 0.93],
      [w * 0.59, 1.12],
    ],
    0.02,
    carved,
    { p: [0, 0, front] },
  );
  // Moss along the foot.
  slab.rbox(1.24 * k, 0.16, 0.28, 0.05, TINTS.moss, { p: [0, 0.06, 0] });

  const group = new Group();
  group.name = 'obstacle-headstone';
  const earth = mound.mesh(matte());
  earth.name = 'headstone-mound';
  const stone = slab.mesh(matte());
  stone.name = 'headstone-slab';
  // Tilted back and to one side, as if the ground gave way under it.
  stone.position.set(0.03 * k, 0.2, 0.02);
  stone.rotation.set(0.3, 0, 0.1);
  group.add(earth, stone);
  return group;
}

function buildGhost(): Group {
  const half = halfWidthOf('ghost');
  const k = half / 0.8;
  const sheet = new Sculpt();
  const face = new Sculpt();
  const lift = 0.4;
  const pale = mix(TOKENS.spectral, TOKENS.bone, 0.5);

  // A sheet with nobody under it: narrow shoulders, a wide hem that ripples.
  sheet.lathe(
    [
      [0.52 * k, 0],
      [0.47 * k, 0.25],
      [0.4 * k, 0.6],
      [0.36 * k, 0.9],
      [0.33 * k, 1.1],
      [0.24 * k, 1.27],
      [0.1 * k, 1.36],
      [0, 1.38],
    ],
    pale,
    {
      p: [0, lift, 0],
      warp: (v) => {
        const low = Math.max(0, 1 - v.y / 0.55);
        const angle = Math.atan2(v.z, v.x);
        const ripple = 1 + 0.12 * low * Math.cos(angle * 7);
        v.x *= ripple;
        v.z *= ripple;
        v.y += 0.07 * low * (1 + Math.cos(angle * 7 + 1.3));
        // The hem trails behind a little, as if it were drifting forward.
        v.z += 0.1 * low * low;
      },
    },
    21,
  );
  // Arms up.
  for (const side of [-1, 1]) {
    sheet.tube(
      [
        [side * 0.3 * k, lift + 0.92, -0.02],
        [side * 0.52 * k, lift + 1.02, -0.06],
        [side * 0.66 * k, lift + 1.24, -0.1],
        [side * 0.68 * k, lift + 1.46, -0.1],
      ],
      (t) => 0.11 * k * (1 - 0.35 * t),
      pale,
      {},
      6,
      6,
    );
  }

  // Two long eyes and a round mouth, dark holes on the bright sheet.
  const ink = TOKENS.ink;
  for (const side of [-1, 1]) {
    face.ball(0.075 * k, ink, { p: [side * 0.13 * k, lift + 1.08, -0.325 * k], s: [1, 1.5, 0.4], r: [0, 0, side * 0.22] }, 8, 6);
  }
  face.ball(0.085 * k, ink, { p: [0, lift + 0.85, -0.36 * k], s: [0.9, 1.35, 0.4] }, 8, 6);

  const group = new Group();
  group.name = 'obstacle-ghost';
  const body = sheet.mesh(glowMaterial(pale, 2), true);
  body.name = 'ghost-sheet';
  const holes = face.mesh(matte());
  holes.name = 'ghost-face';
  holes.castShadow = false;
  group.add(body, holes);
  return group;
}

function buildLantern(): Group {
  const half = halfWidthOf('lantern');
  const k = half / 1.0;
  const solid = new Sculpt();
  const glow = new Sculpt();
  const iron: Tint = [TINTS.iron, TINTS.ironLight];
  const base = 0.78;

  // A six-sided iron lantern, hanging in the air.
  solid.cone(0.06, 0.12, TINTS.ironLight, { p: [0, base - 0.08, 0], r: [Math.PI, 0, 0] }, 6);
  solid.cyl(0.2, 0.16, 0.06, iron, { p: [0, base, 0], flat: true }, 6);
  for (let i = 0; i < 6; i += 1) {
    const angle = (i / 6) * Math.PI * 2;
    solid.box(0.026, 0.44, 0.026, TINTS.ironLight, {
      p: [Math.sin(angle) * 0.175, base + 0.25, Math.cos(angle) * 0.175],
      r: [0, angle, 0],
    });
  }
  solid.cyl(0.22, 0.22, 0.05, iron, { p: [0, base + 0.49, 0], flat: true }, 6);
  solid.lathe(
    [
      [0.28, base + 0.5],
      [0.2, base + 0.57],
      [0.1, base + 0.67],
      [0.04, base + 0.75],
      [0, base + 0.77],
    ],
    [TINTS.ironLight, TINTS.stone],
    { flat: true },
    6,
  );
  solid.torus(0.07, 0.016, TINTS.stone, { p: [0, base + 0.83, 0], r: [Math.PI / 2, 0, 0] }, 10, 4);

  // The soul inside: a small flame shape.
  glow.lathe(
    [
      [0, base + 0.05],
      [0.1, base + 0.12],
      [0.13, base + 0.22],
      [0.09, base + 0.34],
      [0.03, base + 0.42],
      [0, base + 0.45],
    ],
    TOKENS.spectral,
    {},
    8,
  );
  // A ring on the ground shows how wide the pick-up is, and four sparks say it is a gift.
  glow.torus(0.9 * k, 0.025, TOKENS.spectral, { p: [0, 0.035, 0] }, 32, 4);
  for (let i = 0; i < 4; i += 1) {
    const angle = (i / 4) * Math.PI * 2 + 0.5;
    glow.ball(
      0.05,
      TOKENS.spectral,
      { p: [Math.sin(angle) * 0.45 * k, base + 0.1 + (i % 2) * 0.4, Math.cos(angle) * 0.45 * k], s: [0.7, 1.4, 0.7] },
      4,
      2,
    );
  }

  const group = new Group();
  group.name = 'obstacle-lantern';
  const cage = solid.mesh(matte());
  cage.name = 'lantern-solid';
  const soul = glow.mesh(glowMaterial(TOKENS.spectral, 3), true);
  soul.name = 'lantern-glow';
  group.add(cage, soul);
  return group;
}

const BUILDERS: Readonly<Record<keyof typeof OBSTACLE_SPECS, () => Group>> = {
  pumpkin: buildPumpkin,
  headstone: buildHeadstone,
  ghost: buildGhost,
  lantern: buildLantern,
};

/** `kind` is a key of OBSTACLE_SPECS in apps/last-ride/src/logic. An unknown kind gives a tombstone. Never throws. */
export function buildObstacle(kind: string): Group {
  const known = typeof kind === 'string' && Object.prototype.hasOwnProperty.call(BUILDERS, kind);
  const build = known ? BUILDERS[kind as keyof typeof OBSTACLE_SPECS] : buildHeadstone;
  return build();
}
