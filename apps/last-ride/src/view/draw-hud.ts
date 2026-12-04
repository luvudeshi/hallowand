// The HUD, drawn on the canvas over the scene: place badge, lap, race clock,
// candles for lives, lantern count, boost meter, speed and the progress strip.
// hud.ts decides where everything goes and how big; this file only paints.

import { flame, lantern } from './art-kit';
import type { Ctx } from './art-kit';
import { fitPx, formatCount, formatLap, formatSpeed, formatTime, ordinal, progressMarks, textWidth } from './hud';
import type { Box, HudLayout } from './hud';
import { FONTS, TOKENS, alpha, mix } from './palette';
import type { Viewport } from './projection';
import { clamp } from './ride';
import type { RideSnapshot } from './ride';
import { RACER_ACCENTS } from './sprites';

const PLAQUE = alpha(TOKENS.ink, 0.82);
const PLAQUE_EDGE = alpha(TOKENS.boneDim, 0.28);
const TIER_TINTS = [TOKENS.bone, TOKENS.ember, TOKENS.spectral] as const;

function font(c: Ctx, px: number, family: string, weight = 500): void {
  c.font = `${weight} ${px}px ${family}`;
}

function plaque(c: Ctx, b: Box, radius: number): void {
  c.beginPath();
  c.roundRect(b.x, b.y, b.w, b.h, Math.min(radius, b.h / 2));
  c.fillStyle = PLAQUE;
  c.fill();
  c.strokeStyle = PLAQUE_EDGE;
  c.lineWidth = 1;
  c.stroke();
}

function text(c: Ctx, value: string, x: number, y: number, fill: string, align: CanvasTextAlign = 'left', baseline: CanvasTextBaseline = 'middle'): void {
  c.textAlign = align;
  c.textBaseline = baseline;
  c.fillStyle = fill;
  c.fillText(value, x, y);
}

/** A label on the left and a mono value on the right of one plaque. */
function pair(c: Ctx, b: Box, layout: HudLayout, label: string, value: string): void {
  const mid = b.y + b.h / 2;
  font(c, layout.labelPx, FONTS.ui);
  text(c, label, b.x + layout.pad, mid, TOKENS.boneDim);
  const room = b.w - 2 * layout.pad - textWidth(label, layout.labelPx, false) - 6 * layout.scale;
  font(c, fitPx(value, layout.valuePx, room, true), FONTS.mono);
  text(c, value, b.x + b.w - layout.pad, mid, TOKENS.bone, 'right');
}

/** A cobweb spun into a top corner. `side` is 1 for the left corner, -1 for the right. */
function cobweb(c: Ctx, cornerX: number, side: 1 | -1, size: number): void {
  const spokes = 6;
  c.strokeStyle = alpha(TOKENS.bone, 0.15);
  c.lineWidth = 1;
  c.beginPath();
  const at = (spoke: number, reach: number): [number, number] => {
    const angle = (spoke / (spokes - 1)) * (Math.PI / 2);
    return [cornerX + side * Math.cos(angle) * reach, Math.sin(angle) * reach];
  };
  for (let s = 0; s < spokes; s += 1) {
    const [x, y] = at(s, size * (s % 2 === 0 ? 1 : 0.86));
    c.moveTo(cornerX, 0);
    c.lineTo(x, y);
  }
  for (let ring = 1; ring <= 5; ring += 1) {
    const reach = size * (0.14 + ring * 0.15);
    for (let s = 0; s + 1 < spokes; s += 1) {
      const [x1, y1] = at(s, reach);
      const [x2, y2] = at(s + 1, reach);
      const [mx, my] = at(s + 0.5, reach * 0.86); // each thread sags towards the corner
      c.moveTo(x1, y1);
      c.quadraticCurveTo(mx, my, x2, y2);
    }
  }
  c.stroke();
}

function drawPlace(c: Ctx, layout: HudLayout, snapshot: RideSnapshot): void {
  const b = layout.place;
  plaque(c, b, layout.radius);
  font(c, layout.labelPx, FONTS.ui);
  text(c, 'Place', b.x + layout.pad, b.y + layout.pad * 0.7, TOKENS.boneDim, 'left', 'top');
  const of = `of ${formatCount(snapshot.racers)}`;
  const baseline = b.y + b.h - layout.pad;
  text(c, of, b.x + b.w - layout.pad, baseline, TOKENS.boneDim, 'right', 'alphabetic');
  const place = ordinal(snapshot.position);
  const room = b.w - 2 * layout.pad - textWidth(of, layout.labelPx, false) - 8 * layout.scale;
  font(c, fitPx(place, layout.bigPx, room, false), FONTS.display, 700);
  // Leading is said twice: the word "1st" and a warmer colour.
  text(c, place, b.x + layout.pad, baseline, snapshot.position === 1 ? TOKENS.ember : TOKENS.bone, 'left', 'alphabetic');
}

function drawLives(c: Ctx, layout: HudLayout, snapshot: RideSnapshot, flicker: number): void {
  plaque(c, layout.lives, layout.radius);
  layout.candles.forEach((slot, i) => {
    const lit = i < snapshot.lives;
    const x = slot.x + slot.w / 2;
    const wide = Math.min(slot.w * 0.3, slot.h * 0.24);
    const tall = slot.h * 0.46;
    const foot = slot.y + slot.h - slot.h * 0.06;
    c.fillStyle = lit ? TOKENS.bone : alpha(TOKENS.boneDim, 0.55);
    c.beginPath();
    c.roundRect(x - wide / 2, foot - tall, wide, tall, wide * 0.2);
    c.fill();
    c.strokeStyle = TOKENS.ink;
    c.lineWidth = Math.max(1, wide * 0.12);
    c.beginPath();
    c.moveTo(x, foot - tall);
    c.lineTo(x, foot - tall - wide * 0.3);
    c.stroke();
    if (lit) {
      flame(c, x, foot - tall - wide * 0.2, slot.h * 0.34, Math.sin(flicker + i * 1.7) * wide * 0.12);
    } else {
      // A snuffed candle: no flame, a curl of smoke.
      c.strokeStyle = alpha(TOKENS.boneDim, 0.6);
      c.lineWidth = Math.max(1, wide * 0.14);
      c.beginPath();
      c.moveTo(x, foot - tall - wide * 0.4);
      c.bezierCurveTo(x + wide * 0.7, foot - tall - wide * 0.9, x - wide * 0.7, foot - tall - wide * 1.4, x + wide * 0.2, foot - tall - wide * 2);
      c.stroke();
    }
  });
}

function drawLanterns(c: Ctx, layout: HudLayout, snapshot: RideSnapshot): void {
  const b = layout.lanterns;
  plaque(c, b, layout.radius);
  const size = b.h * 0.64;
  c.save();
  c.beginPath();
  c.roundRect(b.x, b.y, b.w, b.h, Math.min(layout.radius, b.h / 2));
  c.clip();
  lantern(c, b.x + layout.pad + size * 0.3, b.y + (b.h - size) / 2 - size * 0.04, size);
  c.restore();
  const value = formatCount(snapshot.lanterns);
  font(c, fitPx(value, layout.valuePx, b.w - 2 * layout.pad - size * 0.7, true), FONTS.mono);
  text(c, value, b.x + b.w - layout.pad, b.y + b.h / 2, TOKENS.bone, 'right');
}

function drawBoost(c: Ctx, layout: HudLayout, snapshot: RideSnapshot): void {
  const b = layout.boost;
  plaque(c, b, layout.radius);
  font(c, layout.labelPx, FONTS.ui);
  text(c, 'Soul boost', b.x + layout.pad, b.y + layout.pad * 0.6, TOKENS.boneDim, 'left', 'top');
  const tier = snapshot.boostTier;
  if (snapshot.boosting || tier > 0) {
    // The tier is written out as well as coloured.
    const note = snapshot.boosting ? 'Boosting' : `Tier ${tier}`;
    text(c, note, b.x + b.w - layout.pad, b.y + layout.pad * 0.6, TOKENS.bone, 'right', 'top');
  }
  const charge = clamp(snapshot.boostCharge, 0, 1);
  layout.boostTiers.forEach((slot, i) => {
    const tint = TIER_TINTS[i] ?? TOKENS.bone;
    const radius = Math.min(slot.h / 2, 4 * layout.scale);
    c.beginPath();
    c.roundRect(slot.x, slot.y, slot.w, slot.h, radius);
    c.fillStyle = alpha(TOKENS.bone, 0.12);
    c.fill();
    const fill = clamp(charge * 3 - i, 0, 1);
    if (fill > 0) {
      c.beginPath();
      c.roundRect(slot.x, slot.y, slot.w * fill, slot.h, radius);
      c.fillStyle = tint;
      c.fill();
    }
    if (tier > i) {
      // A reached tier gets an outline, so it reads without colour.
      c.beginPath();
      c.roundRect(slot.x - 1, slot.y - 1, slot.w + 2, slot.h + 2, radius + 1);
      c.strokeStyle = mix(tint, TOKENS.bone, 0.4);
      c.lineWidth = Math.max(1.5, 2 * layout.scale);
      c.stroke();
    }
  });
}

function drawSpeed(c: Ctx, layout: HudLayout, snapshot: RideSnapshot): void {
  const b = layout.speed;
  plaque(c, b, layout.radius);
  const unit = 'km/h';
  const baseline = b.y + b.h - layout.pad * 1.3;
  font(c, layout.labelPx, FONTS.ui);
  text(c, unit, b.x + b.w - layout.pad, baseline, TOKENS.boneDim, 'right', 'alphabetic');
  const value = formatSpeed(snapshot.speed);
  const unitWidth = textWidth(unit, layout.labelPx, false) + 8 * layout.scale;
  // Sized for three digits so the number does not jump about as it changes.
  font(c, fitPx('000', layout.valuePx * 1.5, b.w - 2 * layout.pad - unitWidth, true), FONTS.mono);
  text(c, value, b.x + b.w - layout.pad - unitWidth, baseline, TOKENS.bone, 'right', 'alphabetic');
}

function drawProgress(c: Ctx, layout: HudLayout, snapshot: RideSnapshot): void {
  const b = layout.progress;
  plaque(c, b, layout.radius);
  const mid = b.y + b.h / 2;
  const inset = Math.min(b.w / 2, b.h * 0.6);
  c.strokeStyle = alpha(TOKENS.boneDim, 0.6);
  c.lineWidth = Math.max(1, 2 * layout.scale);
  c.beginPath();
  c.moveTo(b.x + inset, mid);
  c.lineTo(b.x + b.w - inset, mid);
  // End posts: where the lap starts and where it ends.
  c.moveTo(b.x + inset, mid - b.h * 0.25);
  c.lineTo(b.x + inset, mid + b.h * 0.25);
  c.moveTo(b.x + b.w - inset, mid - b.h * 0.25);
  c.lineTo(b.x + b.w - inset, mid + b.h * 0.25);
  c.stroke();

  const marks = progressMarks(snapshot, b);
  marks.forEach((mark, i) => {
    c.beginPath();
    if (mark.player) {
      // The player is a larger diamond, the rivals are dots.
      const r = b.h * 0.34;
      c.moveTo(mark.x, mid - r);
      c.lineTo(mark.x + r * 0.8, mid);
      c.lineTo(mark.x, mid + r);
      c.lineTo(mark.x - r * 0.8, mid);
      c.closePath();
      c.fillStyle = TOKENS.spectral;
    } else {
      const rival = snapshot.rivals[i];
      c.arc(mark.x, mid, b.h * 0.2, 0, Math.PI * 2);
      c.fillStyle = rival ? RACER_ACCENTS[rival.character] : TOKENS.boneDim;
    }
    c.fill();
    c.strokeStyle = TOKENS.ink;
    c.lineWidth = Math.max(1, 1.5 * layout.scale);
    c.stroke();
  });
}

/** Cobwebs in the top corners. Drawn under the plaques. */
export function drawCobwebs(c: Ctx, view: Viewport, layout: HudLayout): void {
  cobweb(c, 0, 1, 190 * layout.scale);
  cobweb(c, view.width, -1, 170 * layout.scale);
}

/** The whole race HUD. `flicker` is a moving number for the candle flames; keep it still for reduced motion. */
export function drawHud(c: Ctx, view: Viewport, layout: HudLayout, snapshot: RideSnapshot, flicker: number): void {
  c.save();
  c.lineJoin = 'round';
  drawCobwebs(c, view, layout);
  drawPlace(c, layout, snapshot);
  plaque(c, layout.lap, layout.radius);
  pair(c, layout.lap, layout, 'Lap', formatLap(snapshot.lap, snapshot.laps));
  plaque(c, layout.timer, layout.radius);
  pair(c, layout.timer, layout, 'Time', formatTime(snapshot.time));
  drawLives(c, layout, snapshot, flicker);
  drawLanterns(c, layout, snapshot);
  drawBoost(c, layout, snapshot);
  drawSpeed(c, layout, snapshot);
  drawProgress(c, layout, snapshot);
  c.restore();
}

/**
 * The start countdown: large numerals, then "Go". `goAge` is seconds since the
 * race started, or a negative number while the countdown still runs.
 */
export function drawCountdown(c: Ctx, view: Viewport, snapshot: RideSnapshot, goAge: number, reduced: boolean): void {
  const counting = snapshot.countdown > 0;
  if (!counting && !(goAge >= 0 && goAge < 0.9)) return;
  const px = Math.max(48, view.height * 0.3);
  const x = view.width / 2;
  const y = view.height * 0.36;
  let label = 'Go';
  let tint: string = TOKENS.spectral;
  let grow = 1;
  let opacity = 1;
  if (counting) {
    const count = Math.max(1, Math.ceil(snapshot.countdown));
    const into = clamp(count - snapshot.countdown, 0, 1); // 0 -> 1 across the second
    label = String(count);
    tint = TOKENS.bone;
    opacity = clamp(into * 8, 0, 1);
    if (!reduced) grow = 1.3 - 0.3 * (1 - Math.pow(1 - into, 3));
  } else {
    opacity = clamp(1 - goAge / 0.9, 0, 1);
    if (!reduced) grow = 1 + goAge * 0.25;
  }
  c.save();
  c.globalAlpha = opacity;
  c.translate(x, y);
  c.scale(grow, grow);
  font(c, px, FONTS.display, 700);
  c.lineJoin = 'round';
  c.lineWidth = px * 0.09;
  c.strokeStyle = alpha(TOKENS.ink, 0.85);
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.strokeText(label, 0, 0);
  text(c, label, 0, px * 0.035, TOKENS.emberDeep, 'center');
  text(c, label, 0, 0, tint, 'center');
  c.restore();
}
