// How big to draw a page. Pure arithmetic, so it can be tested without a canvas.

export interface FitResult {
  /** Fitted size in CSS pixels. */
  readonly cssWidth: number;
  readonly cssHeight: number;
  /** Canvas backing size in device pixels, whole numbers of at least 1. */
  readonly pixelWidth: number;
  readonly pixelHeight: number;
  /** The pdf.js viewport scale that fills the backing width exactly: pixelWidth / pageWidth. */
  readonly scale: number;
}

const MIN_SIZE = 1e-3;
const MAX_SIZE = 1e6;

/** A usable size: not finite or not positive becomes 1, and extremes are held to a range that cannot overflow. */
function positive(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 1;
  return Math.min(Math.max(value, MIN_SIZE), MAX_SIZE);
}

/**
 * Fit a page inside a box, keeping its aspect ratio, and size the canvas for the screen's pixel ratio.
 * Sizes that are not positive finite numbers are treated as 1, and all inputs are held to 0.001..1 000 000,
 * so the result is always usable.
 */
export function fitBox(
  pageWidth: number,
  pageHeight: number,
  boxWidth: number,
  boxHeight: number,
  pixelRatio = 1,
): FitResult {
  const pw = positive(pageWidth);
  const ph = positive(pageHeight);
  const ratio = positive(pixelRatio);
  const bw = positive(boxWidth);
  const bh = positive(boxHeight);

  // The limiting side is set to the box size exactly (multiplying by a ratio can overshoot by one ulp).
  const widthLimited = bw / pw <= bh / ph;
  const cssWidth = widthLimited ? bw : Math.min((pw * bh) / ph, bw);
  const cssHeight = widthLimited ? Math.min((ph * bw) / pw, bh) : bh;
  const pixelWidth = Math.max(1, Math.round(cssWidth * ratio));
  const pixelHeight = Math.max(1, Math.round(cssHeight * ratio));
  return { cssWidth, cssHeight, pixelWidth, pixelHeight, scale: pixelWidth / pw };
}
