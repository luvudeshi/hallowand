// Small canvas helpers shared by the art files. Every piece of art is drawn in
// metres, origin at the bottom centre of the piece, y pointing up as negative.

import { TINTS, TOKENS, alpha } from './palette';

export type Ctx = CanvasRenderingContext2D;

/** Fill (and maybe stroke) a closed polygon given as x, y pairs. */
export function poly(c: Ctx, points: readonly number[], fill: string | null, stroke?: string, lineWidth = 0.03): void {
  c.beginPath();
  for (let i = 0; i + 1 < points.length; i += 2) {
    const x = points[i] ?? 0;
    const y = points[i + 1] ?? 0;
    if (i === 0) c.moveTo(x, y);
    else c.lineTo(x, y);
  }
  c.closePath();
  if (fill) {
    c.fillStyle = fill;
    c.fill();
  }
  if (stroke) {
    c.strokeStyle = stroke;
    c.lineWidth = lineWidth;
    c.stroke();
  }
}

export function oval(c: Ctx, x: number, y: number, rx: number, ry: number, fill: string, rotation = 0): void {
  c.beginPath();
  c.ellipse(x, y, Math.max(0.0001, rx), Math.max(0.0001, ry), rotation, 0, Math.PI * 2);
  c.fillStyle = fill;
  c.fill();
}

export function line(c: Ctx, x1: number, y1: number, x2: number, y2: number, stroke: string, lineWidth: number): void {
  c.beginPath();
  c.moveTo(x1, y1);
  c.lineTo(x2, y2);
  c.strokeStyle = stroke;
  c.lineWidth = lineWidth;
  c.lineCap = 'round';
  c.stroke();
}

export function box(c: Ctx, x: number, y: number, w: number, h: number, fill: string, radius = 0): void {
  c.beginPath();
  if (radius > 0) c.roundRect(x, y, w, h, radius);
  else c.rect(x, y, w, h);
  c.fillStyle = fill;
  c.fill();
}

/** A soft round glow: `colour` at `strength` in the middle, fading to nothing at `radius`. */
export function glow(c: Ctx, x: number, y: number, radius: number, colour: string, strength: number): void {
  const r = Math.max(0.0001, radius);
  const g = c.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, alpha(colour, strength));
  g.addColorStop(0.45, alpha(colour, strength * 0.35));
  g.addColorStop(1, alpha(colour, 0));
  c.fillStyle = g;
  c.fillRect(x - r, y - r, r * 2, r * 2);
}

/** A candle flame `size` tall, standing on (x, y), with its own small glow. */
export function flame(c: Ctx, x: number, y: number, size: number, lean = 0): void {
  glow(c, x, y - size * 0.5, size * 2.2, TOKENS.ember, 0.5);
  c.beginPath();
  c.moveTo(x, y);
  c.bezierCurveTo(x - size * 0.45, y - size * 0.3, x - size * 0.25 + lean, y - size * 0.75, x + lean, y - size);
  c.bezierCurveTo(x + size * 0.25 + lean, y - size * 0.7, x + size * 0.45, y - size * 0.3, x, y);
  c.fillStyle = TOKENS.ember;
  c.fill();
  oval(c, x + lean * 0.3, y - size * 0.32, size * 0.14, size * 0.26, TINTS.flame);
}

/** A carved jack-o'-lantern face, lit from inside. `r` is the pumpkin's radius. */
export function carvedFace(c: Ctx, x: number, y: number, r: number, variant: number, lit: boolean): void {
  const fill = lit ? TINTS.flame : TOKENS.ink;
  const eye = r * 0.2;
  const ey = y - r * 0.18;
  const slant = variant % 2 === 0 ? eye * 0.5 : -eye * 0.3;
  poly(c, [x - r * 0.42, ey + slant * 0.4, x - r * 0.42 + eye, ey - eye, x - r * 0.42 + eye * 1.7, ey + eye * 0.5], fill);
  poly(c, [x + r * 0.42, ey + slant * 0.4, x + r * 0.42 - eye, ey - eye, x + r * 0.42 - eye * 1.7, ey + eye * 0.5], fill);
  if (variant >= 2) poly(c, [x, y + r * 0.02, x - eye * 0.4, y + r * 0.2, x + eye * 0.4, y + r * 0.2], fill);
  // A crooked grin with teeth.
  const my = y + r * 0.34;
  const mw = r * 0.62;
  const teeth = [
    x - mw, my - r * 0.06,
    x - mw * 0.55, my + r * 0.12,
    x - mw * 0.35, my + r * 0.02,
    x - mw * 0.1, my + r * 0.2,
    x + mw * 0.15, my + r * 0.06,
    x + mw * 0.45, my + r * 0.18,
    x + mw, my - r * 0.06,
    x + mw * 0.5, my + r * 0.3,
    x, my + r * 0.36,
    x - mw * 0.5, my + r * 0.3,
  ];
  poly(c, teeth, fill);
}

/** A pumpkin of radius `r` sitting on (x, y). */
export function pumpkin(c: Ctx, x: number, y: number, r: number, variant: number, lit: boolean, squash = 1): void {
  const cy = y - r * 0.82 * squash;
  const ry = r * 0.84 * squash;
  if (lit) glow(c, x, cy, r * 2.4, TOKENS.ember, 0.34);
  oval(c, x, y - r * 0.02, r * 0.95, r * 0.14, alpha(TOKENS.ink, 0.5));
  oval(c, x - r * 0.48, cy, r * 0.52, ry, TINTS.pumpkinDark);
  oval(c, x + r * 0.48, cy, r * 0.52, ry, TINTS.pumpkinDark);
  oval(c, x - r * 0.24, cy, r * 0.5, ry * 1.02, TINTS.pumpkin);
  oval(c, x + r * 0.24, cy, r * 0.5, ry * 1.02, TINTS.pumpkin);
  oval(c, x, cy, r * 0.36, ry * 1.04, TOKENS.ember);
  oval(c, x - r * 0.3, cy - ry * 0.45, r * 0.12, ry * 0.2, alpha(TOKENS.bone, 0.22), -0.5);
  poly(c, [x - r * 0.08, cy - ry * 0.98, x + r * 0.1, cy - ry * 0.98, x + r * 0.2, cy - ry * 1.36, x + r * 0.02, cy - ry * 1.32], TINTS.moss);
  carvedFace(c, x, cy + ry * 0.05, r, variant, lit);
}

/** A hanging candle lantern whose top ring is at (x, y); `size` is its height. */
export function lantern(c: Ctx, x: number, y: number, size: number): void {
  const w = size * 0.5;
  glow(c, x, y + size * 0.6, size * 1.6, TOKENS.ember, 0.55);
  c.beginPath();
  c.arc(x, y + size * 0.08, size * 0.08, 0, Math.PI * 2);
  c.strokeStyle = TINTS.stone;
  c.lineWidth = size * 0.035;
  c.stroke();
  poly(c, [x - w * 0.3, y + size * 0.16, x + w * 0.3, y + size * 0.16, x + w * 0.56, y + size * 0.3, x - w * 0.56, y + size * 0.3], TINTS.iron, TINTS.stone, size * 0.02);
  const g = c.createLinearGradient(0, y + size * 0.3, 0, y + size * 0.88);
  g.addColorStop(0, alpha(TOKENS.ember, 0.75));
  g.addColorStop(1, alpha(TINTS.flame, 0.95));
  c.fillStyle = g;
  c.fillRect(x - w * 0.46, y + size * 0.3, w * 0.92, size * 0.58);
  for (const bar of [-0.46, 0, 0.46]) line(c, x + w * bar, y + size * 0.3, x + w * bar, y + size * 0.88, TINTS.iron, size * 0.03);
  oval(c, x, y + size * 0.68, size * 0.07, size * 0.14, TOKENS.bone);
  box(c, x - w * 0.56, y + size * 0.88, w * 1.12, size * 0.1, TINTS.iron);
}
