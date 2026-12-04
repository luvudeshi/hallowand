// Baron Dusk: a vampire in a long black casket with a blood-red pinstripe, a pointed throne
// back and two bat wings. His tall red collar frames his head from behind.

import { Sculpt } from '../kit';
import { ACCENTS, TINTS, TOKENS, mix } from '../palette';
import { arm, axles, exhaustPipes, grow, slab, steering, tailLights, tyreWheel } from './parts';
import type { KartSpec } from './rig';

type Outline = ReadonlyArray<readonly [number, number]>;

// The casket from above, as [x, z]: long, with both ends drawn in.
const CASKET: Outline = [
  [-0.2, 1.16],
  [-0.42, 0.72],
  [-0.46, -0.5],
  [-0.3, -1.1],
  [0.3, -1.1],
  [0.46, -0.5],
  [0.42, 0.72],
  [0.2, 1.16],
];

// One bat wing seen from behind, as [x, y], for the +X side.
const WING: Outline = [
  [0.3, 0.56],
  [0.5, 0.68],
  [0.72, 0.7],
  [0.76, 0.92],
  [0.96, 1.0],
  [0.85, 1.14],
  [1.0, 1.46],
  [0.62, 1.3],
  [0.34, 0.84],
];

// A small bat for the back of the throne, as [x, y].
const BAT: Outline = [
  [0, -0.06],
  [0.07, -0.02],
  [0.12, -0.07],
  [0.2, 0.0],
  [0.22, 0.09],
  [0.12, 0.05],
  [0.05, 0.08],
  [0.04, 0.14],
  [0, 0.09],
  [-0.04, 0.14],
  [-0.05, 0.08],
  [-0.12, 0.05],
  [-0.22, 0.09],
  [-0.2, 0.0],
  [-0.12, -0.07],
  [-0.07, -0.02],
];

export function vampireKart(): KartSpec {
  const accent = ACCENTS.vampire;
  const body = new Sculpt();
  const glow = new Sculpt();
  const brakes = new Sculpt();
  const front = { sculpt: tyreWheel(0.27, 0.22, TOKENS.ink3, accent), r: 0.27, x: 0.63, z: 0.8 };
  const rear = { sculpt: tyreWheel(0.33, 0.27, TOKENS.ink3, accent), r: 0.33, x: 0.66, z: -0.72 };
  axles(body, front, rear);
  const lacquer = mix(TOKENS.ink2, TOKENS.ink3, 0.6);

  // The casket: black lacquer, a red pinstripe, a domed lid over the nose.
  slab(body, CASKET, 0.22, 0.36, lacquer, 0.06);
  slab(body, grow(CASKET, 1.035, 1.012), 0.52, 0.035, accent, 0.012);
  slab(body, grow(CASKET, 0.94, 0.98), 0.56, 0.06, mix(lacquer, TOKENS.ink, 0.4), 0.02);
  const lid: Outline = [
    [-0.14, 1.06],
    [-0.33, 0.7],
    [-0.35, 0.3],
    [0.35, 0.3],
    [0.33, 0.7],
    [0.14, 1.06],
  ];
  slab(body, lid, 0.6, 0.1, mix(lacquer, TOKENS.boneDim, 0.12), 0.045);
  body.prism(BAT, 0.03, accent, { p: [0, 0.715, 0.66], r: [Math.PI / 2, 0, 0], s: 1.2 });
  // Silver rails along the sides.
  for (const side of [-1, 1]) {
    body.rbox(0.035, 0.045, 0.7, 0.015, TOKENS.boneDim, { p: [side * 0.5, 0.4, 0.1] });
  }
  // The throne back: a tall pointed arch in red velvet with a dark frame, and a glowing bat behind.
  const arch: Outline = [
    [-0.3, 0.6],
    [-0.33, 1.2],
    [-0.2, 1.46],
    [0, 1.66],
    [0.2, 1.46],
    [0.33, 1.2],
    [0.3, 0.6],
  ];
  body.prism(arch, 0.09, lacquer, { p: [0, 0, -0.66] }, 0.02);
  body.prism(arch, 0.05, TINTS.cloth, { p: [0, 0.07, -0.6], s: [0.86, 0.9, 1] });
  glow.prism(BAT, 0.03, 0xffffff, { p: [0, 1.16, -0.725], s: 1.25 });
  body.ball(0.05, TOKENS.boneDim, { p: [0, 1.68, -0.66] }, 6, 4);

  // Bat wings on the back corners, swept back, with pale finger bones.
  for (const side of [-1, 1] as const) {
    const at = { p: [side * 0.02, 0, -0.84] as const, r: [0, side * 0.32, 0] as const, s: [side, 1, 1] as const };
    body.prism(WING, 0.03, [mix(TOKENS.ink3, TOKENS.ink, 0.3), mix(TINTS.cloth, accent, 0.25)], at);
    for (const tip of [WING[6], WING[4], WING[2]] as const) {
      const point = tip as readonly [number, number];
      body.tube(
        [
          [0.62, 1.3, 0],
          [point[0], point[1], 0],
        ],
        0.022,
        TOKENS.boneDim,
        at,
        4,
        1,
      );
    }
    body.tube(
      [
        [0.32, 0.72, 0],
        [0.62, 1.3, 0],
      ],
      0.03,
      TOKENS.boneDim,
      at,
      4,
      1,
    );
    // Red slits for headlights.
    glow.rbox(0.16, 0.05, 0.04, 0.015, 0xffffff, { p: [side * 0.2, 0.42, 1.02], r: [0, side * -0.46, side * 0.18] });
  }
  steering(body, [0, 0.95, 0.26], TOKENS.boneDim);
  tailLights({ body, brakes }, [
    [0.22, 0.42, -1.16],
    [-0.22, 0.42, -1.16],
  ], 0.08);
  const exhausts = exhaustPipes(body, [
    [0.3, 0.24, -1.1],
    [-0.3, 0.24, -1.1],
  ], TOKENS.boneDim, 0.055);

  // The Baron: a cape, a pale head with slick black hair, and that collar.
  const rider = new Sculpt();
  const riderGlow = new Sculpt();
  const cz = -0.2;
  const cape = mix(TOKENS.ink, TOKENS.ink3, 0.75);
  rider.lathe(
    [
      [0.32, 0.62],
      [0.29, 0.95],
      [0.22, 1.2],
      [0.1, 1.3],
    ],
    [TOKENS.ink, cape],
    { p: [0, 0, cz] },
    12,
  );
  // The collar: two red points, with a dark outer layer that leaves a red edge showing.
  const collar: Outline = [
    [0, 1.12],
    [0.3, 1.16],
    [0.42, 1.78],
    [0.2, 1.52],
    [0, 1.42],
  ];
  const outer: Outline = [
    [0, 1.1],
    [0.27, 1.14],
    [0.36, 1.64],
    [0.18, 1.44],
    [0, 1.36],
  ];
  for (const side of [-1, 1] as const) {
    rider.prism(collar, 0.035, accent, { p: [0, 0, cz - 0.2], r: [0, side * -0.5, 0], s: [side, 1, 1] });
    rider.prism(outer, 0.03, cape, { p: [0, 0, cz - 0.235], r: [0, side * -0.5, 0], s: [side, 1, 1] });
  }
  rider.ball(0.175, TOKENS.bone, { p: [0, 1.5, cz + 0.02], s: [0.95, 1.08, 1] }, 12, 8);
  rider.ball(0.185, TOKENS.ink, { p: [0, 1.545, cz - 0.03], s: [0.98, 0.95, 1] }, 12, 8);
  rider.cone(0.07, 0.14, TOKENS.ink, { p: [0, 1.6, cz + 0.15], r: [Math.PI - 0.5, 0, 0] }, 4);
  for (const side of [-1, 1]) {
    rider.cone(0.04, 0.14, TOKENS.bone, { p: [side * 0.18, 1.56, cz + 0.02], r: [0, 0, side * -0.6] }, 4);
    riderGlow.ball(0.024, 0xffffff, { p: [side * 0.065, 1.5, cz + 0.18] }, 5, 4);
    rider.cone(0.014, 0.05, TOKENS.bone, { p: [side * 0.035, 1.39, cz + 0.16], r: [Math.PI, 0, 0] }, 4);
  }
  // A red bow tie and two arms to the wheel.
  rider.rbox(0.16, 0.06, 0.04, 0.015, accent, { p: [0, 1.28, cz + 0.13] });
  arm(rider, [0.24, 1.2, cz], [0.34, 1.0, 0.1], [0.14, 0.97, 0.28], cape, TOKENS.bone, 0.06);
  arm(rider, [-0.24, 1.2, cz], [-0.34, 1.0, 0.1], [-0.14, 0.97, 0.28], cape, TOKENS.bone, 0.06);

  return {
    body,
    glows: [{ sculpt: glow, color: accent, strength: 3.2 }],
    rider,
    riderGlows: [{ sculpt: riderGlow, color: accent }],
    seat: [0, 0.62, cz],
    front,
    rear,
    brakes,
    exhausts,
    flame: TOKENS.spectral,
  };
}
