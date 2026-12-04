// Where everything goes on the phone: the strip, the read-out panel and the zones. Pure.
// The view draws these rectangles and the reducer hit-tests them, so what you see is what you hit.
// Spec: .kiro/specs/kit-pad/ (requirement 4).

import type { PadLayout, ZoneSpec } from '../types';
import type { Insets, Point, Rect, Rotation, Side, Size } from './geometry';
import { contains, px, rotateInsets, rotationFor, stageSize } from './geometry';

/** Height of the status strip. */
export const STRIP_H = 44;
/** design.md: zones are at least 96 px. */
export const MIN_ZONE = 96;
/** Share of the content height the read-outs get on a tall stage. */
export const PANEL_SHARE = 0.42;
/** The panel is not squeezed below this while zones still have their 96 px. */
const PANEL_MIN_H = 120;

/**
 * Height of the row kept for the "keeps its secrets" line (about 90 letters at 16 px):
 * one line of text where the safe width allows it, else two, else three.
 */
export function noticeHeight(safeW: number): number {
  return safeW >= 800 ? 40 : safeW >= 420 ? 64 : 88;
}

const WEIGHT = { left: 1, panel: 1.4, mid: 1.2, right: 1 } as const;

export interface PlacedZone {
  /** Position in `layout.zones`. */
  index: number;
  spec: ZoneSpec;
  /** Hit and draw rectangle, in stage pixels. May reach past the safe rect to the stage edge. */
  rect: Rect;
  /** The part of `rect` inside the safe rect: where the label goes. */
  inner: Rect;
}

export interface PadPlan {
  rotation: Rotation;
  stage: Size;
  shape: 'tall' | 'wide';
  safe: Rect;
  strip: Rect;
  /** A row of its own under the strip for a notice, so it never covers a read-out or a zone. */
  notice: Rect | null;
  panel: Rect | null;
  zones: PlacedZone[];
}

/** Whole pixels only, so every cut below is exact and neighbours share an edge. */
export function cleanSize(size: Size): Size {
  return { w: Math.floor(px(size.w)), h: Math.floor(px(size.h)) };
}

export function cleanInsets(insets: Insets): Insets {
  return {
    top: Math.round(px(insets.top)),
    right: Math.round(px(insets.right)),
    bottom: Math.round(px(insets.bottom)),
    left: Math.round(px(insets.left)),
  };
}

/** Cuts [from, to] into parts by weight. Returns the edges; the last one is exactly `to`. */
function cuts(from: number, to: number, weights: readonly number[]): number[] {
  const total = to - from;
  const sum = weights.reduce((a, b) => a + b, 0);
  const edges = [from];
  let cum = 0;
  let last = from;
  weights.forEach((w, i) => {
    cum += w;
    const raw = i === weights.length - 1 ? to : from + Math.round((total * cum) / sum);
    last = Math.min(to, Math.max(last, raw));
    edges.push(last);
  });
  return edges;
}

interface Indexed {
  index: number;
  spec: ZoneSpec;
}

interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

const toRect = (b: Box): Rect => ({ x: b.x0, y: b.y0, w: b.x1 - b.x0, h: b.y1 - b.y0 });

/**
 * Place a layout on the phone. `viewport` and `viewportInsets` are as the browser reports
 * them; the plan is in stage coordinates (the viewport turned by `rotation`).
 */
export function planLayout(
  layout: PadLayout,
  viewport: Size,
  viewportInsets: Insets,
  side: Side,
  withNotice = false,
): PadPlan {
  const view = cleanSize(viewport);
  const rotation = rotationFor(layout.orientation, view, side);
  const stage = stageSize(view, rotation);
  const raw = rotateInsets(cleanInsets(viewportInsets), rotation);

  const left = Math.min(raw.left, stage.w);
  const right = Math.min(raw.right, stage.w - left);
  const top = Math.min(raw.top, stage.h);
  const bottom = Math.min(raw.bottom, stage.h - top);
  const safeBox: Box = { x0: left, y0: top, x1: stage.w - right, y1: stage.h - bottom };
  const stripBottom = Math.min(safeBox.y1, safeBox.y0 + STRIP_H);
  const noticeBottom = withNotice ? Math.min(safeBox.y1, stripBottom + noticeHeight(safeBox.x1 - safeBox.x0)) : stripBottom;
  const content: Box = { ...safeBox, y0: noticeBottom };

  const shape: PadPlan['shape'] = stage.w > stage.h ? 'wide' : 'tall';
  const all: Indexed[] = layout.zones.map((spec, index) => ({ index, spec }));
  const byArea = (...areas: ZoneSpec['area'][]): Indexed[] => all.filter((z) => areas.includes(z.spec.area));
  const leftZones = byArea('left');
  const rightZones = byArea('right');
  const midZones = [...byArea('top'), ...byArea('center', 'full'), ...byArea('bottom')];
  const hasPanel = (layout.display?.length ?? 0) > 0;
  const hasZones = all.length > 0;

  let panel: Box | null = null;
  let pad: Box = content;

  if (hasPanel && !hasZones) {
    panel = content;
  } else if (hasPanel && shape === 'tall') {
    const contentH = content.y1 - content.y0;
    const rows = Math.max(leftZones.length, midZones.length, rightZones.length);
    const hi = Math.max(0, contentH - rows * MIN_ZONE);
    const lo = Math.min(hi, PANEL_MIN_H);
    const panelH = Math.round(Math.min(hi, Math.max(lo, contentH * PANEL_SHARE)));
    panel = { ...content, y1: content.y0 + panelH };
    pad = { ...content, y0: content.y0 + panelH };
  }

  // Columns, left to right. A column with nothing in it is left out.
  const columns: Array<{ weight: number; zones: Indexed[] | null }> = [];
  if (leftZones.length > 0) columns.push({ weight: WEIGHT.left, zones: leftZones });
  if (hasPanel && hasZones && shape === 'wide') columns.push({ weight: WEIGHT.panel, zones: null });
  if (midZones.length > 0) columns.push({ weight: WEIGHT.mid, zones: midZones });
  if (rightZones.length > 0) columns.push({ weight: WEIGHT.right, zones: rightZones });

  const zones: PlacedZone[] = [];
  if (hasZones) {
    const xs = cuts(pad.x0, pad.x1, columns.map((c) => c.weight));
    for (let c = 0; c < columns.length; c++) {
      const column = columns[c];
      if (column === undefined) continue;
      const x0 = xs[c] ?? pad.x0;
      const x1 = xs[c + 1] ?? pad.x1;
      if (column.zones === null) {
        panel = { x0, y0: pad.y0, x1, y1: pad.y1 };
        continue;
      }
      const stack = column.zones;
      const ys = cuts(pad.y0, pad.y1, stack.map(() => 1));
      for (let r = 0; r < stack.length; r++) {
        const zone = stack[r];
        if (zone === undefined) continue;
        const inner: Box = { x0, y0: ys[r] ?? pad.y0, x1, y1: ys[r + 1] ?? pad.y1 };
        // The first and last column and the last row reach past the safe rect to the
        // edge of the glass, so a thumb on the very edge still hits.
        const outer: Box = {
          x0: c === 0 ? 0 : inner.x0,
          y0: inner.y0,
          x1: c === columns.length - 1 ? stage.w : inner.x1,
          y1: r === stack.length - 1 ? stage.h : inner.y1,
        };
        zones.push({ index: zone.index, spec: zone.spec, rect: toRect(outer), inner: toRect(inner) });
      }
    }
    zones.sort((a, b) => a.index - b.index);
  }

  return {
    rotation,
    stage,
    shape,
    safe: toRect(safeBox),
    strip: toRect({ ...safeBox, y1: stripBottom }),
    notice: withNotice ? toRect({ ...safeBox, y0: stripBottom, y1: noticeBottom }) : null,
    panel: panel === null ? null : toRect(panel),
    zones,
  };
}

/** The zone under a stage point, or null. At most one zone can contain a point. */
export function hitTest(plan: PadPlan, p: Point): PlacedZone | null {
  return plan.zones.find((z) => contains(z.rect, p)) ?? null;
}
