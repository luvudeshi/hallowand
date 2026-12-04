// Everything that stands on or beside the road, drawn in code: obstacles,
// lanterns, roadside pieces for the four sections, the bone arch and the
// floating candles. Units are metres, origin bottom centre, y up is negative.

import { box, flame, glow, lantern, line, oval, poly, pumpkin } from './art-kit';
import type { Ctx } from './art-kit';
import { TINTS, TOKENS, alpha, mix } from './palette';
import { makeRandom } from './rand';
import type { ObstacleKind } from './ride';
import type { SceneryKind } from './roadside';

/** One piece of art: its box in metres and how to draw it. */
export interface Piece {
  w: number; // metres wide, centred on x = 0
  h: number; // metres above the ground line
  base: number; // metres drawn below the ground line (shadow, glow)
  ppm: number; // bitmap pixels per metre
  variants: number; // how many looks it has
  draw(c: Ctx, variant: number): void;
}

const BARK = mix(TOKENS.ink3, TOKENS.boneDim, 0.2);
const BARK_LIGHT = mix(TOKENS.ink3, TOKENS.bone, 0.36);
const SHADOW = alpha(TOKENS.ink, 0.55);

function groundShadow(c: Ctx, halfWidth: number): void {
  oval(c, 0, 0.02, halfWidth, halfWidth * 0.16, SHADOW);
}

// ---------- trees ----------

function limb(c: Ctx, rnd: () => number, x: number, y: number, angle: number, length: number, width: number, depth: number): void {
  const x2 = x + Math.sin(angle) * length;
  const y2 = y - Math.cos(angle) * length;
  line(c, x + width * 0.3, y, x2 + width * 0.3, y2, BARK_LIGHT, width);
  line(c, x, y, x2, y2, BARK, width);
  if (depth <= 0) return;
  const twigs = rnd() < 0.35 ? 3 : 2;
  for (let i = 0; i < twigs; i += 1) {
    const spread = (i / (twigs - 1) - 0.5) * 1.3 + (rnd() - 0.5) * 0.5;
    limb(c, rnd, x2, y2, angle + spread, length * (0.58 + rnd() * 0.2), width * 0.6, depth - 1);
  }
}

function deadTree(c: Ctx, variant: number, withLantern: boolean): void {
  const rnd = makeRandom(900 + variant * 31 + (withLantern ? 7 : 0));
  groundShadow(c, 0.9);
  // Roots.
  poly(c, [-0.45, 0, -0.16, -0.5, 0.16, -0.5, 0.5, 0, 0.2, -0.1, 0, 0, -0.2, -0.08], BARK);
  limb(c, rnd, 0, -0.3, (rnd() - 0.5) * 0.24, 1.7, 0.3, 4);
  if (withLantern) {
    // One long bough over the road with a lantern on a chain.
    c.beginPath();
    c.moveTo(0.05, -1.7);
    c.quadraticCurveTo(0.9, -2.9, 1.9, -2.6);
    c.strokeStyle = BARK;
    c.lineWidth = 0.14;
    c.lineCap = 'round';
    c.stroke();
    line(c, 1.7, -2.62, 1.7, -2.2, TINTS.stone, 0.025);
    lantern(c, 1.7, -2.24, 0.62);
  }
}

// ---------- graveyard ----------

function headstone(c: Ctx, variant: number): void {
  const lean = [-0.09, 0.06, 0.12, -0.05][variant % 4] ?? 0;
  groundShadow(c, 0.5);
  c.save();
  c.rotate(lean);
  const g = c.createLinearGradient(-0.4, 0, 0.4, 0);
  g.addColorStop(0, TINTS.stone);
  g.addColorStop(1, TINTS.stoneDark);
  c.fillStyle = g;
  c.beginPath();
  if (variant % 4 === 0) {
    c.moveTo(-0.36, 0);
    c.lineTo(-0.36, -0.8);
    c.arc(0, -0.8, 0.36, Math.PI, 0);
    c.lineTo(0.36, 0);
  } else if (variant % 4 === 1) {
    c.moveTo(-0.32, 0);
    c.lineTo(-0.32, -0.95);
    c.lineTo(0, -1.2);
    c.lineTo(0.32, -0.95);
    c.lineTo(0.32, 0);
  } else if (variant % 4 === 2) {
    c.moveTo(-0.22, 0);
    c.lineTo(-0.16, -1.25);
    c.lineTo(0, -1.45);
    c.lineTo(0.16, -1.25);
    c.lineTo(0.22, 0);
  } else {
    c.roundRect(-0.38, -0.9, 0.76, 0.9, 0.08);
  }
  c.closePath();
  c.fill();
  // Engraving, a crack and moss.
  line(c, 0, -0.72, 0, -0.42, alpha(TOKENS.ink, 0.5), 0.045);
  line(c, -0.1, -0.62, 0.1, -0.62, alpha(TOKENS.ink, 0.5), 0.045);
  line(c, 0.12, -0.3, 0.22, -0.12, alpha(TOKENS.ink, 0.45), 0.02);
  oval(c, -0.2, -0.08, 0.2, 0.08, alpha(TINTS.moss, 0.9));
  c.restore();
}

function cross(c: Ctx, variant: number): void {
  const lean = variant % 2 === 0 ? 0.14 : -0.1;
  groundShadow(c, 0.4);
  c.save();
  c.rotate(lean);
  const fill = variant < 2 ? TINTS.stone : TINTS.wood;
  box(c, -0.09, -1.5, 0.18, 1.5, fill);
  box(c, -0.42, -1.18, 0.84, 0.17, fill);
  box(c, -0.09, -1.5, 0.05, 1.5, alpha(TOKENS.bone, 0.18));
  if (variant >= 2) line(c, -0.3, -1.02, 0.3, -1.3, TINTS.straw, 0.03);
  c.restore();
}

function fence(c: Ctx): void {
  const metal = mix(TOKENS.ink3, TOKENS.boneDim, 0.34);
  const dark = mix(TOKENS.ink2, TOKENS.boneDim, 0.12);
  // Two rails, bars with spear points, one post with a ball on top.
  box(c, -2.1, -1.0, 4.2, 0.06, metal);
  box(c, -2.1, -0.28, 4.2, 0.06, metal);
  for (let i = 0; i < 12; i += 1) {
    const x = -1.92 + i * 0.35;
    const droop = i % 5 === 3 ? 0.08 : 0;
    box(c, x - 0.022, -1.18 + droop, 0.044, 1.18 - droop, i % 2 === 0 ? metal : dark);
    poly(c, [x - 0.06, -1.18 + droop, x, -1.36 + droop, x + 0.06, -1.18 + droop], metal);
  }
  box(c, -2.16, -1.3, 0.14, 1.3, dark);
  oval(c, -2.09, -1.36, 0.1, 0.1, metal);
}

function crypt(c: Ctx): void {
  groundShadow(c, 1.6);
  const g = c.createLinearGradient(-1.4, 0, 1.4, 0);
  g.addColorStop(0, TINTS.stone);
  g.addColorStop(1, TINTS.stoneDark);
  c.fillStyle = g;
  c.fillRect(-1.3, -2.1, 2.6, 2.1);
  poly(c, [-1.55, -2.1, 0, -3.0, 1.55, -2.1], TINTS.stoneDark, TINTS.stone, 0.04);
  box(c, -1.45, -0.14, 2.9, 0.14, TINTS.stoneDark);
  for (const x of [-1.05, 0.83]) box(c, x, -2.0, 0.22, 1.9, mix(TINTS.stone, TOKENS.bone, 0.15));
  // The door stands a crack open, and something glows inside.
  box(c, -0.42, -1.5, 0.84, 1.5, TOKENS.ink, 0.42);
  glow(c, 0.24, -0.7, 0.9, TOKENS.spectral, 0.3);
  box(c, 0.2, -1.42, 0.07, 1.42, alpha(TOKENS.spectral, 0.7));
  box(c, -0.05, -3.5, 0.1, 0.55, TINTS.stone);
  box(c, -0.22, -3.32, 0.44, 0.1, TINTS.stone);
}

// ---------- pumpkin field ----------

function pumpkinPile(c: Ctx, variant: number): void {
  pumpkin(c, -0.62, 0, 0.3, variant, false);
  pumpkin(c, 0.6, 0, 0.36, variant + 1, variant % 2 === 0);
  pumpkin(c, 0, 0, 0.46, variant + 2, true);
  // A curl of vine.
  c.beginPath();
  c.moveTo(0.5, -0.05);
  c.bezierCurveTo(0.9, -0.3, 1.0, 0.1, 1.15, -0.12);
  c.strokeStyle = TINTS.moss;
  c.lineWidth = 0.035;
  c.stroke();
}

function scarecrow(c: Ctx, variant: number): void {
  groundShadow(c, 0.7);
  box(c, -0.06, -2.5, 0.12, 2.5, TINTS.wood);
  box(c, -1.1, -1.95, 2.2, 0.1, TINTS.wood);
  // A ragged coat hanging from the crossbar.
  poly(c, [-0.95, -1.98, 0.95, -1.98, 1.0, -1.6, 0.5, -1.55, 0.56, -0.9, 0.3, -0.7, 0.1, -0.95, -0.2, -0.68, -0.52, -0.92, -0.5, -1.55, -1.0, -1.6], TINTS.cloth);
  poly(c, [-0.2, -1.9, 0.2, -1.9, 0.12, -1.3, -0.12, -1.3], mix(TINTS.cloth, TOKENS.ink, 0.4));
  for (const side of [-1, 1]) {
    for (let i = 0; i < 4; i += 1) line(c, side * 0.98, -1.8, side * (1.12 + i * 0.05), -1.5 - i * 0.09, TINTS.straw, 0.03);
  }
  // Sack head with a stitched grin, under a slouched hat.
  oval(c, 0, -2.32, 0.3, 0.34, mix(TINTS.straw, TOKENS.bone, 0.3));
  oval(c, -0.11, -2.38, 0.05, 0.07, TOKENS.ink);
  oval(c, 0.11, -2.38, 0.05, 0.07, TOKENS.ink);
  line(c, -0.16, -2.2, 0.16, -2.2, TOKENS.ink, 0.025);
  for (let i = -2; i <= 2; i += 1) line(c, i * 0.07, -2.25, i * 0.07, -2.15, TOKENS.ink, 0.02);
  poly(c, [-0.5, -2.56, 0.5, -2.56, 0.22, -2.66, 0.1, -3.08, -0.16, -2.98, -0.24, -2.66], mix(TOKENS.ink3, TINTS.wood, 0.5));
  if (variant % 2 === 0) {
    // A crow keeps watch on one arm.
    oval(c, 0.8, -2.12, 0.16, 0.1, TOKENS.ink);
    oval(c, 0.92, -2.2, 0.07, 0.065, TOKENS.ink);
    poly(c, [0.97, -2.2, 1.08, -2.17, 0.97, -2.15], TINTS.stone);
    poly(c, [0.66, -2.12, 0.5, -2.02, 0.7, -2.06], TOKENS.ink);
  }
}

function cornShock(c: Ctx, variant: number): void {
  const rnd = makeRandom(300 + variant);
  groundShadow(c, 0.7);
  for (let i = 0; i < 22; i += 1) {
    const foot = (rnd() - 0.5) * 1.3;
    const top = (rnd() - 0.5) * 0.5;
    const height = 1.7 + rnd() * 0.5;
    line(c, foot, 0, top, -height, i % 3 === 0 ? mix(TINTS.straw, TOKENS.ink, 0.35) : TINTS.straw, 0.035);
    if (i % 4 === 0) line(c, top, -height, top + (rnd() - 0.5) * 0.5, -height + 0.3, TINTS.straw, 0.02);
  }
  line(c, -0.26, -1.25, 0.26, -1.25, TINTS.wood, 0.06);
}

// ---------- dead forest ----------

function wisp(c: Ctx): void {
  glow(c, 0, -1.0, 0.9, TOKENS.spectral, 0.5);
  c.beginPath();
  c.moveTo(0, -1.18);
  c.bezierCurveTo(0.2, -1.05, 0.16, -0.8, -0.04, -0.62);
  c.bezierCurveTo(-0.02, -0.82, -0.2, -0.95, 0, -1.18);
  c.fillStyle = alpha(TOKENS.spectral, 0.75);
  c.fill();
  oval(c, 0, -1.02, 0.09, 0.11, TOKENS.bone);
}

// ---------- mansion gates ----------

function gatePillar(c: Ctx): void {
  groundShadow(c, 0.7);
  const g = c.createLinearGradient(-0.45, 0, 0.45, 0);
  g.addColorStop(0, TINTS.stone);
  g.addColorStop(1, TINTS.stoneDark);
  c.fillStyle = g;
  c.fillRect(-0.4, -2.7, 0.8, 2.7);
  for (let i = 1; i < 6; i += 1) line(c, -0.4, -i * 0.45, 0.4, -i * 0.45, alpha(TOKENS.ink, 0.35), 0.02);
  box(c, -0.52, -2.86, 1.04, 0.16, TINTS.stone);
  box(c, -0.46, -0.16, 0.92, 0.16, TINTS.stoneDark);
  lantern(c, 0, -3.56, 0.68);
  // An iron scroll towards the road.
  c.beginPath();
  c.moveTo(0.4, -2.3);
  c.bezierCurveTo(1.0, -2.6, 1.1, -1.8, 0.7, -1.9);
  c.strokeStyle = mix(TOKENS.ink3, TOKENS.boneDim, 0.34);
  c.lineWidth = 0.05;
  c.stroke();
}

function hedge(c: Ctx, variant: number): void {
  const leaf = mix(TOKENS.ink2, TINTS.moss, 0.55);
  const leafLight = mix(TOKENS.ink3, TINTS.moss, 0.9);
  c.fillStyle = leaf;
  c.beginPath();
  c.moveTo(-2.1, 0);
  c.lineTo(-2.1, -1.2);
  for (let i = 0; i <= 12; i += 1) c.quadraticCurveTo(-2.1 + (i - 0.5) * 0.35, -1.5, -2.1 + i * 0.35, -1.25);
  c.lineTo(2.1, 0);
  c.closePath();
  c.fill();
  const rnd = makeRandom(50 + variant);
  for (let i = 0; i < 26; i += 1) oval(c, (rnd() - 0.5) * 4, -0.2 - rnd() * 1.0, 0.09, 0.05, leafLight, rnd() * 3);
  for (let i = 0; i < 4; i += 1) oval(c, (rnd() - 0.5) * 3.6, -0.5 - rnd() * 0.6, 0.06, 0.06, mix(TOKENS.blood, TOKENS.ink, 0.25));
}

function candlePost(c: Ctx): void {
  const metal = mix(TOKENS.ink3, TOKENS.boneDim, 0.34);
  groundShadow(c, 0.35);
  box(c, -0.04, -1.7, 0.08, 1.7, metal);
  poly(c, [-0.22, 0, 0.22, 0, 0.06, -0.14, -0.06, -0.14], metal);
  c.beginPath();
  c.moveTo(-0.5, -1.72);
  c.quadraticCurveTo(0, -1.3, 0.5, -1.72);
  c.strokeStyle = metal;
  c.lineWidth = 0.05;
  c.stroke();
  for (const [x, top] of [[-0.5, -1.98], [0, -2.1], [0.5, -1.98]] as const) {
    box(c, x - 0.05, top, 0.1, -1.7 - top, TOKENS.bone);
    flame(c, x, top, 0.24);
  }
}

// ---------- the scenery table ----------

export const SCENERY: Readonly<Record<SceneryKind, Piece>> = {
  'kerb-pumpkin': { w: 1.5, h: 1.2, base: 0.5, ppm: 110, variants: 4, draw: (c, v) => pumpkin(c, 0, 0, 0.3, v, true) },
  headstone: { w: 1.3, h: 1.6, base: 0.1, ppm: 110, variants: 4, draw: headstone },
  cross: { w: 1.4, h: 1.7, base: 0.1, ppm: 110, variants: 4, draw: cross },
  fence: { w: 4.4, h: 1.5, base: 0.02, ppm: 90, variants: 1, draw: (c) => fence(c) },
  crypt: { w: 3.6, h: 3.7, base: 0.2, ppm: 80, variants: 1, draw: (c) => crypt(c) },
  'pumpkin-pile': { w: 3.2, h: 1.5, base: 0.6, ppm: 110, variants: 4, draw: pumpkinPile },
  scarecrow: { w: 2.6, h: 3.2, base: 0.15, ppm: 100, variants: 2, draw: scarecrow },
  corn: { w: 1.9, h: 2.4, base: 0.15, ppm: 100, variants: 4, draw: cornShock },
  tree: { w: 5.6, h: 5.4, base: 0.15, ppm: 80, variants: 4, draw: (c, v) => deadTree(c, v, false) },
  'lantern-tree': { w: 6.0, h: 5.4, base: 0.15, ppm: 80, variants: 2, draw: (c, v) => deadTree(c, v, true) },
  wisp: { w: 1.9, h: 2.0, base: 0, ppm: 100, variants: 1, draw: (c) => wisp(c) },
  'gate-pillar': { w: 2.6, h: 4.4, base: 0.15, ppm: 100, variants: 1, draw: (c) => gatePillar(c) },
  hedge: { w: 4.4, h: 1.7, base: 0.02, ppm: 90, variants: 2, draw: hedge },
  'candle-post': { w: 2.2, h: 2.8, base: 0.1, ppm: 110, variants: 1, draw: (c) => candlePost(c) },
};

// ---------- obstacles and pickups ----------

function fallenHeadstone(c: Ctx, spent: boolean): void {
  oval(c, 0, 0.02, 1.0, 0.16, SHADOW);
  const g = c.createLinearGradient(0, -0.7, 0, 0);
  g.addColorStop(0, mix(TINTS.stone, TOKENS.bone, 0.25));
  g.addColorStop(1, TINTS.stoneDark);
  // A slab knocked flat across the lane, seen end on, propped on its broken base.
  poly(c, [-0.9, -0.06, -0.72, -0.56, 0.7, -0.66, 0.92, -0.12, 0.8, 0, -0.84, 0], null);
  c.fillStyle = g;
  c.fill();
  poly(c, [-0.72, -0.56, 0.7, -0.66, 0.6, -0.76, -0.62, -0.66], mix(TINTS.stone, TOKENS.bone, 0.4));
  line(c, -0.12, -0.52, -0.1, -0.2, alpha(TOKENS.ink, 0.55), 0.06);
  line(c, -0.3, -0.42, 0.08, -0.44, alpha(TOKENS.ink, 0.55), 0.06);
  line(c, 0.3, -0.62, 0.42, -0.3, alpha(TOKENS.ink, 0.5), 0.025);
  line(c, 0.42, -0.3, 0.36, -0.08, alpha(TOKENS.ink, 0.5), 0.025);
  poly(c, [0.86, 0, 1.1, 0, 1.12, -0.3, 0.98, -0.42, 0.9, -0.2], TINTS.stoneDark);
  oval(c, -0.6, -0.04, 0.28, 0.07, TINTS.moss);
  if (spent) {
    // Split in two by the bump.
    poly(c, [0.02, -0.7, 0.14, -0.7, 0.2, 0, 0.08, 0], TOKENS.ink);
  }
}

function roadGhost(c: Ctx, spent: boolean): void {
  const body = spent ? 0.3 : 0.82;
  glow(c, 0, -1.0, 1.25, TOKENS.spectral, spent ? 0.12 : 0.3);
  const g = c.createLinearGradient(0, -1.9, 0, -0.1);
  g.addColorStop(0, alpha(mix(TOKENS.bone, TOKENS.spectral, 0.25), body));
  g.addColorStop(0.7, alpha(mix(TOKENS.bone, TOKENS.spectral, 0.5), body * 0.7));
  g.addColorStop(1, alpha(TOKENS.spectral, 0));
  c.fillStyle = g;
  c.beginPath();
  c.moveTo(-0.5, -0.2);
  c.bezierCurveTo(-0.62, -1.0, -0.6, -1.85, 0, -1.85);
  c.bezierCurveTo(0.6, -1.85, 0.62, -1.0, 0.5, -0.2);
  c.quadraticCurveTo(0.38, -0.42, 0.25, -0.2);
  c.quadraticCurveTo(0.12, -0.42, 0, -0.2);
  c.quadraticCurveTo(-0.12, -0.42, -0.25, -0.2);
  c.quadraticCurveTo(-0.38, -0.42, -0.5, -0.2);
  c.fill();
  // Arms raised, the way a ghost says boo.
  for (const side of [-1, 1]) {
    c.beginPath();
    c.moveTo(side * 0.5, -1.1);
    c.quadraticCurveTo(side * 0.95, -1.2, side * 0.82, -1.62);
    c.quadraticCurveTo(side * 0.7, -1.3, side * 0.48, -1.38);
    c.fillStyle = alpha(mix(TOKENS.bone, TOKENS.spectral, 0.35), body * 0.85);
    c.fill();
  }
  const hollow = alpha(TOKENS.ink, spent ? 0.4 : 0.85);
  oval(c, -0.2, -1.38, 0.1, 0.16, hollow, 0.2);
  oval(c, 0.2, -1.38, 0.1, 0.16, hollow, -0.2);
  oval(c, 0, -1.02, 0.12, 0.18, hollow);
}

function pickupLantern(c: Ctx): void {
  oval(c, 0, 0.02, 0.4, 0.07, alpha(TOKENS.ember, 0.3));
  lantern(c, 0, -1.55, 0.9);
}

export interface ObstaclePiece extends Piece {
  lift: number; // metres it floats above the road
}

function obstacle(w: number, h: number, lift: number, draw: (c: Ctx, variant: number) => void): ObstaclePiece {
  return { w, h, base: 0.6, ppm: 150, variants: 2, lift, draw };
}

/** Obstacle art. Variant 0 is fresh, variant 1 is spent (already hit). */
export const OBSTACLES: Readonly<Record<ObstacleKind, ObstaclePiece>> = {
  pumpkin: obstacle(3.4, 2.2, 0, (c, v) => {
    if (v === 1) {
      c.globalAlpha = 0.75;
      c.rotate(0.3);
      pumpkin(c, 0.1, 0, 0.68, 1, false, 0.62);
    } else {
      pumpkin(c, 0, 0, 0.68, 3, true);
    }
  }),
  headstone: obstacle(2.6, 1.3, 0, (c, v) => {
    if (v === 1) c.globalAlpha = 0.7;
    fallenHeadstone(c, v === 1);
  }),
  ghost: obstacle(2.8, 2.4, 0.25, (c, v) => roadGhost(c, v === 1)),
  lantern: obstacle(3.0, 2.6, 0.35, (c) => pickupLantern(c)),
};

// ---------- the lap line ----------

function bone(c: Ctx, x1: number, y1: number, x2: number, y2: number, thick: number): void {
  const fill = mix(TOKENS.bone, TOKENS.boneDim, 0.25);
  line(c, x1, y1, x2, y2, fill, thick);
  const angle = Math.atan2(y2 - y1, x2 - x1) + Math.PI / 2;
  const dx = Math.cos(angle) * thick * 0.55;
  const dy = Math.sin(angle) * thick * 0.55;
  for (const [x, y] of [[x1, y1], [x2, y2]] as const) {
    oval(c, x + dx, y + dy, thick * 0.62, thick * 0.62, fill);
    oval(c, x - dx, y - dy, thick * 0.62, thick * 0.62, fill);
  }
}

function skull(c: Ctx, x: number, y: number, r: number): void {
  const fill = mix(TOKENS.bone, TOKENS.boneDim, 0.15);
  oval(c, x, y, r, r * 0.92, fill);
  box(c, x - r * 0.52, y + r * 0.5, r * 1.04, r * 0.62, fill, r * 0.12);
  oval(c, x - r * 0.4, y + r * 0.08, r * 0.26, r * 0.3, TOKENS.ink, 0.2);
  oval(c, x + r * 0.4, y + r * 0.08, r * 0.26, r * 0.3, TOKENS.ink, -0.2);
  poly(c, [x, y + r * 0.34, x - r * 0.12, y + r * 0.62, x + r * 0.12, y + r * 0.62], TOKENS.ink);
  for (let i = -2; i <= 2; i += 1) line(c, x + i * r * 0.2, y + r * 0.78, x + i * r * 0.2, y + r * 1.1, alpha(TOKENS.ink, 0.7), r * 0.05);
}

/** The finish arch: two pillars of stacked bones, a span of ribs, a skull for a keystone. */
function boneArch(c: Ctx): void {
  const post = 5.7; // metres from the road centre to each pillar
  for (const side of [-1, 1]) {
    oval(c, side * post, 0.03, 0.9, 0.14, SHADOW);
    for (let i = 0; i < 9; i += 1) {
      const y = -0.2 - i * 0.5;
      const tilt = (i % 2 === 0 ? 0.12 : -0.12) * side;
      bone(c, side * post - 0.5, y + tilt, side * post + 0.5, y - tilt, 0.17);
    }
    skull(c, side * post, -4.95, 0.42);
    lantern(c, side * (post - 0.95), -4.1, 0.7);
  }
  // The span: long bones laid end to end along an arc, ribs hanging beneath.
  const span = 14;
  for (let i = 0; i < span; i += 1) {
    const a1 = Math.PI * (1 - i / span);
    const a2 = Math.PI * (1 - (i + 1) / span);
    const rx = post;
    const ry = 1.5;
    bone(c, Math.cos(a1) * rx, -5.0 - Math.sin(a1) * ry, Math.cos(a2) * rx, -5.0 - Math.sin(a2) * ry, 0.16);
    if (i > 1 && i < span - 1) {
      const xm = Math.cos(a1) * rx;
      const ym = -5.0 - Math.sin(a1) * ry;
      c.beginPath();
      c.moveTo(xm, ym);
      c.quadraticCurveTo(xm * 0.96, ym + 0.5, xm * 0.9, ym + 0.75);
      c.strokeStyle = mix(TOKENS.bone, TOKENS.boneDim, 0.4);
      c.lineWidth = 0.07;
      c.lineCap = 'round';
      c.stroke();
    }
  }
  bone(c, -0.85, -6.0, 0.85, -6.9, 0.15);
  bone(c, 0.85, -6.0, -0.85, -6.9, 0.15);
  skull(c, 0, -6.55, 0.62);
}

export const BONE_ARCH: Piece = { w: 14.4, h: 7.6, base: 0.25, ppm: 56, variants: 1, draw: (c) => boneArch(c) };

/** A candle that floats beside the lap line. */
export const FLOATING_CANDLE: Piece = {
  w: 1.4,
  h: 1.6,
  base: 0.3,
  ppm: 110,
  variants: 1,
  draw: (c) => {
    glow(c, 0, -0.7, 0.7, TOKENS.ember, 0.3);
    box(c, -0.07, -0.55, 0.14, 0.55, TOKENS.bone, 0.03);
    poly(c, [-0.07, -0.2, -0.02, -0.05, -0.02, -0.3], mix(TOKENS.bone, TOKENS.boneDim, 0.5));
    line(c, 0, -0.55, 0, -0.62, TOKENS.ink, 0.02);
    flame(c, 0, -0.6, 0.3);
  },
};
