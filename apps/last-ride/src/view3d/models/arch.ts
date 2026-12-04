// The bone arch over the start line. The road runs along Z and the arch spans X.
// Two posts of bundled bones stand outside the road. Four great tusks spring from them
// and meet under a horned skull with glowing eyes. Two lanterns hang from the span.
// The number of parts never changes with the road width, so the triangle count is steady.

import { Group } from 'three';
import { Sculpt, glowMaterial, matte } from './kit';
import type { Tint, V3 } from './kit';
import { TINTS, TOKENS, mix } from './palette';

const DEFAULT_WIDTH = 12;
const MIN_WIDTH = 4;
const MAX_WIDTH = 40;
const SPRING = 4.9; // where the span leaves the posts, metres up
const RISE = 2.5; // how far the span climbs from there to the middle

const BONE: Tint = [TINTS.boneShade, TOKENS.bone];
const SOCKET = mix(TOKENS.ink, TOKENS.ink3, 0.4);

function widthOf(roadWidth: number): number {
  if (typeof roadWidth !== 'number' || !Number.isFinite(roadWidth) || roadWidth <= 0) return DEFAULT_WIDTH;
  return Math.max(MIN_WIDTH, Math.min(MAX_WIDTH, roadWidth));
}

/** The thickness of a bone along its length: a slim shaft that flares into a knuckle at each end. */
function boneRadius(shaft: number): (t: number) => number {
  return (t) => {
    const end = Math.min(t, 1 - t);
    return shaft * (1 + 0.8 * Math.exp(-((end / 0.1) ** 2)));
  };
}

/** A skull with a face on each listed side (1 looks to +Z, -1 to -Z). */
function skull(solid: Sculpt, at: V3, size: number, faces: ReadonlyArray<1 | -1>, around = 8, up = 5): void {
  const [x, y, z] = at;
  solid.ball(size, BONE, { p: [x, y, z], s: [1, 0.92, 1] }, around, up);
  solid.box(size * 1.0, size * 0.5, size * 1.06, TINTS.boneShade, { p: [x, y - size * 0.85, z] });
  for (const face of faces) {
    for (const side of [-1, 1]) {
      solid.ball(size * 0.26, SOCKET, { p: [x + side * size * 0.38, y + size * 0.02, z + face * size * 0.8], s: [1, 1.15, 0.5] }, 5, 3);
    }
    solid.cone(size * 0.12, size * 0.22, SOCKET, { p: [x, y - size * 0.36, z + face * size * 0.9] }, 3);
    solid.box(size * 0.72, size * 0.09, 0.02, SOCKET, { p: [x, y - size * 0.82, z + face * (size * 0.53 + 0.006)] });
  }
}

/** An iron lantern with ember glass, hanging from `top`. It is 0.94 m from `top` to its foot. */
function lantern(solid: Sculpt, glass: Sculpt, top: V3): void {
  const [x, y, z] = top;
  const iron: Tint = [TINTS.iron, TINTS.ironLight];
  solid.torus(0.08, 0.02, TINTS.ironLight, { p: [x, y - 0.07, z], r: [Math.PI / 2, 0, 0] }, 8, 3);
  solid.cone(0.32, 0.26, iron, { p: [x, y - 0.27, z], r: [0, Math.PI / 4, 0], flat: true }, 4);
  solid.box(0.46, 0.05, 0.46, TINTS.ironLight, { p: [x, y - 0.41, z] });
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      solid.box(0.04, 0.46, 0.04, TINTS.ironLight, { p: [x + sx * 0.2, y - 0.66, z + sz * 0.2] });
    }
  }
  solid.box(0.46, 0.06, 0.46, iron, { p: [x, y - 0.91, z] });
  glass.box(0.33, 0.44, 0.33, TOKENS.ember, { p: [x, y - 0.66, z] });
}

/** Bone arch over the road. Origin at the road centre on the ground. A bad width uses 12 m. Never throws. */
export function buildArch(roadWidth: number): Group {
  const width = widthOf(roadWidth);
  const half = width / 2;
  const post = half + 0.9;
  const solid = new Sculpt();
  const eyes = new Sculpt();
  const lamps = new Sculpt();
  const lanternSpots: V3[] = [];

  // A point on the span: a quarter of an oval from a post top (theta 0) to the middle (theta 90 degrees).
  const spanAt = (side: number, theta: number, z: number): V3 => [
    side * post * Math.cos(theta),
    SPRING + RISE * Math.sin(theta),
    z,
  ];
  // How far the front and back tusks stand apart at a place on the span.
  const spread = (theta: number): number => {
    const t = theta / (Math.PI / 2);
    return 0.42 * (1 - t) + 0.14 * t;
  };
  const thetaAtX = (x: number): number => Math.acos(Math.max(0, Math.min(1, x / post)));

  for (const side of [-1, 1] as const) {
    const px = side * post;

    // The post: a stone foot, three long bones bound with rope, and a big knuckle on top.
    solid.cyl(0.6, 0.72, 0.5, [TINTS.stoneDark, TINTS.stone], { p: [px, 0.25, 0], flat: true }, 6);
    for (let i = 0; i < 3; i += 1) {
      const angle = (i / 3) * Math.PI * 2;
      const bx = Math.cos(angle) * 0.22;
      const bz = Math.sin(angle) * 0.22;
      solid.tube(
        [
          [px + bx, 0.45, bz],
          [px + bx * 1.25, 2.7, bz * 1.25],
          [px + bx, 4.95, bz],
        ],
        boneRadius(0.17),
        BONE,
        {},
        5,
        5,
      );
    }
    for (const y of [1.55, 3.75]) {
      solid.torus(0.38, 0.065, TINTS.strawDark, { p: [px, y, 0], r: [0.06, 0, side * 0.05] }, 6, 3);
    }
    solid.ball(0.47, BONE, { p: [px, SPRING + 0.1, 0], s: [1, 0.85, 1.15] }, 6, 4);
    // A skull at the foot, looking each way along the road.
    skull(solid, [px, 0.84, -0.52], 0.3, [-1]);
    skull(solid, [px, 0.84, 0.52], 0.3, [1]);

    // Two tusks, front and back, thick at the post and slim where they meet.
    for (const face of [-1, 1]) {
      const points: V3[] = [];
      const steps = 7;
      for (let k = 0; k <= steps; k += 1) {
        const theta = (k / steps) * (Math.PI / 2 - 0.04);
        points.push(spanAt(side, theta, face * spread(theta)));
      }
      solid.tube(points, (t) => (0.27 - 0.15 * t) * (1 + 0.45 * Math.exp(-((t / 0.07) ** 2))), BONE, {}, 6, 8);
    }

    // Cross bones tie the two tusks together. The upper one carries the lantern.
    const lanternX = half * 0.5;
    const lanternTheta = thetaAtX(lanternX);
    for (const theta of [0.42, lanternTheta]) {
      const [x, y] = spanAt(side, theta, 0);
      const reach = spread(theta) + 0.2;
      solid.tube(
        [
          [x, y, -reach],
          [x, y - 0.03, 0],
          [x, y, reach],
        ],
        boneRadius(0.085),
        BONE,
        {},
        5,
        5,
      );
    }

    // Two small skulls ride on top of the span.
    for (const x of [0.22 * post + 0.5, 0.66 * post]) {
      const theta = thetaAtX(x);
      const [sx, sy] = spanAt(side, theta, 0);
      skull(solid, [sx, sy + 0.47, 0], 0.3, [-1, 1]);
    }

    // The lantern, on a short chain.
    const [lx, ly] = spanAt(side, lanternTheta, 0);
    solid.cyl(0.025, 0.025, 0.7, TINTS.ironLight, { p: [lx, ly - 0.4, 0] }, 6);
    lantern(solid, lamps, [lx, ly - 0.75, 0]);
    lanternSpots.push([lx, ly - 1.41, 0]);
  }

  // The great skull at the top, with a face each way and horns that curl up and out.
  const top = SPRING + RISE + 0.15;
  solid.ball(0.62, BONE, { p: [0, top, 0], s: [1, 0.95, 0.85] }, 12, 8);
  solid.rbox(0.72, 0.42, 0.62, 0.1, [TINTS.boneShade, TOKENS.bone], { p: [0, top - 0.52, 0] });
  for (const face of [-1, 1]) {
    for (const side of [-1, 1]) {
      solid.ball(0.17, SOCKET, { p: [side * 0.24, top + 0.04, face * 0.455], s: [1, 1.1, 0.42] }, 6, 4);
      eyes.ball(0.085, TOKENS.spectral, { p: [side * 0.24, top + 0.04, face * 0.5] }, 6, 4);
    }
    solid.cone(0.07, 0.16, SOCKET, { p: [0, top - 0.24, face * 0.5] }, 3);
    solid.box(0.52, 0.07, 0.02, SOCKET, { p: [0, top - 0.56, face * 0.316] });
  }
  for (const side of [-1, 1]) {
    solid.tube(
      [
        [side * 0.48, top + 0.2, 0],
        [side * 0.95, top + 0.3, 0],
        [side * 1.25, top + 0.7, 0],
        [side * 1.18, top + 1.2, 0],
      ],
      (t) => 0.17 * (1 - 0.88 * t),
      [TINTS.boneShade, TOKENS.bone],
      {},
      6,
      6,
    );
  }

  const group = new Group();
  group.name = 'arch';
  const bones = solid.mesh(matte());
  bones.name = 'arch-solid';
  const gaze = eyes.mesh(glowMaterial(TOKENS.spectral, 3), true);
  gaze.name = 'arch-eyes';
  const glass = lamps.mesh(glowMaterial(TOKENS.ember, 3), true);
  glass.name = 'arch-lanterns';
  group.add(bones, gaze, glass);
  // Where the two lanterns hang, so the world can fake their light.
  group.userData.lanterns = lanternSpots;
  return group;
}
