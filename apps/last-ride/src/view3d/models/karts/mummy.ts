// Tatters: a mummy driving a stone sarcophagus on solid stone wheels, arms straight out in
// front, with loose bandages streaming a long way behind.

import { Sculpt } from '../kit';
import type { V3 } from '../kit';
import { ACCENTS, TINTS, TOKENS, mix } from '../palette';
import { axles, grow, slab, stoneWheel, tailLights } from './parts';
import type { KartSpec } from './rig';

type Outline = ReadonlyArray<readonly [number, number]>;

// The sarcophagus from above, as [x, z]: a round head end forward, shoulders, then a taper to the feet.
const CASE: Outline = [
  [-0.18, 1.16],
  [-0.31, 1.02],
  [-0.3, 0.84],
  [-0.48, 0.62],
  [-0.46, 0.0],
  [-0.3, -1.04],
  [0.3, -1.04],
  [0.46, 0.0],
  [0.48, 0.62],
  [0.3, 0.84],
  [0.31, 1.02],
  [0.18, 1.16],
];

/** A loose strip of bandage along a path: a thin, four-sided ribbon. */
function strip(s: Sculpt, points: ReadonlyArray<V3>, width = 0.045): void {
  s.tube(points, (t) => width * (1 - t * 0.35), [TOKENS.boneDim, TINTS.wrap], undefined, 4, points.length * 3);
}

export function mummyKart(): KartSpec {
  const accent = ACCENTS.mummy;
  const body = new Sculpt();
  const glow = new Sculpt();
  const brakes = new Sculpt();
  const front = { sculpt: stoneWheel(0.28, 0.22), r: 0.28, x: 0.63, z: 0.8 };
  const rear = { sculpt: stoneWheel(0.34, 0.26), r: 0.34, x: 0.66, z: -0.7 };
  axles(body, front, rear, TINTS.wood);
  const stone = mix(TINTS.sand, TINTS.stoneLight, 0.35);
  const teal = TINTS.mossLight;

  slab(body, CASE, 0.22, 0.38, mix(stone, TOKENS.ink3, 0.35), 0.06);
  slab(body, grow(CASE, 0.93, 0.97), 0.58, 0.08, stone, 0.035);
  // Painted bands over the bonnet, like a striped headcloth, and a calm face on the nose.
  for (let i = 0; i < 4; i += 1) {
    body.rbox(0.74 - i * 0.03, 0.035, 0.07, 0.012, i % 2 === 0 ? teal : TINTS.straw, { p: [0, 0.675, 0.3 + i * 0.13] });
  }
  body.ball(0.2, [TINTS.sand, TINTS.straw], { p: [0, 0.66, 0.98], s: [1, 0.55, 1.05] }, 12, 8);
  body.rbox(0.07, 0.05, 0.18, 0.02, teal, { p: [0, 0.6, 1.14], r: [0.5, 0, 0] });
  for (const side of [-1, 1]) {
    glow.ball(0.04, 0xffffff, { p: [side * 0.08, 0.745, 1.06], s: [1.5, 0.5, 1] }, 6, 4);
    body.rbox(0.09, 0.3, 0.05, 0.02, teal, { p: [side * 0.24, 0.6, 0.98], r: [0, side * 0.5, side * 0.12] });
  }
  // Bandages round the case.
  body.rbox(1.08, 0.4, 0.13, 0.03, TINTS.wrap, { p: [0, 0.42, -0.16], r: [0, 0.1, 0] });
  body.rbox(0.9, 0.4, 0.11, 0.03, mix(TINTS.wrap, TOKENS.boneDim, 0.5), { p: [0, 0.42, -0.62], r: [0, -0.14, 0] });
  // A stone seat back, and two jars on the tail that the flames come out under.
  body.rbox(0.56, 0.44, 0.1, 0.04, stone, { p: [0, 0.86, -0.58], r: [-0.12, 0, 0] });
  const exhausts: V3[] = [];
  for (const side of [-1, 1]) {
    body.lathe(
      [
        [0, 0],
        [0.09, 0],
        [0.13, 0.08],
        [0.13, 0.2],
        [0.09, 0.29],
        [0.07, 0.31],
      ],
      [TINTS.strawDark, TINTS.sand],
      { p: [side * 0.25, 0.66, -0.86] },
      10,
    );
    body.ball(0.085, teal, { p: [side * 0.25, 1.0, -0.86], s: [1, 0.9, 1] }, 8, 6);
    body.cyl(0.055, 0.045, 0.24, TINTS.stoneDark, { p: [side * 0.2, 0.27, -1.0], r: [Math.PI / 2, 0, 0] }, 7);
    exhausts.push([side * 0.2, 0.27, -1.13]);
    // Strips of bandage streaming from the tail, fanning out so they show from behind.
    strip(body, [
      [side * 0.34, 0.5, -1.02],
      [side * 0.54, 0.72, -1.2],
      [side * 0.62, 0.54, -1.36],
      [side * 0.82, 0.68, -1.5],
    ], 0.055);
  }
  tailLights({ body, brakes }, [
    [0.24, 0.42, -1.1],
    [-0.24, 0.42, -1.1],
  ]);
  // A tiller bar he never holds.
  body.tube(
    [
      [0, 0.62, 0.32],
      [0, 0.9, 0.2],
    ],
    0.025,
    TINTS.wood,
    undefined,
    5,
  );

  // Tatters: wound in bands, two eyes in a dark slit, both arms out straight.
  const rider = new Sculpt();
  const riderGlow = new Sculpt();
  const cz = -0.2;
  const seam = mix(TOKENS.boneDim, TOKENS.ink3, 0.35);
  rider.lathe(
    [
      [0.27, 0.62],
      [0.25, 0.88],
      [0.27, 1.14],
      [0.2, 1.28],
      [0.1, 1.33],
    ],
    [TOKENS.boneDim, TINTS.wrap],
    { p: [0, 0, cz] },
    12,
  );
  const tilts = [0.18, -0.14, 0.1, -0.2];
  tilts.forEach((tilt, i) => {
    rider.torus(0.262 - i * 0.004, 0.018, seam, { p: [0, 0.76 + i * 0.13, cz], r: [tilt, 0, tilt * 0.6] }, 12, 4);
  });
  rider.ball(0.2, [TINTS.wrap, mix(TINTS.wrap, TOKENS.bone, 0.5)], { p: [0, 1.5, cz], s: [1, 1.08, 1] }, 12, 9);
  const turns = [-0.5, 0.35, -0.2];
  turns.forEach((tilt, i) => {
    rider.torus(0.2, 0.016, seam, { p: [0, 1.4 + i * 0.1, cz], r: [tilt * 0.6, 0, tilt], s: [1 - i * 0.04, 1, 1 - i * 0.04] }, 12, 4);
  });
  rider.rbox(0.26, 0.06, 0.06, 0.02, TOKENS.ink, { p: [0, 1.53, cz + 0.17] });
  for (const side of [-1, 1]) {
    riderGlow.ball(0.03, 0xffffff, { p: [side * 0.065, 1.53, cz + 0.2] }, 6, 4);
    rider.tube(
      [
        [side * 0.25, 1.2, cz],
        [side * 0.26, 1.24, 0.12],
        [side * 0.25, 1.2, 0.46],
      ],
      (t) => 0.07 - t * 0.012,
      [TOKENS.boneDim, TINTS.wrap],
      undefined,
      6,
      5,
    );
    rider.ball(0.07, TINTS.wrap, { p: [side * 0.25, 1.2, 0.48], s: [1, 0.8, 1.2] }, 7, 5);
    strip(rider, [
      [side * 0.25, 1.16, 0.4],
      [side * 0.27, 1.02, 0.36],
      [side * 0.24, 0.9, 0.3],
    ], 0.03);
  }
  // Long ends flying off the back of his head and shoulders. They fan out to both sides,
  // so from behind they read as ribbons and not as dots.
  strip(rider, [
    [-0.1, 1.58, cz - 0.17],
    [-0.34, 1.74, cz - 0.42],
    [-0.5, 1.6, cz - 0.7],
    [-0.72, 1.76, cz - 0.94],
    [-0.84, 1.62, cz - 1.12],
  ], 0.06);
  strip(rider, [
    [0.16, 1.36, cz - 0.16],
    [0.4, 1.32, cz - 0.38],
    [0.54, 1.48, cz - 0.64],
    [0.74, 1.34, cz - 0.86],
    [0.88, 1.46, cz - 1.02],
  ], 0.055);
  strip(rider, [
    [0.05, 1.68, cz - 0.08],
    [0.14, 1.83, cz - 0.26],
    [0.02, 1.78, cz - 0.48],
    [0.12, 1.84, cz - 0.66],
  ], 0.04);

  return {
    body,
    glows: [{ sculpt: glow, color: accent, strength: 3 }],
    rider,
    riderGlows: [{ sculpt: riderGlow, color: accent, strength: 3 }],
    seat: [0, 0.62, cz],
    front,
    rear,
    brakes,
    exhausts,
    flame: TOKENS.spectral,
  };
}
