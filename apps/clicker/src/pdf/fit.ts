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

function positive(value: number): number {
  return Number.isFinite(value) && value > 0 ? value : 1;
}

/**
 * Fit a page inside a box, keeping its aspect ratio, and size the canvas for the screen's pixel ratio.
 * Sizes that are not positive finite numbers are treated as 1 so the result is always usable.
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
