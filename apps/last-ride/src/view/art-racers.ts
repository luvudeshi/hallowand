// The eight racers, drawn in code and seen from behind: a coffin-shaped kart
// each, with its driver on top. All original characters. Units are metres,
// origin on the ground between the rear wheels, y up is negative.

import { box, glow, line, oval, poly, pumpkin } from './art-kit';
import type { Ctx } from './art-kit';
import type { Piece } from './art-scenery';
import { TINTS, TOKENS, alpha, mix } from './palette';
import type { RacerCharacter } from './ride';

/** Each racer's own colour: kart trim, tail lantern, progress mark. */
export const ACCENTS: Readonly<Record<RacerCharacter, string>> = {
  ghost: TOKENS.ember,
  witch: TOKENS.spectral,
  skeleton: TOKENS.bone,
  'pumpkin-head': TINTS.pumpkin,
  vampire: TOKENS.blood,
  mummy: TOKENS.boneDim,
  scarecrow: TINTS.straw,
  reaper: mix(TOKENS.spectral, TOKENS.ink3, 0.45),
};

export interface KartLook {
  brake?: boolean; // tail lights bright
  boost?: number; // 0..1 flame from the exhausts
  flicker?: number; // 0..1 moving value for the flame; keep still for reduced motion
  ghosted?: boolean; // invulnerable: dimmed, with a spectral outline
  face?: boolean; // the driver looks back at the camera (the player's ghost only)
}

const COFFIN = [-0.28, -1.0, 0.28, -1.0, 0.64, -0.8, 0.38, -0.2, -0.38, -0.2, -0.64, -0.8];
const BONE_SHADE = mix(TOKENS.bone, TOKENS.boneDim, 0.45);

function kartBody(c: Ctx, accent: string, look: KartLook): void {
  oval(c, 0, 0.03, 1.1, 0.17, alpha(TOKENS.ink, 0.6));

  // Exhaust flame first, so the kart covers its root.
  const boost = look.boost ?? 0;
  if (boost > 0.01) {
    const flick = look.flicker ?? 0.5;
    for (const x of [-0.3, 0.3]) {
      const reach = (0.5 + 0.35 * flick) * boost;
      glow(c, x, -0.12, 0.7 * boost + 0.2, TOKENS.ember, 0.6 * boost);
      c.beginPath();
      c.moveTo(x - 0.11, -0.22);
      c.quadraticCurveTo(x - 0.2, -0.02, x + (flick - 0.5) * 0.12, -0.2 + reach);
      c.quadraticCurveTo(x + 0.2, -0.02, x + 0.11, -0.22);
      c.fillStyle = alpha(TOKENS.ember, 0.9 * boost);
      c.fill();
      oval(c, x, -0.16 + reach * 0.25, 0.06, 0.12 * boost + 0.02, alpha(TINTS.flame, boost));
    }
  }

  // Fat rear tyres with a little tread.
  for (const side of [-1, 1]) {
    const x = side < 0 ? -0.98 : 0.56;
    box(c, x, -0.58, 0.42, 0.58, TOKENS.ink, 0.13);
    box(c, x + 0.04, -0.54, 0.34, 0.5, mix(TOKENS.ink, TOKENS.ink3, 0.8), 0.1);
    for (let i = 0; i < 4; i += 1) line(c, x + 0.07, -0.46 + i * 0.12, x + 0.35, -0.42 + i * 0.12, TOKENS.ink, 0.03);
    box(c, x + (side < 0 ? 0.3 : 0.02), -0.5, 0.1, 0.42, alpha(TOKENS.boneDim, 0.16), 0.05);
  }
  box(c, -0.6, -0.4, 1.2, 0.22, TINTS.iron);
  box(c, -0.74, -0.2, 1.48, 0.08, TINTS.stone, 0.03);
  for (const x of [-0.3, 0.3]) {
    oval(c, x, -0.2, 0.09, 0.09, TINTS.stoneDark);
    oval(c, x, -0.2, 0.055, 0.055, TOKENS.ink);
  }

  // The tail of the kart is the end of a coffin.
  const wood = c.createLinearGradient(-0.6, -1, 0.6, -0.2);
  wood.addColorStop(0, mix(TINTS.wood, accent, 0.16));
  wood.addColorStop(1, TINTS.woodDark);
  poly(c, COFFIN, null);
  c.fillStyle = wood;
  c.fill();
  poly(c, COFFIN, null, mix(accent, TOKENS.ink, 0.25), 0.05);
  // Plank lines and a cross on the lid.
  line(c, -0.2, -0.96, -0.26, -0.24, alpha(TOKENS.ink, 0.35), 0.02);
  line(c, 0.2, -0.96, 0.26, -0.24, alpha(TOKENS.ink, 0.35), 0.02);
  box(c, -0.045, -0.86, 0.09, 0.5, accent, 0.02);
  box(c, -0.2, -0.74, 0.4, 0.09, accent, 0.02);
  // Handles.
  for (const side of [-1, 1]) {
    c.beginPath();
    c.arc(side * 0.44, -0.52, 0.07, 0, Math.PI);
    c.strokeStyle = mix(accent, TOKENS.bone, 0.3);
    c.lineWidth = 0.03;
    c.stroke();
  }
  // Tail lights.
  for (const x of [-0.3, 0.3]) {
    if (look.brake) glow(c, x, -0.31, 0.42, TOKENS.blood, 0.75);
    oval(c, x, -0.31, 0.075, 0.05, look.brake ? mix(TOKENS.blood, TOKENS.bone, 0.35) : mix(TOKENS.blood, TOKENS.ink, 0.35));
  }
  // A lantern on a whip aerial, in the racer's colour, so a kart can be found in the fog.
  c.beginPath();
  c.moveTo(0.56, -0.74);
  c.quadraticCurveTo(0.7, -1.4, 0.92, -1.86);
  c.strokeStyle = TINTS.stone;
  c.lineWidth = 0.025;
  c.stroke();
  glow(c, 0.92, -1.9, 0.5, accent, 0.6);
  oval(c, 0.92, -1.9, 0.085, 0.1, mix(accent, TOKENS.bone, 0.45));
}

// ---------- the drivers ----------

function ghostDriver(c: Ctx, look: KartLook): void {
  glow(c, 0, -1.5, 1.0, TOKENS.bone, 0.14);
  const sheet = c.createLinearGradient(0, -2.1, 0, -0.85);
  sheet.addColorStop(0, TOKENS.bone);
  sheet.addColorStop(1, BONE_SHADE);
  // Little hands on the wheel.
  oval(c, -0.6, -1.26, 0.13, 0.1, TOKENS.bone, -0.4);
  oval(c, 0.6, -1.26, 0.13, 0.1, TOKENS.bone, 0.4);
  c.beginPath();
  c.moveTo(-0.5, -0.9);
  c.bezierCurveTo(-0.62, -1.5, -0.5, -2.08, 0, -2.08);
  c.bezierCurveTo(0.5, -2.08, 0.62, -1.5, 0.5, -0.9);
  c.quadraticCurveTo(0.38, -1.04, 0.25, -0.88);
  c.quadraticCurveTo(0.12, -1.04, 0, -0.88);
  c.quadraticCurveTo(-0.12, -1.04, -0.25, -0.88);
  c.quadraticCurveTo(-0.38, -1.04, -0.5, -0.9);
  c.fillStyle = sheet;
  c.fill();
  // A curl on top, and a soft fold down the back.
  c.beginPath();
  c.moveTo(-0.02, -2.06);
  c.quadraticCurveTo(0.02, -2.3, 0.2, -2.24);
  c.quadraticCurveTo(0.1, -2.2, 0.1, -2.05);
  c.fillStyle = TOKENS.bone;
  c.fill();
  line(c, 0.24, -1.9, 0.3, -1.2, alpha(TOKENS.boneDim, 0.35), 0.03);
  // An ember scarf.
  box(c, -0.47, -1.5, 0.94, 0.15, TOKENS.ember, 0.07);
  poly(c, [0.3, -1.46, 0.78, -1.34, 0.7, -1.2, 0.84, -1.08, 0.58, -1.1, 0.3, -1.36], TOKENS.emberDeep);
  if (look.face) {
    // Looking back over its shoulder: two kind eyes, a blush, a small smile.
    oval(c, -0.17, -1.76, 0.07, 0.1, TOKENS.ink);
    oval(c, 0.17, -1.76, 0.07, 0.1, TOKENS.ink);
    oval(c, -0.15, -1.79, 0.024, 0.03, TOKENS.bone);
    oval(c, 0.19, -1.79, 0.024, 0.03, TOKENS.bone);
    oval(c, -0.3, -1.63, 0.07, 0.04, alpha(TOKENS.ember, 0.4));
    oval(c, 0.3, -1.63, 0.07, 0.04, alpha(TOKENS.ember, 0.4));
    c.beginPath();
    c.arc(0, -1.66, 0.09, 0.15 * Math.PI, 0.85 * Math.PI);
    c.strokeStyle = TOKENS.ink;
    c.lineWidth = 0.03;
    c.lineCap = 'round';
    c.stroke();
  }
}

function witch(c: Ctx): void {
  const cloak = mix(TOKENS.ink3, TOKENS.blood, 0.22);
  // Broomstick over the shoulder, bristles up.
  line(c, -0.2, -0.95, -0.82, -2.3, TINTS.wood, 0.06);
  for (let i = 0; i < 7; i += 1) line(c, -0.82, -2.3, -1.12 + i * 0.07, -2.78 + Math.abs(i - 3) * 0.04, TINTS.straw, 0.035);
  line(c, -0.9, -2.34, -0.74, -2.26, TOKENS.blood, 0.05);
  poly(c, [-0.5, -0.92, -0.42, -1.5, 0.42, -1.5, 0.5, -0.92], cloak);
  // Long straggly hair.
  for (let i = 0; i < 9; i += 1) {
    const x = -0.32 + i * 0.08;
    line(c, x, -1.82, x + (i % 2 === 0 ? -0.05 : 0.06), -1.2 - (i % 3) * 0.08, mix(TOKENS.boneDim, TOKENS.ink3, 0.3), 0.05);
  }
  // A crooked hat with a wide brim and a buckle.
  oval(c, 0, -1.86, 0.62, 0.12, mix(TOKENS.ink2, TOKENS.ink3, 0.6));
  poly(c, [-0.34, -1.88, -0.12, -2.5, 0.12, -2.86, 0.36, -2.78, 0.2, -2.6, 0.34, -1.88], mix(TOKENS.ink2, TOKENS.ink3, 0.6), mix(TOKENS.ink3, TOKENS.boneDim, 0.3), 0.02);
  poly(c, [-0.33, -1.92, 0.33, -1.92, 0.3, -2.06, -0.29, -2.06], TOKENS.spectral);
  box(c, -0.07, -2.07, 0.14, 0.16, TOKENS.ink, 0.02);
}

function skeleton(c: Ctx): void {
  const dark = alpha(TOKENS.ink, 0.6);
  // Spine, ribs, shoulder blades.
  for (let i = 0; i < 5; i += 1) box(c, -0.05, -1.36 + i * 0.09, 0.1, 0.07, TOKENS.bone, 0.02);
  for (let i = 0; i < 3; i += 1) {
    const y = -1.3 + i * 0.13;
    for (const side of [-1, 1]) {
      c.beginPath();
      c.moveTo(0, y);
      c.quadraticCurveTo(side * 0.36, y - 0.08, side * (0.4 - i * 0.04), y + 0.1);
      c.strokeStyle = TOKENS.bone;
      c.lineWidth = 0.055;
      c.lineCap = 'round';
      c.stroke();
    }
  }
  for (const side of [-1, 1]) {
    poly(c, [side * 0.12, -1.42, side * 0.4, -1.46, side * 0.3, -1.2], BONE_SHADE);
    line(c, side * 0.42, -1.44, side * 0.62, -1.2, TOKENS.bone, 0.07);
    oval(c, side * 0.42, -1.44, 0.07, 0.07, TOKENS.bone);
  }
  // The back of a skull, with a crack.
  oval(c, 0, -1.78, 0.33, 0.31, TOKENS.bone);
  oval(c, 0.08, -1.7, 0.24, 0.22, alpha(BONE_SHADE, 0.6));
  box(c, -0.16, -1.54, 0.32, 0.12, BONE_SHADE, 0.04);
  poly(c, [-0.06, -2.08, 0.0, -1.94, -0.08, -1.86, 0.02, -1.74, -0.02, -1.74, -0.12, -1.86, -0.05, -1.94], dark);
}

function pumpkinHead(c: Ctx): void {
  poly(c, [-0.52, -0.92, -0.44, -1.42, 0.44, -1.42, 0.52, -0.92], mix(TOKENS.ink2, TINTS.moss, 0.5));
  poly(c, [-0.3, -1.42, 0, -1.26, 0.3, -1.42, 0.24, -1.52, -0.24, -1.52], TINTS.moss);
  // The face is on the other side: all we see is its glow spilling round the edges.
  glow(c, 0, -1.8, 1.0, TOKENS.ember, 0.4);
  pumpkin(c, 0, -1.4, 0.44, 0, false);
  // Hide the carved face: this is the back of the head.
  oval(c, 0, -1.74, 0.3, 0.36, TOKENS.ember);
  oval(c, -0.2, -1.74, 0.2, 0.36, TINTS.pumpkin);
  oval(c, 0.2, -1.74, 0.2, 0.36, TINTS.pumpkin);
  oval(c, 0, -1.74, 0.13, 0.37, TOKENS.ember);
  c.beginPath();
  c.moveTo(0.06, -2.14);
  c.bezierCurveTo(0.3, -2.34, 0.42, -2.08, 0.56, -2.22);
  c.strokeStyle = TINTS.moss;
  c.lineWidth = 0.04;
  c.stroke();
}

function vampire(c: Ctx): void {
  const cape = mix(TOKENS.ink, TOKENS.ink3, 0.55);
  // A cape with a collar tall enough to hide behind, lined in red.
  poly(c, [-0.58, -0.92, -0.5, -1.5, 0.5, -1.5, 0.58, -0.92], cape);
  poly(c, [-0.5, -1.36, -0.66, -2.14, -0.3, -1.84, 0, -1.6, 0.3, -1.84, 0.66, -2.14, 0.5, -1.36], TOKENS.blood);
  poly(c, [-0.54, -1.3, -0.72, -2.2, -0.36, -1.76, 0, -1.48, 0.36, -1.76, 0.72, -2.2, 0.54, -1.3], null, mix(TOKENS.ink3, TOKENS.boneDim, 0.3), 0.03);
  poly(c, [-0.54, -1.3, -0.72, -2.2, -0.62, -1.7, -0.4, -1.4], cape);
  poly(c, [0.54, -1.3, 0.72, -2.2, 0.62, -1.7, 0.4, -1.4], cape);
  // Pale pointed ears either side of slick black hair.
  poly(c, [-0.26, -1.82, -0.42, -1.98, -0.28, -1.66], TOKENS.bone);
  poly(c, [0.26, -1.82, 0.42, -1.98, 0.28, -1.66], TOKENS.bone);
  oval(c, 0, -1.8, 0.28, 0.3, TOKENS.ink);
  oval(c, -0.08, -1.9, 0.1, 0.16, alpha(TOKENS.boneDim, 0.2), -0.3);
  box(c, -0.12, -1.56, 0.24, 0.1, TOKENS.bone, 0.03);
}

function mummy(c: Ctx): void {
  const wrap = mix(TOKENS.bone, TOKENS.boneDim, 0.55);
  const seam = alpha(TOKENS.ink, 0.38);
  poly(c, [-0.5, -0.92, -0.46, -1.44, 0.46, -1.44, 0.5, -0.92], wrap);
  for (let i = 0; i < 5; i += 1) line(c, -0.48, -1.0 - i * 0.1, 0.48, -1.06 - i * 0.1 + (i % 2) * 0.08, seam, 0.022);
  oval(c, 0, -1.76, 0.31, 0.34, mix(TOKENS.bone, TOKENS.boneDim, 0.35));
  for (let i = 0; i < 6; i += 1) line(c, -0.3, -1.98 + i * 0.1, 0.3, -1.94 + i * 0.1 - (i % 2) * 0.07, seam, 0.022);
  // Loose ends streaming back.
  for (const [y, reach] of [[-1.7, 0.95], [-1.3, 0.8]] as const) {
    c.beginPath();
    c.moveTo(-0.28, y);
    c.bezierCurveTo(-0.5, y - 0.2, -0.7, y + 0.16, -reach, y - 0.1);
    c.strokeStyle = wrap;
    c.lineWidth = 0.08;
    c.lineCap = 'butt';
    c.stroke();
  }
}

function scarecrowDriver(c: Ctx): void {
  const shirt = TINTS.cloth;
  poly(c, [-0.52, -0.92, -0.46, -1.44, 0.46, -1.44, 0.52, -0.92], shirt);
  box(c, -0.3, -1.3, 0.24, 0.22, mix(TINTS.straw, TOKENS.ink3, 0.3));
  for (const s of [-0.34, -0.22, -0.3]) line(c, s, -1.3 + (s + 0.34), s + 0.2, -1.1, alpha(TOKENS.ink, 0.5), 0.015);
  // Straw at the collar and the cuffs.
  for (let i = 0; i < 9; i += 1) line(c, -0.32 + i * 0.08, -1.46, -0.4 + i * 0.1, -1.3 + (i % 2) * 0.06, TINTS.straw, 0.035);
  for (const side of [-1, 1]) for (let i = 0; i < 4; i += 1) line(c, side * 0.5, -1.3, side * (0.66 + i * 0.03), -1.14 - i * 0.07, TINTS.straw, 0.03);
  oval(c, 0, -1.72, 0.28, 0.28, mix(TINTS.straw, TOKENS.bone, 0.25));
  line(c, 0, -1.96, 0, -1.5, alpha(TOKENS.ink, 0.4), 0.02);
  for (let i = 0; i < 4; i += 1) line(c, -0.05, -1.9 + i * 0.1, 0.05, -1.9 + i * 0.1, alpha(TOKENS.ink, 0.4), 0.02);
  // A floppy straw hat with a bite out of the brim.
  const hat = mix(TINTS.straw, TOKENS.ink3, 0.25);
  poly(c, [-0.7, -1.9, -0.4, -2.0, 0.44, -2.0, 0.72, -1.84, 0.5, -1.84, 0.42, -1.92, 0.3, -1.84, -0.66, -1.82], hat);
  poly(c, [-0.3, -1.98, -0.22, -2.42, 0.16, -2.5, 0.32, -1.98], hat, mix(hat, TOKENS.ink, 0.4), 0.02);
  box(c, -0.3, -2.08, 0.62, 0.08, TOKENS.emberDeep);
}

function reaper(c: Ctx): void {
  const robe = mix(TOKENS.ink, TOKENS.ink3, 0.5);
  const rim = mix(TOKENS.ink3, TOKENS.boneDim, 0.4);
  // The scythe: a long shaft and a pale blade sweeping over the hood.
  line(c, 0.5, -0.95, 0.74, -2.62, TINTS.wood, 0.06);
  c.beginPath();
  c.moveTo(0.76, -2.66);
  c.quadraticCurveTo(0.0, -3.0, -0.72, -2.36);
  c.quadraticCurveTo(-0.04, -2.72, 0.7, -2.46);
  c.closePath();
  c.fillStyle = mix(TOKENS.bone, TOKENS.spectral, 0.15);
  c.fill();
  poly(c, [-0.62, -0.92, -0.5, -1.56, 0.5, -1.56, 0.62, -0.92], robe);
  // A tall hood, drawn to a point, with a thin moonlit edge.
  c.beginPath();
  c.moveTo(-0.44, -1.4);
  c.bezierCurveTo(-0.5, -2.0, -0.2, -2.2, 0.06, -2.4);
  c.bezierCurveTo(0.24, -2.14, 0.5, -1.96, 0.44, -1.4);
  c.closePath();
  c.fillStyle = robe;
  c.fill();
  c.strokeStyle = rim;
  c.lineWidth = 0.03;
  c.stroke();
  line(c, 0.02, -2.3, 0.06, -1.5, alpha(TOKENS.ink, 0.6), 0.03);
  // Ragged hem over the coffin lid.
  poly(c, [-0.62, -0.92, -0.46, -0.8, -0.3, -0.94, -0.1, -0.8, 0.12, -0.94, 0.34, -0.8, 0.62, -0.92], robe);
}

function driver(c: Ctx, character: RacerCharacter, look: KartLook): void {
  switch (character) {
    case 'ghost':
      return ghostDriver(c, look);
    case 'witch':
      return witch(c);
    case 'skeleton':
      return skeleton(c);
    case 'pumpkin-head':
      return pumpkinHead(c);
    case 'vampire':
      return vampire(c);
    case 'mummy':
      return mummy(c);
    case 'scarecrow':
      return scarecrowDriver(c);
    case 'reaper':
      return reaper(c);
  }
}

/** Draw a racer's kart and driver, seen from behind. */
export function drawRacer(c: Ctx, character: RacerCharacter, look: KartLook = {}): void {
  c.save();
  if (look.ghosted) c.globalAlpha *= 0.6;
  kartBody(c, ACCENTS[character], look);
  driver(c, character, look);
  c.restore();
  if (look.ghosted) {
    // Not colour alone: a dashed spectral ring marks the untouchable kart.
    c.save();
    c.setLineDash([0.12, 0.1]);
    c.beginPath();
    c.ellipse(0, -1.05, 1.15, 1.2, 0, 0, Math.PI * 2);
    c.strokeStyle = alpha(TOKENS.spectral, 0.8);
    c.lineWidth = 0.035;
    c.stroke();
    c.restore();
  }
}

/** The box a racer is drawn in. Rivals are cached as bitmaps of this size. */
export const RACER: Omit<Piece, 'draw' | 'variants'> = { w: 3.0, h: 3.2, base: 0.5, ppm: 130 };
