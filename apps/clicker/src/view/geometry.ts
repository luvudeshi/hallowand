// Pure geometry for the presenter stage. No DOM.
// Stage points and slide coordinates are both 0..1 from the top-left
// (see .kiro/specs/clicker-view/design.md, "Coordinates").

export interface Size {
  readonly width: number;
  readonly height: number;
}

export interface Rect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** 0..1 from the top-left. */
export interface UnitPoint {
  readonly x: number;
  readonly y: number;
}

/** CSS pixels from the top-left of the stage. */
export interface PixelPoint {
  readonly x: number;
  readonly y: number;
}

export const DEFAULT_ASPECT = 16 / 9;

/** Clamp to 0..1. NaN becomes 0. */
export function clamp01(v: number): number {
  if (Number.isNaN(v)) return 0;
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

/** A stage side that is not a finite positive number counts as 1. */
function side(v: number): number {
  return Number.isFinite(v) && v > 0 ? v : 1;
}

/** Fit a slide of the given aspect (width / height) inside the stage, centred. */
export function fitRect(stage: Size, aspect: number): Rect {
  const stageWidth = side(stage.width);
  const stageHeight = side(stage.height);
  const ratio = Number.isFinite(aspect) && aspect > 0 ? aspect : DEFAULT_ASPECT;

  // The two `min`s keep the result inside the stage even when rounding is unkind.
  const height = Math.min(stageHeight, stageWidth / ratio);
  const width = Math.min(stageWidth, height * ratio);
  return { x: (stageWidth - width) / 2, y: (stageHeight - height) / 2, width, height };
}

/** A stage point to stage pixels. The point is clamped, so the result is always on the stage. */
export function unitToStage(p: UnitPoint, stage: Size): PixelPoint {
  return { x: clamp01(p.x) * side(stage.width), y: clamp01(p.y) * side(stage.height) };
}

/** A stage point to slide coordinates, clamped so it never leaves the slide rectangle. */
export function stageUnitToSlideUnit(p: UnitPoint, stage: Size, slide: Rect): UnitPoint {
  const px = unitToStage(p, stage);
  return {
    x: slide.width > 0 ? clamp01((px.x - slide.x) / slide.width) : 0,
    y: slide.height > 0 ? clamp01((px.y - slide.y) / slide.height) : 0,
  };
}

/** Slide coordinates to stage pixels. */
export function slideUnitToStage(p: UnitPoint, slide: Rect): PixelPoint {
  return { x: slide.x + clamp01(p.x) * slide.width, y: slide.y + clamp01(p.y) * slide.height };
}
