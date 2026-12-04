// The shape of an ink stroke: thin at both ends, full in the middle, like a brush. Pure.

/** How many points it takes to reach full width from an end. */
export const INK_TAPER_POINTS = 7;
/** The thinnest a stroke gets, as a share of its full width. */
export const INK_MIN_WIDTH = 0.42;
/** Widths are rounded to this, so the long middle of a stroke is one run. */
const STEP = 0.05;

export interface InkRun {
  /** Index of the first point of the run. */
  readonly from: number;
  /** Index of the last point of the run. A run always has at least two points. */
  readonly to: number;
  /** INK_MIN_WIDTH..1 of the full width. */
  readonly width: number;
}

/** The width at point `index` of a stroke with `count` points, as a share of the full width. */
export function inkWidth(index: number, count: number): number {
  if (!Number.isFinite(index) || !Number.isFinite(count) || count < 3) return 1;
  const last = count - 1;
  const fromEnd = Math.max(0, Math.min(index, last - index));
  const reach = Math.min(INK_TAPER_POINTS, last / 2);
  const t = Math.min(1, fromEnd / reach);
  const eased = 1 - (1 - t) * (1 - t);
  return INK_MIN_WIDTH + (1 - INK_MIN_WIDTH) * eased;
}

/** The width of the segment that ends at point `index`, rounded so neighbours can share a path. */
function segmentWidth(index: number, count: number): number {
  const mean = (inkWidth(index - 1, count) + inkWidth(index, count)) / 2;
  return Math.min(1, Math.max(INK_MIN_WIDTH, Math.round(mean / STEP) * STEP));
}

/**
 * A stroke as runs of points that share one width, in order. Each run starts on the point
 * the one before ended on, so the runs join with no gap. A stroke of one point has no runs.
 */
export function inkRuns(count: number): InkRun[] {
  if (!Number.isFinite(count) || count < 2) return [];
  const total = Math.floor(count);
  const runs: InkRun[] = [];
  let from = 0;
  let width = segmentWidth(1, total);
  for (let i = 2; i < total; i++) {
    const next = segmentWidth(i, total);
    if (next === width) continue;
    runs.push({ from, to: i - 1, width });
    from = i - 1;
    width = next;
  }
  runs.push({ from, to: total - 1, width });
  return runs;
}
