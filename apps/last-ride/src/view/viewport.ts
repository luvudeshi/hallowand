// Canvas backing store size from the CSS size and the device pixel ratio.

export const MAX_PIXEL_RATIO = 2;
/** Most pixels the backing store may hold: 2560 by 1440. Keeps the fill rate sane on 4K screens. */
export const PIXEL_BUDGET = 2560 * 1440;

export interface CanvasSize {
  width: number; // backing store pixels
  height: number;
  ratio: number; // backing pixels per CSS pixel
}

function atLeastOne(value: number): number {
  return Number.isFinite(value) && value >= 1 ? value : 1;
}

export function canvasSize(cssWidth: number, cssHeight: number, pixelRatio: number): CanvasSize {
  const w = Math.min(atLeastOne(cssWidth), 16384);
  const h = Math.min(atLeastOne(cssHeight), 16384);
  let ratio = Number.isFinite(pixelRatio) ? Math.max(1, Math.min(MAX_PIXEL_RATIO, pixelRatio)) : 1;
  const pixels = w * h * ratio * ratio;
  if (pixels > PIXEL_BUDGET) ratio *= Math.sqrt(PIXEL_BUDGET / pixels);
  return {
    width: Math.max(1, Math.floor(w * ratio)),
    height: Math.max(1, Math.floor(h * ratio)),
    ratio,
  };
}
