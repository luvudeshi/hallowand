// The compact HUD for one half of the split screen. Pure: where each plaque goes and what
// the wait plaque says. The one-player HUD scales down to 12 px at half width, so this one is
// laid out for a half from the start, with no text under 18 px. Drawing: draw.ts.

import { ordinal } from '../hud';
import type { Box } from '../hud';
import type { Viewport } from '../projection';
import { clamp, finite } from '../ride';
import type { RideSnapshot } from '../ride';

/** No text in a half is smaller than this, at any size from 480 by 540 up. */
export const DUEL_TEXT_FLOOR = 18;
export const MIN_HALF_WIDTH = 480;
export const MIN_HALF_HEIGHT = 540;
const DESIGN_WIDTH = 640;
const DESIGN_HEIGHT = 720;

export interface DuelHudLayout {
  readonly scale: number;
  readonly labelPx: number;
  readonly valuePx: number;
  readonly bigPx: number;
  readonly pad: number;
  readonly radius: number;
  /** Top left: the player's name and place. */
  readonly place: Box;
  /** Top right: the lap and the candles. */
  readonly lap: Box;
  readonly candles: readonly Box[];
  /** Bottom left: the soul boost, three pips and a word. */
  readonly boost: Box;
  readonly pips: readonly Box[];
  /** Centre: the plaque shown once this seat has stopped. */
  readonly wait: Box;
}

function px(value: number): number {
  return Math.max(DUEL_TEXT_FLOOR, Math.round(value));
}

/** Where every plaque of one half sits, for a half of `view` CSS pixels. */
export function layoutDuelHud(view: Viewport, lives = 3): DuelHudLayout {
  const width = Math.max(MIN_HALF_WIDTH, finite(view.width, MIN_HALF_WIDTH));
  const height = Math.max(MIN_HALF_HEIGHT, finite(view.height, MIN_HALF_HEIGHT));
  const s = clamp(Math.min(width / DESIGN_WIDTH, height / DESIGN_HEIGHT), 0.75, 1.6);
  const m = 16 * s;
  const pad = 12 * s;

  const place: Box = { x: m, y: m, w: 210 * s, h: 108 * s };
  const lap: Box = { x: width - m - 210 * s, y: m, w: 210 * s, h: 108 * s };
  const count = clamp(Math.round(finite(lives, 3)), 1, 5);
  const slotW = (lap.w - 2 * pad) / count;
  const candles: Box[] = [];
  for (let i = 0; i < count; i += 1) {
    candles.push({ x: lap.x + pad + i * slotW, y: lap.y + lap.h * 0.46, w: slotW, h: lap.h * 0.54 - pad * 0.5 });
  }

  const boost: Box = { x: m, y: height - m - 80 * s, w: 290 * s, h: 80 * s };
  const pipW = 26 * s;
  const pipGap = 5 * s;
  const pipH = 10 * s;
  const pips: Box[] = [0, 1, 2].map((i) => ({
    x: boost.x + pad + i * (pipW + pipGap),
    y: boost.y + boost.h - pad - pipH - 4 * s,
    w: pipW,
    h: pipH,
  }));

  const waitW = Math.min(width - 2 * m, 420 * s);
  const waitH = 150 * s;
  const wait: Box = { x: (width - waitW) / 2, y: height * 0.42 - waitH / 2, w: waitW, h: waitH };

  return {
    scale: s,
    labelPx: px(18 * s),
    valuePx: px(28 * s),
    bigPx: px(48 * s),
    pad,
    radius: 14 * s,
    place,
    lap,
    candles,
    boost,
    pips,
    wait,
  };
}

/** The plaques a half always shows, for drawing and for overlap checks. */
export function duelPlaques(layout: DuelHudLayout): Box[] {
  return [layout.place, layout.lap, layout.boost];
}

/** The two lines of the wait plaque once this seat has stopped, or null while it races. */
export function waitLines(snapshot: RideSnapshot, other: string): readonly [string, string] | null {
  const waiting = `Waiting for ${other}.`;
  if (snapshot.finished) return [`Finished ${ordinal(snapshot.finishPlace)}.`, waiting];
  if (snapshot.gameOver) return ['The candles are out.', waiting];
  return null;
}
