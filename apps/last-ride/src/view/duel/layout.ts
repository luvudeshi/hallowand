// Where the two halves of the split screen go. Pure.

export interface Rect {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

/** The thin line between the halves, in CSS pixels. */
export const DIVIDER_PX = 4;

function whole(value: number): number {
  return Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;
}

/**
 * The left and right halves for a window of `width` by `height` CSS pixels, in whole pixels.
 * Left + divider + right is exactly the width; the right half takes the odd pixel.
 */
export function splitHalves(width: number, height: number): readonly [Rect, Rect] {
  const w = whole(width);
  const h = whole(height);
  const divider = Math.min(DIVIDER_PX, w);
  const left = Math.floor((w - divider) / 2);
  const rightX = left + divider;
  return [
    { x: 0, y: 0, w: left, h },
    { x: rightX, y: 0, w: w - rightX, h },
  ];
}
