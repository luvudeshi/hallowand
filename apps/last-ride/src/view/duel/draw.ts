// Paints the compact HUD of one half: the player's name and place, lap and candles, the soul
// boost, the hit flash and, once this seat has stopped, the wait plaque. Layout: hud.ts.
// Every word sits on a solid plaque in --bone, as in the one-player HUD.

import { flame } from '../art-kit';
import type { Ctx } from '../art-kit';
import { boostWord } from '../draw-hud';
import { PLAQUE_ALPHA, fitPx, formatCount, formatLap, ordinal, textWidth } from '../hud';
import type { Box } from '../hud';
import { FONTS, TOKENS, alpha, mix } from '../palette';
import type { Viewport } from '../projection';
import { clamp } from '../ride';
import type { RideSnapshot } from '../ride';
import { waitLines } from './hud';
import type { DuelHudLayout } from './hud';

const PLAQUE = alpha(TOKENS.ink, PLAQUE_ALPHA);
const PLAQUE_EDGE = alpha(TOKENS.boneDim, 0.34);
const TRACK = alpha(TOKENS.bone, 0.16);
const TIER_TINTS = [TOKENS.bone, TOKENS.ember, TOKENS.spectral] as const;

export interface HalfHud {
  readonly name: string; // 'Player 1'
  readonly other: string; // 'Player 2'
  readonly hit: number; // 1 just after a hit, falling to 0
  readonly flicker: number; // 0 with reduced motion
}

function font(c: Ctx, px: number, family: string, weight = 500): void {
  c.font = `${weight} ${px}px ${family}`;
}

function text(c: Ctx, value: string, x: number, y: number, fill: string, align: CanvasTextAlign = 'left', baseline: CanvasTextBaseline = 'middle'): void {
  c.textAlign = align;
  c.textBaseline = baseline;
  c.fillStyle = fill;
  c.fillText(value, x, y);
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

function drawPlace(c: Ctx, l: DuelHudLayout, s: RideSnapshot, name: string): void {
  const b = l.place;
  plaque(c, b, l.radius);
  font(c, l.labelPx, FONTS.ui, 500);
  text(c, name, b.x + l.pad, b.y + l.pad * 0.8, TOKENS.bone, 'left', 'top');
  const of = `of ${formatCount(s.racers)}`;
  const baseline = b.y + b.h - l.pad;
  font(c, l.labelPx, FONTS.ui, 400);
  text(c, of, b.x + b.w - l.pad, baseline, TOKENS.bone, 'right', 'alphabetic');
  const place = ordinal(s.position);
  const room = b.w - 2 * l.pad - textWidth(of, l.labelPx, false) - 8 * l.scale;
  const px = fitPx(place, l.bigPx, room, false, l.labelPx);
  font(c, px, FONTS.display, 700);
  text(c, place, b.x + l.pad, baseline, TOKENS.bone, 'left', 'alphabetic');
  if (s.position === 1) {
    // Leading is said twice: the word "1st" and an ember rule under it.
    c.fillStyle = TOKENS.ember;
    c.fillRect(b.x + l.pad, baseline + 3 * l.scale, textWidth(place, px, false) * 0.8, Math.max(2, 3 * l.scale));
  }
}

function drawLap(c: Ctx, l: DuelHudLayout, s: RideSnapshot, flicker: number): void {
  const b = l.lap;
  plaque(c, b, l.radius);
  const mid = b.y + l.pad + l.labelPx * 0.6;
  font(c, l.labelPx, FONTS.ui, 400);
  text(c, 'Lap', b.x + l.pad, mid, TOKENS.bone);
  const value = formatLap(s.lap, s.laps);
  const room = b.w - 2 * l.pad - textWidth('Lap', l.labelPx, false) - 8 * l.scale;
  font(c, fitPx(value, l.valuePx, room, true, l.labelPx), FONTS.mono);
  text(c, value, b.x + b.w - l.pad, mid, TOKENS.bone, 'right');
  l.candles.forEach((slot, i) => {
    const lit = i < s.lives;
    const x = slot.x + slot.w / 2;
    const wide = Math.min(slot.w * 0.26, slot.h * 0.3);
    const tall = slot.h * 0.5;
    const foot = slot.y + slot.h;
    c.fillStyle = lit ? TOKENS.bone : alpha(TOKENS.boneDim, 0.55);
    c.beginPath();
    c.roundRect(x - wide / 2, foot - tall, wide, tall, wide * 0.2);
    c.fill();
    if (lit) {
      flame(c, x, foot - tall - wide * 0.15, slot.h * 0.36, Math.sin(flicker + i * 1.7) * wide * 0.12);
    } else {
      // A snuffed candle: no flame, a curl of smoke. Shape as well as colour.
      c.strokeStyle = alpha(TOKENS.boneDim, 0.7);
      c.lineWidth = Math.max(1, wide * 0.14);
      c.beginPath();
      c.moveTo(x, foot - tall - wide * 0.3);
      c.bezierCurveTo(x + wide * 0.7, foot - tall - wide * 0.8, x - wide * 0.7, foot - tall - wide * 1.3, x + wide * 0.2, foot - tall - wide * 1.8);
      c.stroke();
    }
  });
}

function drawBoost(c: Ctx, l: DuelHudLayout, s: RideSnapshot): void {
  const b = l.boost;
  plaque(c, b, l.radius);
  font(c, l.labelPx, FONTS.ui, 400);
  text(c, 'Soul boost', b.x + l.pad, b.y + l.pad * 0.8, TOKENS.bone, 'left', 'top');
  let mid = b.y + b.h / 2;
  l.pips.forEach((slot, i) => {
    const tint = TIER_TINTS[i] ?? TOKENS.bone;
    mid = slot.y + slot.h / 2;
    c.beginPath();
    c.roundRect(slot.x, slot.y, slot.w, slot.h, Math.min(slot.h / 2, 4 * l.scale));
    c.fillStyle = s.boostTier > i ? tint : TRACK;
    c.fill();
    if (s.boostTier > i) {
      c.strokeStyle = mix(tint, TOKENS.bone, 0.4);
      c.lineWidth = Math.max(1, 1.5 * l.scale);
      c.stroke();
    }
  });
  const word = boostWord(s);
  const last = l.pips[l.pips.length - 1];
  if (word && last) {
    const room = b.x + b.w - l.pad - (last.x + last.w) - 8 * l.scale;
    font(c, fitPx(word, l.labelPx, room, false, l.labelPx), FONTS.ui, 500);
    text(c, word, b.x + b.w - l.pad, mid, s.boosting ? TOKENS.ember : TOKENS.bone, 'right');
  }
}

function drawWait(c: Ctx, l: DuelHudLayout, lines: readonly [string, string]): void {
  const b = l.wait;
  c.save();
  c.shadowColor = alpha(TOKENS.ink, 0.7);
  c.shadowBlur = 40 * l.scale;
  plaque(c, b, l.radius);
  c.restore();
  const room = b.w - 2 * l.pad * 1.5;
  font(c, fitPx(lines[0], l.bigPx * 0.8, room, false, l.labelPx), FONTS.display, 700);
  text(c, lines[0], b.x + b.w / 2, b.y + b.h * 0.4, TOKENS.bone, 'center');
  font(c, fitPx(lines[1], l.labelPx * 1.1, room, false, l.labelPx), FONTS.ui, 400);
  text(c, lines[1], b.x + b.w / 2, b.y + b.h * 0.72, TOKENS.bone, 'center');
}

/** Gradients for one size of half, made once per size. */
export interface Edges {
  key: string;
  vignette: CanvasGradient;
  flash: CanvasGradient;
}

function edge(c: Ctx, view: Viewport, tint: string, strength: number, inner: number): CanvasGradient {
  const g = c.createRadialGradient(
    view.width / 2,
    view.height * 0.55,
    Math.max(view.width, view.height) * inner,
    view.width / 2,
    view.height * 0.55,
    Math.hypot(view.width, view.height) * 0.62,
  );
  g.addColorStop(0, alpha(tint, 0));
  g.addColorStop(1, alpha(tint, strength));
  return g;
}

export function edgesFor(c: Ctx, view: Viewport, old: Edges | null): Edges {
  const key = `${view.width}x${view.height}`;
  if (old && old.key === key) return old;
  return { key, vignette: edge(c, view, TOKENS.ink, 0.5, 0.34), flash: edge(c, view, TOKENS.blood, 0.6, 0.18) };
}

/** One half's HUD over its world. `showHud` false draws only the vignette (pairing, results). */
export function drawDuelHud(c: Ctx, view: Viewport, layout: DuelHudLayout, edges: Edges, s: RideSnapshot, hud: HalfHud, showHud: boolean): void {
  c.fillStyle = edges.vignette;
  c.fillRect(0, 0, view.width, view.height);
  if (hud.hit > 0.01) {
    c.globalAlpha = clamp(hud.hit, 0, 1);
    c.fillStyle = edges.flash;
    c.fillRect(0, 0, view.width, view.height);
    c.globalAlpha = 1;
  }
  if (!showHud) return;
  drawPlace(c, layout, s, hud.name);
  drawLap(c, layout, s, hud.flicker);
  drawBoost(c, layout, s);
  const lines = waitLines(s, hud.other);
  if (lines) drawWait(c, layout, lines);
}
