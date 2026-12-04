// The HUD, drawn on a clear canvas over the scene: place badge, lap, race clock,
// candles for lives, lantern count, the speed dial with the soul boost wrapped
// around it, the racer strip, hint cards and the countdown.
// hud.ts decides where everything goes and how big, the hud-*.ts files hold the
// maths and the hint rules; this file only paints. The scene below may be the 2D
// road or a 3D world, so every word sits on a solid plaque in --bone.

import { flame, lantern } from './art-kit';
import type { Ctx } from './art-kit';
import {
  PLAQUE_ALPHA,
  boostWordRoom,
  fitPx,
  formatCount,
  formatLap,
  formatSpeed,
  formatTime,
  hintGlyphRadius,
  hintTextRoom,
  ordinal,
  textWidth,
} from './hud';
import type { Box, HudLayout } from './hud';
import { DIAL_END, DIAL_START, boostArcs, boostFull, dialAngle, popGlow, popScale } from './hud-dial';
import { hintFade, newHints, stepHints } from './hud-hints';
import type { HintCard, HintKind, HintState } from './hud-hints';
import { hudLive } from './hud-live';
import { stripMarks, stripTrack } from './hud-strip';
import { roadCurvature } from './logic';
import { FONTS, TOKENS, alpha, mix } from './palette';
import type { Viewport } from './projection';
import { clamp, finite } from './ride';
import type { RideSnapshot } from './ride';
import { RACER_ACCENTS } from './sprites';

const PLAQUE = alpha(TOKENS.ink, PLAQUE_ALPHA);
const PLAQUE_EDGE = alpha(TOKENS.boneDim, 0.34);
const TRACK = alpha(TOKENS.bone, 0.16);
const TIER_TINTS = [TOKENS.bone, TOKENS.ember, TOKENS.spectral] as const;
const TAU = Math.PI * 2;

/** Extra choices for drawHud. Leave them out and the HUD works them out itself. */
export interface HudOptions {
  /** No scaling and no pulsing. Default: true when `flicker` is exactly 0. */
  reduced?: boolean;
  /** A phone is driving, so hint cards name thumbs and a shake. Default: what the page last said. */
  phone?: boolean;
  /** Set to false to leave the hint cards out. */
  hints?: boolean;
}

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
  font(c, layout.labelPx, FONTS.ui, 400);
  text(c, label, b.x + layout.pad, mid, TOKENS.bone);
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

// ---------- what the HUD remembers between frames ----------

interface Watch {
  seed: number;
  time: number;
  position: number;
  changedAt: number; // race clock when the place last changed
  gained: boolean;
  hints: HintState;
}

let watch: Watch = { seed: Number.NaN, time: 0, position: 0, changedAt: Number.NEGATIVE_INFINITY, gained: false, hints: newHints() };

/** Look at one more snapshot: note a change of place and step the hint cards. */
function look(snapshot: RideSnapshot, phone: boolean): Watch {
  const now = Math.max(0, finite(snapshot.time));
  const position = Math.max(1, Math.round(finite(snapshot.position, 1)));
  if (snapshot.seed !== watch.seed || now < watch.time - 1e-9) {
    watch = { seed: snapshot.seed, time: now, position, changedAt: Number.NEGATIVE_INFINITY, gained: false, hints: newHints(snapshot.seed) };
  } else if (position !== watch.position && snapshot.countdown <= 0) {
    watch.gained = position < watch.position;
    watch.changedAt = now;
  }
  watch.position = position;
  watch.time = now;

  const bend = Math.abs(finite(roadCurvature(snapshot.seed, snapshot.distance)));
  let bendAhead = 0;
  for (let ahead = 18; ahead <= 60; ahead += 6) {
    bendAhead = Math.max(bendAhead, Math.abs(finite(roadCurvature(snapshot.seed, snapshot.distance + ahead))));
  }
  watch.hints = stepHints(watch.hints, snapshot, { bend, bendAhead, phone });
  return watch;
}

// ---------- plaques ----------

function drawPlace(c: Ctx, layout: HudLayout, snapshot: RideSnapshot, age: number, gained: boolean, reduced: boolean): void {
  const b = layout.place;
  const s = layout.scale;
  const grow = popScale(age, reduced);
  c.save();
  if (grow !== 1) {
    // Grow from the left edge, so the badge never leaves the screen.
    c.translate(b.x, b.y + b.h / 2);
    c.scale(grow, grow);
    c.translate(-b.x, -(b.y + b.h / 2));
  }
  plaque(c, b, layout.radius);
  const fresh = popGlow(age);
  if (fresh > 0) {
    // A change of place is marked by an outline and an arrow, not by colour alone.
    c.beginPath();
    c.roundRect(b.x, b.y, b.w, b.h, Math.min(layout.radius, b.h / 2));
    c.strokeStyle = alpha(gained ? TOKENS.ember : TOKENS.bone, fresh);
    c.lineWidth = Math.max(2, 3 * s);
    c.stroke();
    const ax = b.x + b.w - layout.pad - 9 * s;
    const ay = b.y + layout.pad + 9 * s;
    const dir = gained ? -1 : 1;
    c.beginPath();
    c.moveTo(ax, ay + dir * 8 * s);
    c.lineTo(ax - 8 * s, ay - dir * 6 * s);
    c.lineTo(ax + 8 * s, ay - dir * 6 * s);
    c.closePath();
    c.fillStyle = alpha(gained ? TOKENS.ember : TOKENS.bone, fresh);
    c.fill();
  }
  font(c, layout.labelPx, FONTS.ui, 400);
  text(c, 'Place', b.x + layout.pad, b.y + layout.pad * 0.7, TOKENS.bone, 'left', 'top');
  const of = `of ${formatCount(snapshot.racers)}`;
  const ofPx = Math.max(layout.labelPx, Math.round(22 * s));
  const baseline = b.y + b.h - layout.pad;
  font(c, ofPx, FONTS.ui, 500);
  text(c, of, b.x + b.w - layout.pad, baseline, TOKENS.bone, 'right', 'alphabetic');
  const place = ordinal(snapshot.position);
  const room = b.w - 2 * layout.pad - textWidth(of, ofPx, false) - 8 * s;
  const px = fitPx(place, layout.bigPx, room, false);
  font(c, px, FONTS.display, 700);
  text(c, place, b.x + layout.pad, baseline, TOKENS.bone, 'left', 'alphabetic');
  if (snapshot.position === 1) {
    // Leading is said twice: the word "1st" and an ember rule under it.
    c.fillStyle = TOKENS.ember;
    c.fillRect(b.x + layout.pad, baseline + 3 * s, textWidth(place, px, false) * 0.8, Math.max(2, 3 * s));
  }
  c.restore();
}

/** How wide `value` is in the font set now. Falls back to the upper estimate when the canvas cannot say. */
function measured(c: Ctx, value: string, px: number): number {
  const width = finite(c.measureText?.(value)?.width ?? Number.NaN, Number.NaN);
  return Number.isFinite(width) && width > 0 ? width : textWidth(value, px, false);
}

/** The words on the candles and the lantern plaques, in the size and font of "Lap" and "Time". */
export const LIVES_LABEL = 'Lives';
export const LANTERNS_LABEL = 'Lanterns';

/** Draws a plaque's label at its top left, as on the place badge, and returns its right edge. */
function cornerLabel(c: Ctx, layout: HudLayout, b: Box, label: string): number {
  font(c, layout.labelPx, FONTS.ui, 400);
  text(c, label, b.x + layout.pad, b.y + layout.pad * 0.7, TOKENS.bone, 'left', 'top');
  return b.x + layout.pad + measured(c, label, layout.labelPx);
}

/** The candle slots: the space right of the label, split evenly, one slot per candle of the layout. */
export function candleSlots(layout: HudLayout, labelRight: number): Box[] {
  const b = layout.lives;
  const from = finite(labelRight, b.x + layout.pad) + 8 * layout.scale;
  const room = Math.max(0, b.x + b.w - layout.pad - from);
  const count = Math.max(1, layout.candles.length);
  return layout.candles.map((slot, i) => ({ x: from + (i * room) / count, y: slot.y, w: room / count, h: slot.h }));
}

function drawLives(c: Ctx, layout: HudLayout, snapshot: RideSnapshot, flicker: number): void {
  plaque(c, layout.lives, layout.radius);
  const labelRight = cornerLabel(c, layout, layout.lives, LIVES_LABEL);
  candleSlots(layout, labelRight).forEach((slot, i) => {
    const lit = i < snapshot.lives;
    const x = slot.x + slot.w / 2;
    const wide = Math.min(slot.w * 0.42, slot.h * 0.24);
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

/** The label on top; under it the lantern picture on the left and the count on the right. */
function drawLanterns(c: Ctx, layout: HudLayout, snapshot: RideSnapshot): void {
  const b = layout.lanterns;
  const s = layout.scale;
  plaque(c, b, layout.radius);
  cornerLabel(c, layout, b, LANTERNS_LABEL);
  const top = b.y + layout.pad * 0.7 + layout.labelPx + 2 * s; // under the label
  const low = b.y + b.h - layout.pad * 0.5;
  const mid = (top + low) / 2;
  const size = Math.max(1, low - top);
  c.save();
  c.beginPath();
  c.roundRect(b.x, b.y, b.w, b.h, Math.min(layout.radius, b.h / 2));
  c.clip();
  lantern(c, b.x + layout.pad + size * 0.3, top, size);
  c.restore();
  const value = formatCount(snapshot.lanterns);
  const room = b.w - 2 * layout.pad - size * 0.7;
  font(c, fitPx(value, Math.min(layout.valuePx, Math.round(size)), room, true), FONTS.mono);
  text(c, value, b.x + b.w - layout.pad, mid, TOKENS.bone, 'right');
}

/** The word that names the boost state, so it never rests on colour alone. */
export function boostWord(snapshot: RideSnapshot): string {
  if (snapshot.boosting) return 'Boosting';
  if (boostFull(snapshot.boostCharge, snapshot.boostTier)) return 'Full';
  // Below tier 1 nothing can be spent, empty or partly refilled by drifts and lanterns (#100).
  return snapshot.boostTier > 0 ? `Tier ${snapshot.boostTier}` : 'Not ready';
}

/** The caption beside the dial: the name, three pips and the tier in words. */
function drawBoost(c: Ctx, layout: HudLayout, snapshot: RideSnapshot): void {
  const b = layout.boost;
  plaque(c, b, layout.radius);
  font(c, layout.labelPx, FONTS.ui, 400);
  text(c, 'Soul boost', b.x + layout.pad, b.y + layout.pad * 0.7, TOKENS.bone, 'left', 'top');
  const tier = snapshot.boostTier;
  let mid = b.y + b.h - layout.pad - 7 * layout.scale;
  layout.boostTiers.forEach((slot, i) => {
    const tint = TIER_TINTS[i] ?? TOKENS.bone;
    const radius = Math.min(slot.h / 2, 4 * layout.scale);
    mid = slot.y + slot.h / 2;
    c.beginPath();
    c.roundRect(slot.x, slot.y, slot.w, slot.h, radius);
    c.fillStyle = tier > i ? tint : TRACK;
    c.fill();
    if (tier > i) {
      c.strokeStyle = mix(tint, TOKENS.bone, 0.4);
      c.lineWidth = Math.max(1, 1.5 * layout.scale);
      c.stroke();
    }
  });
  const word = boostWord(snapshot);
  if (word) {
    font(c, fitPx(word, layout.labelPx, boostWordRoom(layout), false), FONTS.ui, 500);
    text(c, word, b.x + b.w - layout.pad, mid, TOKENS.bone, 'right');
  }
}

/** The speed dial: a dark disc, the speed as an arc and a number, the soul boost around it. */
function drawDial(c: Ctx, layout: HudLayout, snapshot: RideSnapshot, flicker: number, reduced: boolean): void {
  const d = layout.dial;
  const s = layout.scale;
  c.beginPath();
  c.arc(d.cx, d.cy, d.r, 0, TAU);
  c.fillStyle = PLAQUE;
  c.fill();
  c.strokeStyle = PLAQUE_EDGE;
  c.lineWidth = 1;
  c.stroke();

  // The soul boost: three arcs, one per tier.
  const full = boostFull(snapshot.boostCharge, snapshot.boostTier);
  const pulse = reduced ? 0.7 : 0.55 + 0.35 * Math.sin(flicker * 0.9);
  if (snapshot.boosting || full) {
    // A soft glow under the arc: spectral when it is full, ember while it burns.
    const tint = snapshot.boosting ? TOKENS.ember : TOKENS.spectral;
    c.lineCap = 'round';
    for (const [wide, strength] of [
      [3.2, 0.14],
      [2, 0.26],
    ] as const) {
      c.beginPath();
      c.arc(d.cx, d.cy, d.boostR, DIAL_START, DIAL_END);
      c.strokeStyle = alpha(tint, strength * pulse);
      c.lineWidth = d.band * wide;
      c.stroke();
    }
  }
  c.lineCap = 'butt';
  boostArcs(snapshot.boostCharge, snapshot.boostTier).forEach((arc, i) => {
    const tint = TIER_TINTS[i] ?? TOKENS.bone;
    c.beginPath();
    c.arc(d.cx, d.cy, d.boostR, arc.from, arc.to);
    c.strokeStyle = TRACK;
    c.lineWidth = d.band;
    c.stroke();
    if (arc.fill > arc.from + 1e-4) {
      c.beginPath();
      c.arc(d.cx, d.cy, d.boostR, arc.from, arc.fill);
      c.strokeStyle = tint;
      c.lineWidth = d.band;
      c.stroke();
    }
    if (arc.lit) {
      // A reached tier gets an outline, so it reads without colour.
      c.strokeStyle = mix(tint, TOKENS.bone, 0.5);
      c.lineWidth = Math.max(1, 1.5 * s);
      for (const edge of [-0.5, 0.5]) {
        c.beginPath();
        c.arc(d.cx, d.cy, Math.max(1, d.boostR + edge * d.band), arc.from, arc.to);
        c.stroke();
      }
    }
  });

  // The speed: a thin arc with ticks, and a knob where the needle would point.
  const thin = Math.max(2, 4 * s);
  c.lineCap = 'round';
  c.beginPath();
  c.arc(d.cx, d.cy, d.speedR, DIAL_START, DIAL_END);
  c.strokeStyle = TRACK;
  c.lineWidth = thin;
  c.stroke();
  const angle = dialAngle(snapshot.speed);
  if (angle > DIAL_START + 1e-4) {
    c.beginPath();
    c.arc(d.cx, d.cy, d.speedR, DIAL_START, angle);
    c.strokeStyle = TOKENS.bone;
    c.lineWidth = thin;
    c.stroke();
  }
  c.strokeStyle = alpha(TOKENS.bone, 0.5);
  c.lineWidth = Math.max(1, 1.5 * s);
  c.beginPath();
  for (let i = 0; i <= 6; i += 1) {
    const a = DIAL_START + ((DIAL_END - DIAL_START) * i) / 6;
    const inner = Math.max(1, d.speedR - 10 * s);
    const outer = Math.max(1, d.speedR - 5 * s);
    c.moveTo(d.cx + Math.cos(a) * inner, d.cy + Math.sin(a) * inner);
    c.lineTo(d.cx + Math.cos(a) * outer, d.cy + Math.sin(a) * outer);
  }
  c.stroke();
  c.beginPath();
  c.arc(d.cx + Math.cos(angle) * d.speedR, d.cy + Math.sin(angle) * d.speedR, Math.max(2, 5 * s), 0, TAU);
  c.fillStyle = TOKENS.bone;
  c.fill();
  c.strokeStyle = TOKENS.ink;
  c.lineWidth = Math.max(1, 1.5 * s);
  c.stroke();

  // Sized for three digits so the number does not jump about as it changes.
  const room = Math.max(1, (d.speedR - 12 * s) * 2);
  font(c, fitPx('000', layout.dialPx, room, true), FONTS.mono);
  text(c, formatSpeed(snapshot.speed), d.cx, d.cy - 4 * s, TOKENS.bone, 'center');
  font(c, layout.labelPx, FONTS.ui, 400);
  text(c, 'km/h', d.cx, d.cy + layout.dialPx * 0.74, TOKENS.bone, 'center');
}

/** All eight racers along the lap. Rivals are dots in their colours, the player a larger diamond. */
function drawStrip(c: Ctx, layout: HudLayout, snapshot: RideSnapshot): void {
  const b = layout.progress;
  const s = layout.scale;
  plaque(c, b, layout.radius);
  const mid = b.y + b.h / 2;
  const track = stripTrack(b);
  c.lineCap = 'round';
  c.strokeStyle = alpha(TOKENS.bone, 0.45);
  c.lineWidth = Math.max(1, 2 * s);
  c.beginPath();
  c.moveTo(track.from, mid);
  c.lineTo(track.to, mid);
  // End posts: where the lap starts and where it ends.
  c.moveTo(track.from, mid - b.h * 0.26);
  c.lineTo(track.from, mid + b.h * 0.26);
  c.moveTo(track.to, mid - b.h * 0.26);
  c.lineTo(track.to, mid + b.h * 0.26);
  c.stroke();

  for (const mark of stripMarks(snapshot, b)) {
    c.beginPath();
    if (mark.player) {
      const r = b.h * 0.36;
      c.moveTo(mark.x, mid - r);
      c.lineTo(mark.x + r * 0.8, mid);
      c.lineTo(mark.x, mid + r);
      c.lineTo(mark.x - r * 0.8, mid);
      c.closePath();
      c.fillStyle = TOKENS.spectral;
      c.fill();
      c.strokeStyle = TOKENS.ink;
      c.lineWidth = Math.max(1.5, 2 * s);
      c.stroke();
    } else {
      // A rival still ahead is a full dot; one already passed is a little smaller.
      c.arc(mark.x, mid, b.h * (mark.ahead ? 0.2 : 0.15), 0, TAU);
      c.fillStyle = mark.character ? RACER_ACCENTS[mark.character] : TOKENS.boneDim;
      c.fill();
      c.strokeStyle = TOKENS.ink;
      c.lineWidth = Math.max(1, 1.5 * s);
      c.stroke();
    }
  }
}

/** The small picture on a hint card. Each kind has its own shape. */
function hintGlyph(c: Ctx, kind: HintKind, x: number, y: number, r: number): void {
  c.beginPath();
  c.arc(x, y, r, 0, TAU);
  c.fillStyle = TOKENS.ink3;
  c.fill();
  c.strokeStyle = alpha(TOKENS.bone, 0.5);
  c.lineWidth = Math.max(1, r * 0.08);
  c.stroke();
  c.lineCap = 'round';
  c.lineJoin = 'round';
  c.strokeStyle = TOKENS.bone;
  c.lineWidth = Math.max(1.5, r * 0.16);
  c.beginPath();
  switch (kind) {
    case 'drift':
      // A road that bends away.
      c.arc(x - r * 0.45, y + r * 0.45, r * 0.8, -Math.PI / 2, 0);
      c.moveTo(x + r * 0.35, y + r * 0.45);
      c.lineTo(x + r * 0.1, y + r * 0.12);
      c.moveTo(x + r * 0.35, y + r * 0.45);
      c.lineTo(x + r * 0.62, y + r * 0.14);
      break;
    case 'boost':
      break; // a flame, drawn below
    case 'brake':
      // A down chevron over a bar: slow down to the line. Two upright bars would read as pause.
      c.moveTo(x - r * 0.4, y - r * 0.38);
      c.lineTo(x, y + r * 0.02);
      c.lineTo(x + r * 0.4, y - r * 0.38);
      c.moveTo(x - r * 0.46, y + r * 0.42);
      c.lineTo(x + r * 0.46, y + r * 0.42);
      break;
    case 'pass':
      // An arrow up.
      c.moveTo(x, y + r * 0.45);
      c.lineTo(x, y - r * 0.45);
      c.moveTo(x - r * 0.36, y - r * 0.08);
      c.lineTo(x, y - r * 0.45);
      c.lineTo(x + r * 0.36, y - r * 0.08);
      break;
  }
  c.stroke();
  if (kind === 'boost') flame(c, x, y + r * 0.55, r * 1.1);
}

function drawHint(c: Ctx, layout: HudLayout, card: HintCard, now: number, reduced: boolean): void {
  const b = layout.hint;
  const s = layout.scale;
  const fade = reduced ? 1 : hintFade(card, now);
  if (fade <= 0) return;
  c.save();
  c.globalAlpha = clamp(fade, 0, 1);
  if (!reduced) c.translate((1 - fade) * 18 * s, 0); // it slides in from the edge
  plaque(c, b, layout.radius);
  const r = hintGlyphRadius(layout);
  const gx = b.x + layout.pad + r;
  hintGlyph(c, card.kind, gx, b.y + b.h / 2, r);
  const left = gx + r + layout.pad;
  const room = hintTextRoom(layout);
  font(c, fitPx(card.label, layout.labelPx, room, false), FONTS.ui, 400);
  text(c, card.label, left, b.y + layout.pad * 0.9, TOKENS.bone, 'left', 'top');
  font(c, fitPx(card.text, layout.hintPx, room, false), FONTS.ui, 500);
  text(c, card.text, left, b.y + b.h - layout.pad, TOKENS.bone, 'left', 'alphabetic');
  c.restore();
}

/** Cobwebs in the top corners. Drawn under the plaques. */
export function drawCobwebs(c: Ctx, view: Viewport, layout: HudLayout): void {
  cobweb(c, 0, 1, 190 * layout.scale);
  cobweb(c, view.width, -1, 170 * layout.scale);
}

/**
 * The whole race HUD. `flicker` is a moving number for the candle flames; keep it
 * still (0) for reduced motion. `options` is optional: see HudOptions.
 */
export function drawHud(c: Ctx, view: Viewport, layout: HudLayout, snapshot: RideSnapshot, flicker: number, options?: HudOptions): void {
  const reduced = options?.reduced ?? flicker === 0;
  const seen = look(snapshot, options?.phone ?? hudLive.phone);
  c.save();
  c.lineJoin = 'round';
  drawCobwebs(c, view, layout);
  // The end screens tell the whole story themselves; the HUD steps back for them.
  if (hudLive.screen === 'finished' || hudLive.screen === 'over') {
    c.restore();
    return;
  }
  drawPlace(c, layout, snapshot, seen.time - seen.changedAt, seen.gained, reduced);
  plaque(c, layout.lap, layout.radius);
  pair(c, layout.lap, layout, 'Lap', formatLap(snapshot.lap, snapshot.laps));
  plaque(c, layout.timer, layout.radius);
  pair(c, layout.timer, layout, 'Time', formatTime(snapshot.time));
  drawLives(c, layout, snapshot, flicker);
  drawLanterns(c, layout, snapshot);
  drawBoost(c, layout, snapshot);
  drawDial(c, layout, snapshot, flicker, reduced);
  drawStrip(c, layout, snapshot);
  if (seen.hints.card && options?.hints !== false) drawHint(c, layout, seen.hints.card, seen.time, reduced);
  c.restore();
}

/**
 * The start countdown: a large numeral on a dark disc for each beat, a ring that
 * closes over the second, three candles that light one per beat, then "Go".
 * `goAge` is seconds since the race started, or a negative number while the
 * countdown still runs. With `reduced` nothing scales and no ring moves.
 */
export function drawCountdown(c: Ctx, view: Viewport, snapshot: RideSnapshot, goAge: number, reduced: boolean): void {
  const counting = snapshot.countdown > 0;
  const going = !counting && goAge >= 0 && goAge < 0.9;
  if (!counting && !going) return;
  const px = Math.max(48, finite(view.height, 720) * 0.3);
  const x = view.width / 2;
  const y = view.height * 0.37;
  const disc = px * 0.66;
  const unit = px / 216;

  let label = 'Go';
  let tint: string = TOKENS.spectral;
  let grow = 1;
  let opacity = 1;
  let into = 0;
  let lit = 3;
  if (counting) {
    const count = Math.max(1, Math.ceil(snapshot.countdown));
    into = clamp(count - snapshot.countdown, 0, 1); // 0 -> 1 across the second
    label = String(count);
    tint = TOKENS.bone;
    lit = clamp(4 - count, 0, 3);
    if (!reduced) {
      // Each beat lands: large and faint, then full size and solid, then it thins out.
      grow = 1 + 0.5 * Math.pow(1 - clamp(into * 2.4, 0, 1), 3);
      opacity = clamp(into * 9, 0, 1) * clamp(0.35 + (1 - into) * 3, 0, 1);
    }
  } else {
    opacity = clamp(1 - goAge / 0.9, 0, 1);
    if (!reduced) grow = 1 + goAge * 0.3;
  }

  c.save();
  c.lineJoin = 'round';
  // The disc keeps the numeral readable over any scene.
  c.globalAlpha = counting ? 1 : opacity;
  c.beginPath();
  c.arc(x, y, disc, 0, TAU);
  c.fillStyle = alpha(TOKENS.ink, 0.8);
  c.fill();
  c.beginPath();
  c.arc(x, y, disc - 9 * unit, 0, TAU);
  c.strokeStyle = TRACK;
  c.lineWidth = Math.max(2, 6 * unit);
  c.stroke();
  if (!reduced) {
    c.lineCap = 'round';
    if (counting && into > 0.001) {
      c.beginPath();
      c.arc(x, y, disc - 9 * unit, -Math.PI / 2, -Math.PI / 2 + into * TAU);
      c.strokeStyle = TOKENS.ember;
      c.lineWidth = Math.max(2, 6 * unit);
      c.stroke();
    }
    if (going) {
      // The go moment: a ring opens out from the disc.
      c.beginPath();
      c.arc(x, y, disc * (1 + goAge * 1.5), 0, TAU);
      c.strokeStyle = alpha(TOKENS.spectral, opacity * 0.8);
      c.lineWidth = Math.max(2, 7 * unit);
      c.stroke();
    }
  } else if (going) {
    c.beginPath();
    c.arc(x, y, disc - 9 * unit, 0, TAU);
    c.strokeStyle = TOKENS.spectral;
    c.lineWidth = Math.max(2, 6 * unit);
    c.stroke();
  }

  // Three candles under the numeral: one more is lit on each beat, all three on "Go".
  const candleY = y + disc * 0.74;
  const wax = 9 * unit;
  for (let i = 0; i < 3; i += 1) {
    const cx = x + (i - 1) * 34 * unit;
    c.fillStyle = i < lit ? TOKENS.bone : alpha(TOKENS.boneDim, 0.55);
    c.beginPath();
    c.roundRect(cx - wax / 2, candleY - wax * 1.6, wax, wax * 1.6, wax * 0.2);
    c.fill();
    if (i < lit) flame(c, cx, candleY - wax * 1.7, 20 * unit);
  }

  c.globalAlpha = opacity;
  c.translate(x, y - disc * 0.08);
  c.scale(grow, grow);
  font(c, px * 0.86, FONTS.display, 700);
  c.lineWidth = px * 0.07;
  c.strokeStyle = alpha(TOKENS.ink, 0.9);
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.strokeText(label, 0, 0);
  text(c, label, 0, px * 0.03, TOKENS.emberDeep, 'center');
  text(c, label, 0, 0, tint, 'center');
  c.restore();
}
