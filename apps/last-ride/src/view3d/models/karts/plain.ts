// The plain kart: what an unknown racer id gets. A stone-grey box kart with a hooded dummy.

import { Sculpt } from '../kit';
import { ACCENTS, TINTS, TOKENS } from '../palette';
import { axles, exhaustPipes, lantern, steering, tailLights, tyreWheel } from './parts';
import type { KartSpec } from './rig';

export function plainKart(): KartSpec {
  const accent = ACCENTS.plain;
  const body = new Sculpt();
  const glow = new Sculpt();
  const brakes = new Sculpt();
  const front = { sculpt: tyreWheel(0.28, 0.24, TINTS.ironLight, accent), r: 0.28, x: 0.64, z: 0.76 };
  const rear = { sculpt: tyreWheel(0.32, 0.26, TINTS.ironLight, accent), r: 0.32, x: 0.65, z: -0.72 };
  axles(body, front, rear);
  body.rbox(0.84, 0.34, 2.1, 0.1, [TINTS.stoneDark, TINTS.stone], { p: [0, 0.42, 0] }, 2);
  body.rbox(0.6, 0.12, 0.7, 0.05, TINTS.stoneLight, { p: [0, 0.62, 0.62] });
  body.rbox(0.56, 0.4, 0.1, 0.05, TINTS.iron, { p: [0, 0.82, -0.56], r: [-0.14, 0, 0] });
  steering(body, [0, 0.95, 0.24], TINTS.ironLight);
  lantern(body, glow, [0, 0.82, 0.9], 0.17);
  tailLights({ body, brakes }, [
    [0.26, 0.42, -1.06],
    [-0.26, 0.42, -1.06],
  ]);
  const exhausts = exhaustPipes(body, [[0, 0.24, -1.06]]);

  const rider = new Sculpt();
  rider.lathe(
    [
      [0.3, 0.6],
      [0.27, 0.95],
      [0.2, 1.22],
      [0.1, 1.3],
    ],
    [TOKENS.ink3, TINTS.stoneDark],
    { p: [0, 0, -0.14] },
    12,
  );
  rider.ball(0.2, TINTS.stone, { p: [0, 1.5, -0.14] });

  return {
    body,
    glows: [{ sculpt: glow, color: accent }],
    rider,
    riderGlows: [],
    seat: [0, 0.62, -0.14],
    front,
    rear,
    brakes,
    exhausts,
    flame: TOKENS.spectral,
  };
}
