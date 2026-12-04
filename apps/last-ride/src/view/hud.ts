// HUD maths: what the numbers say and where each plaque sits. Pure, no canvas.

import type { Viewport } from './projection';
import { clamp, finite } from './ride';
import type { RideSnapshot } from './ride';

// ---------- formats ----------

/** 1 -> "1st", 2 -> "2nd", 11 -> "11th". Hostile numbers become "1st". */
export function ordinal(n: number): string {
  const v = clamp(Math.round(finite(n, 1)), 1, 99);
  const tens = v % 100;
  const ones = v % 10;
  const suffix = tens >= 11 && tens <= 13 ? 'th' : ones === 1 ? 'st' : ones === 2 ? 'nd' : ones === 3 ? 'rd' : 'th';
  return `${v}${suffix}`;
}

/** Race time as m:ss.hh, capped at 99:59.99. */
export function formatTime(seconds: number): string {
  const total = Math.round(clamp(finite(seconds), 0, 5999.99) * 100);
  const minutes = Math.floor(total / 6000);
  const secs = Math.floor((total % 6000) / 100);
  const hundredths = total % 100;
  return `${minutes}:${String(secs).padStart(2, '0')}.${String(hundredths).padStart(2, '0')}`;
}

/** Metres per second to whole kilometres per hour, 0..999. */
export function formatSpeed(metresPerSecond: number): string {
  return String(Math.round(clamp(finite(metresPerSecond) * 3.6, 0, 999)));
}

export function formatLap(lap: number, laps: number): string {
  const total = clamp(Math.round(finite(laps, 1)), 1, 99);
  const now = clamp(Math.round(finite(lap, 1)), 1, total);
  return `${now} / ${total}`;
}

/** A whole count, 0..999. */
export function formatCount(n: number): string {
  return String(clamp(Math.floor(finite(n)), 0, 999));
}

/** Whole metres with a unit, for the game over screen. */
export function formatDistance(metres: number): string {
  return `${Math.floor(clamp(finite(metres), 0, 999999))} m`;
}

// ---------- text fitting ----------

/** An upper estimate of the width of `text` at `px`. Mono is exact for IBM Plex Mono (0.6 em). */
export function textWidth(text: string, px: number, mono: boolean): number {
  return text.length * Math.max(0, finite(px)) * (mono ? 0.6 : 0.64);
}

/** The largest size up to `px` at which `text` fits `maxWidth`, never under `minPx`. */
export function fitPx(text: string, px: number, maxWidth: number, mono: boolean, minPx = MIN_TEXT_PX): number {
  const perPx = textWidth(text, 1, mono);
  if (perPx <= 0) return Math.max(minPx, px);
  const fits = Math.floor(Math.max(0, finite(maxWidth)) / perPx);
  return Math.max(minPx, Math.min(px, fits));
}

// ---------- layout ----------

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface HudLayout {
  scale: number;
  labelPx: number;
  valuePx: number;
  bigPx: number; // the place badge
  pad: number; // inner padding of a plaque
  radius: number;
  place: Box;
  lap: Box;
  timer: Box;
  lives: Box;
  lanterns: Box;
  speed: Box;
  boost: Box;
  progress: Box;
  candles: Box[]; // one per life, inside `lives`
  boostTiers: Box[]; // three, inside `boost`
  // Round 2 (issue #47)
  dialPx: number; // the number in the speed dial
  hintPx: number; // the main line of a hint card
  dial: Dial; // the speed dial, inside `speed`
  hint: Box; // where a hint card shows, for a short time
}

/** The speed dial: a circle inside the `speed` box. */
export interface Dial {
  cx: number;
  cy: number;
  r: number; // the dark disc
  boostR: number; // the middle of the boost arc
  speedR: number; // the middle of the speed arc
  band: number; // how thick the boost arc is
}

export const MIN_VIEW_WIDTH = 480;
export const MIN_VIEW_HEIGHT = 270;
export const MIN_TEXT_PX = 12;
const DESIGN_WIDTH = 1280;
const DESIGN_HEIGHT = 720;

/**
 * Where every HUD plaque sits for a canvas of `view` CSS pixels. Designed at 1280 by 720
 * and scaled by the smaller of the two ratios, so it fits any canvas of 480 by 270 or more.
 */
export function layoutHud(view: Viewport, lives = 3): HudLayout {
  const width = Math.max(MIN_VIEW_WIDTH, finite(view.width, MIN_VIEW_WIDTH));
  const height = Math.max(MIN_VIEW_HEIGHT, finite(view.height, MIN_VIEW_HEIGHT));
  const s = clamp(Math.min(width / DESIGN_WIDTH, height / DESIGN_HEIGHT), 0.375, 2.5);
  const m = 20 * s; // margin to the canvas edge
  const gap = 12 * s;
  const pad = 12 * s;
  const row = 66 * s;

  const place: Box = { x: m, y: m, w: 232 * s, h: 112 * s };

  const lapW = 150 * s;
  const timerW = 216 * s;
  const midX = (width - (lapW + gap + timerW)) / 2;
  const lap: Box = { x: midX, y: m, w: lapW, h: row };
  const timer: Box = { x: midX + lapW + gap, y: m, w: timerW, h: row };

  const lanternsW = 124 * s;
  const livesW = 150 * s;
  const lanterns: Box = { x: width - m - lanternsW, y: m, w: lanternsW, h: row };
  const livesBox: Box = { x: lanterns.x - gap - livesW, y: m, w: livesW, h: row };

  // Bottom right: the speed dial, with the boost caption to its left.
  const dialSize = 176 * s;
  const speed: Box = { x: width - m - dialSize, y: height - m - dialSize, w: dialSize, h: dialSize };
  const boostW = 216 * s;
  const boost: Box = { x: speed.x - gap - boostW, y: height - m - row, w: boostW, h: row };
  const progressH = 40 * s;
  const progressW = 400 * s;
  const progress: Box = { x: (width - progressW) / 2, y: height - m - progressH, w: progressW, h: progressH };

  const count = clamp(Math.round(finite(lives, 3)), 1, 5);
  const candleW = (livesBox.w - 2 * pad) / count;
  const candles: Box[] = [];
  for (let i = 0; i < count; i += 1) {
    candles.push({ x: livesBox.x + pad + i * candleW, y: livesBox.y + pad * 0.5, w: candleW, h: livesBox.h - pad });
  }

  const labelPx = Math.max(MIN_TEXT_PX, Math.round(18 * s));
  // Three pips in the lower half of the caption, left of the word that names the tier.
  const tierGap = 5 * s;
  const tierH = 10 * s;
  const tierY = boost.y + boost.h - pad - 2 * s - tierH;
  const tierW = 24 * s;
  const boostTiers: Box[] = [0, 1, 2].map((i) => ({ x: boost.x + pad + i * (tierW + tierGap), y: tierY, w: tierW, h: tierH }));

  return {
    scale: s,
    labelPx,
    valuePx: Math.max(MIN_TEXT_PX, Math.round(30 * s)),
    bigPx: Math.max(MIN_TEXT_PX, Math.round(60 * s)),
    pad,
    radius: 14 * s,
    place,
    lap,
    timer,
    lives: livesBox,
    lanterns,
    speed,
    boost,
    progress,
    candles,
    boostTiers,
    dialPx: Math.max(MIN_TEXT_PX, Math.round(40 * s)),
    hintPx: Math.max(MIN_TEXT_PX, Math.round(22 * s)),
    dial: {
      cx: speed.x + speed.w / 2,
      cy: speed.y + speed.h / 2,
      r: dialSize / 2,
      boostR: dialSize / 2 - 11 * s,
      speedR: dialSize / 2 - 27 * s,
      band: 10 * s,
    },
    // Right edge, under the top row: beside the road, never on the kart.
    hint: { x: width - m - 420 * s, y: m + row + gap, w: 420 * s, h: 84 * s },
  };
}

// ---------- round 2: keep-clear boxes and contrast ----------

/** The centre block: a third of the screen wide and tall. No plaque may touch it. */
export function centreBlock(view: Viewport): Box {
  const width = Math.max(MIN_VIEW_WIDTH, finite(view.width, MIN_VIEW_WIDTH));
  const height = Math.max(MIN_VIEW_HEIGHT, finite(view.height, MIN_VIEW_HEIGHT));
  return { x: width / 3, y: height / 3, w: width / 3, h: height / 3 };
}

/** Where the player's kart is drawn, with room to lean and drift. Hint cards stay out of it. */
export function kartBlock(view: Viewport): Box {
  const width = Math.max(MIN_VIEW_WIDTH, finite(view.width, MIN_VIEW_WIDTH));
  const height = Math.max(MIN_VIEW_HEIGHT, finite(view.height, MIN_VIEW_HEIGHT));
  return { x: width * 0.34, y: height * 0.5, w: width * 0.32, h: height * 0.45 };
}

/** The radius of the small picture on a hint card. */
export function hintGlyphRadius(layout: HudLayout): number {
  return 22 * layout.scale;
}

/** How wide the words on a hint card may be: the card less its padding and its picture. */
export function hintTextRoom(layout: HudLayout): number {
  return Math.max(0, layout.hint.w - 3 * layout.pad - 2 * hintGlyphRadius(layout));
}

/** How wide the word beside the boost pips may be. */
export function boostWordRoom(layout: HudLayout): number {
  const last = layout.boostTiers[layout.boostTiers.length - 1];
  const pipsEnd = last ? last.x + last.w : layout.boost.x + layout.pad;
  return Math.max(0, layout.boost.x + layout.boost.w - layout.pad - pipsEnd - 6 * layout.scale);
}

/** How solid a HUD plaque is. The rest lets the scene through. */
export const PLAQUE_ALPHA = 0.92;

type Rgb = readonly [number, number, number];

function luminance(rgb: Rgb): number {
  const lin = (v: number): number => {
    const u = clamp(v, 0, 255) / 255;
    return u <= 0.03928 ? u / 12.92 : Math.pow((u + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * lin(rgb[0]) + 0.7152 * lin(rgb[1]) + 0.0722 * lin(rgb[2]);
}

/**
 * WCAG contrast of `text` on a plaque of `plaque` colour at `alpha`, laid over a scene of `behind`.
 * Colours are 8-bit sRGB triples, the values the browser paints.
 */
export function contrastOnPlaque(text: Rgb, plaque: Rgb, behind: Rgb, alpha = PLAQUE_ALPHA): number {
  const a = clamp(alpha, 0, 1);
  const over = (i: 0 | 1 | 2): number => Math.round(plaque[i] * a + behind[i] * (1 - a));
  const ground = luminance([over(0), over(1), over(2)]);
  const ink = luminance(text);
  const hi = Math.max(ground, ink);
  const lo = Math.min(ground, ink);
  return (hi + 0.05) / (lo + 0.05);
}

/** Every plaque of a layout, for drawing and for overlap checks. */
export function plaques(layout: HudLayout): Box[] {
  return [layout.place, layout.lap, layout.timer, layout.lives, layout.lanterns, layout.speed, layout.boost, layout.progress];
}

export interface ProgressMark {
  x: number; // centre of the mark on screen
  player: boolean;
}

/** One mark per racer along the current lap. Rivals first, the player last so it is drawn on top. */
export function progressMarks(snapshot: RideSnapshot, strip: Box): ProgressMark[] {
  const lap = Number.isFinite(snapshot.lapLength) && snapshot.lapLength > 0 ? snapshot.lapLength : 1;
  const inset = Math.min(strip.w / 2, strip.h * 0.6);
  const along = (z: number): number => {
    const zz = Math.max(0, finite(z));
    const frac = (zz % lap) / lap;
    return strip.x + inset + clamp(frac, 0, 1) * (strip.w - 2 * inset);
  };
  const marks: ProgressMark[] = snapshot.rivals.map((r) => ({ x: along(r.z), player: false }));
  marks.push({ x: along(snapshot.distance), player: true });
  return marks;
}
