import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { applyPatch, meterFraction, safeImageSrc } from '../../kit/src/pad/display';
import type { Insets, Rect, Rotation, Side, Size } from '../../kit/src/pad/geometry';
import { SIDE_THRESHOLD, contains, nextSide, rotateInsets, rotationFor, stageSize, toStage, toViewport } from '../../kit/src/pad/geometry';
import { zoneKit as kit, type ZoneTouch } from '../../kit/src/pad/kit-adapter';
import { MIN_ZONE, cleanInsets, cleanSize, hitTest, planLayout } from '../../kit/src/pad/plan';
import { readQuery } from '../../kit/src/pad/query';
import { CLICKER_LAYOUT, LAST_RIDE_LAYOUT } from '../../kit/src/pad/sample-layouts';
import { isRoomCode } from '../../kit/src/room';
import type { DisplaySpec, PadEvents, PadLayout, ZoneSpec } from '../../kit/src/types';

const RUNS = { numRuns: 300 };

// ---------------------------------------------------------------------------
// Generators
// ---------------------------------------------------------------------------

const idArb = fc.oneof(fc.constantFrom('a', 'b', 'c', 'gas', 'brake', '__proto__', ''), fc.string({ maxLength: 6 }));

const zoneSpecArb: fc.Arbitrary<ZoneSpec> = fc.record({
  id: idArb,
  label: fc.string({ maxLength: 12 }),
  area: fc.constantFrom('left', 'right', 'top', 'bottom', 'center', 'full'),
  mode: fc.constantFrom('tap', 'hold'),
});

const displaySpecArb: fc.Arbitrary<DisplaySpec> = fc.record(
  { id: idArb, kind: fc.constantFrom('text', 'number', 'meter', 'image', 'notes'), label: fc.string({ maxLength: 12 }) },
  { requiredKeys: ['id', 'kind'] },
);

const layoutArb: fc.Arbitrary<PadLayout> = fc.record(
  {
    orientation: fc.constantFrom('portrait', 'landscape'),
    gestures: fc.subarray(['tilt', 'point', 'shake'] as const).map((g) => [...g]),
    title: fc.string({ maxLength: 12 }),
    theme: fc.constantFrom('ember', 'spectral'),
    zones: fc.array(zoneSpecArb, { maxLength: 9 }),
    display: fc.array(displaySpecArb, { maxLength: 5 }),
  },
  { requiredKeys: ['orientation', 'gestures', 'zones'] },
);

// Real phones and silly sizes alike, whole and fractional.
const sizeArb: fc.Arbitrary<Size> = fc.record({
  w: fc.oneof(fc.integer({ min: 0, max: 1400 }), fc.double({ min: 0, max: 1400, noNaN: true })),
  h: fc.oneof(fc.integer({ min: 0, max: 1400 }), fc.double({ min: 0, max: 1400, noNaN: true })),
});

const insetArb = fc.oneof(fc.constant(0), fc.integer({ min: 0, max: 80 }), fc.double({ min: 0, max: 900, noNaN: true }));
const insetsArb: fc.Arbitrary<Insets> = fc.record({ top: insetArb, right: insetArb, bottom: insetArb, left: insetArb });
const sideArb: fc.Arbitrary<Side> = fc.constantFrom(1, -1);
const rotationArb: fc.Arbitrary<Rotation> = fc.constantFrom(0, 90, -90);
const unit = fc.double({ min: 0, max: 1, noNaN: true });

const overlap = (a: Rect, b: Rect): boolean =>
  a.w > 0 && a.h > 0 && b.w > 0 && b.h > 0 && a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

// A point somewhere on or just outside the stage, biased to land on cut lines.
const stagePoint = (stage: Size, u: number, v: number, snap: boolean) => {
  const x = -5 + u * (stage.w + 10);
  const y = -5 + v * (stage.h + 10);
  return snap ? { x: Math.round(x), y: Math.round(y) } : { x, y };
};

describe('pad layout properties', () => {
  // Property 15 (kit-pad 2.5): the notice row covers nothing.
  it('Property 15: a notice row never overlaps the strip, a read-out panel or a zone, and zones still never overlap', () => {
    fc.assert(
      fc.property(layoutArb, sizeArb, insetsArb, sideArb, (layout, viewport, insets, side) => {
        expect(planLayout(layout, viewport, insets, side).notice).toBeNull();
        const plan = planLayout(layout, viewport, insets, side, true);
        const notice = plan.notice;
        if (notice === null) throw new Error('asked for a notice row and got none');
        expect(notice.x).toBe(plan.safe.x);
        expect(notice.w).toBe(plan.safe.w);
        expect(notice.y).toBe(plan.strip.y + plan.strip.h);
        expect(notice.h).toBeGreaterThanOrEqual(0);
        expect(notice.y + notice.h).toBeLessThanOrEqual(plan.safe.y + plan.safe.h);
        expect(overlap(notice, plan.strip)).toBe(false);
        if (plan.panel !== null) expect(overlap(notice, plan.panel)).toBe(false);
        plan.zones.forEach((zone, i) => {
          expect(overlap(notice, zone.rect)).toBe(false);
          for (const other of plan.zones.slice(i + 1)) expect(overlap(zone.rect, other.rect)).toBe(false);
        });
      }),
      RUNS,
    );
  });

  // Property 1 (kit-pad 4.1, 4.5): at most one zone.
  it('Property 1: zones never overlap, stay on the stage, and a point hits at most one', () => {
    fc.assert(
      fc.property(layoutArb, sizeArb, insetsArb, sideArb, unit, unit, fc.boolean(), (layout, viewport, insets, side, u, v, snap) => {
        const plan = planLayout(layout, viewport, insets, side);
        expect(plan.zones).toHaveLength(layout.zones.length);
        plan.zones.forEach((zone, i) => {
          expect(zone.index).toBe(i);
          expect(zone.rect.w).toBeGreaterThanOrEqual(0);
          expect(zone.rect.h).toBeGreaterThanOrEqual(0);
          expect(zone.rect.x).toBeGreaterThanOrEqual(0);
          expect(zone.rect.y).toBeGreaterThanOrEqual(0);
          expect(zone.rect.x + zone.rect.w).toBeLessThanOrEqual(plan.stage.w);
          expect(zone.rect.y + zone.rect.h).toBeLessThanOrEqual(plan.stage.h);
          for (const other of plan.zones.slice(i + 1)) expect(overlap(zone.rect, other.rect)).toBe(false);
        });
        const p = stagePoint(plan.stage, u, v, snap);
        const hits = plan.zones.filter((zone) => contains(zone.rect, p));
        expect(hits.length).toBeLessThanOrEqual(1);
        expect(hitTest(plan, p)).toBe(hits[0] ?? null);
      }),
      RUNS,
    );
  });

  // Property 2 (kit-pad 4.3, 4.6): no dead gaps.
  it('Property 2: with at least one zone, every safe point outside strip and panel hits exactly one', () => {
    const withZone = layoutArb.filter((layout) => layout.zones.length > 0);
    fc.assert(
      fc.property(withZone, sizeArb, insetsArb, sideArb, unit, unit, fc.boolean(), (layout, viewport, insets, side, u, v, snap) => {
        const plan = planLayout(layout, viewport, insets, side);
        // Pick the point inside the zone region by construction: under the strip, and
        // under the panel (tall stage) or beside it (wide stage).
        const right = plan.safe.x + plan.safe.w;
        const bottom = plan.safe.y + plan.safe.h;
        let top = plan.strip.y + plan.strip.h;
        let spans: Array<[number, number]> = [[plan.safe.x, right]];
        if (plan.panel !== null && plan.shape === 'tall') top = plan.panel.y + plan.panel.h;
        if (plan.panel !== null && plan.shape === 'wide') {
          spans = [
            [plan.safe.x, plan.panel.x],
            [plan.panel.x + plan.panel.w, right],
          ];
        }
        const width = spans.reduce((sum, [from, to]) => sum + (to - from), 0);
        if (width <= 0 || bottom <= top) return; // no room for zones on this stage
        let along = u * width;
        let x = right;
        for (const [from, to] of spans) {
          if (along < to - from) {
            x = from + along;
            break;
          }
          along -= to - from;
        }
        const raw = { x, y: top + v * (bottom - top) };
        const p = snap ? { x: Math.floor(raw.x), y: Math.floor(raw.y) } : raw;
        if (p.x >= right || p.y >= bottom) return; // u or v was exactly 1
        expect(plan.zones.filter((zone) => contains(zone.rect, p))).toHaveLength(1);
      }),
      RUNS,
    );
  });

  // Property 3 (kit-pad 4.2, 4.4): order is kept.
  it('Property 3: left is left, right is right, and the middle stacks top, center or full, bottom', () => {
    const rank = { top: 0, center: 1, full: 1, bottom: 2 } as const;
    fc.assert(
      fc.property(layoutArb, sizeArb, insetsArb, sideArb, (layout, viewport, insets, side) => {
        const plan = planLayout(layout, viewport, insets, side);
        const mid = plan.zones.filter((zone) => zone.spec.area !== 'left' && zone.spec.area !== 'right');
        for (const a of plan.zones) {
          for (const b of plan.zones) {
            if (a === b) continue;
            if (a.spec.area === 'left' && b.spec.area !== 'left') {
              expect(a.inner.x + a.inner.w).toBeLessThanOrEqual(b.inner.x);
            }
            if (a.spec.area === 'right' && b.spec.area !== 'right') {
              expect(b.inner.x + b.inner.w).toBeLessThanOrEqual(a.inner.x);
            }
            if (a.spec.area === b.spec.area && a.index < b.index) {
              expect(a.inner.y + a.inner.h).toBeLessThanOrEqual(b.inner.y);
              expect(a.inner.x).toBe(b.inner.x);
            }
          }
        }
        for (const a of mid) {
          for (const b of mid) {
            const ra = rank[a.spec.area as keyof typeof rank];
            const rb = rank[b.spec.area as keyof typeof rank];
            if (ra < rb) expect(a.inner.y + a.inner.h).toBeLessThanOrEqual(b.inner.y);
          }
        }
      }),
      RUNS,
    );
  });

  // Property 4 (kit-pad 4.8, 4.9, 4.10): reference layouts are thumb-sized.
  it('Property 4: Last Ride and Clicker zones are at least 96 px on every real phone, either way up', () => {
    fc.assert(
      fc.property(
        fc.constantFrom(LAST_RIDE_LAYOUT, CLICKER_LAYOUT),
        fc.integer({ min: 360, max: 1024 }),
        fc.integer({ min: 640, max: 1366 }),
        fc.boolean(),
        fc.integer({ min: 0, max: 59 }),
        fc.integer({ min: 0, max: 59 }),
        fc.integer({ min: 0, max: 21 }),
        sideArb,
        (layout, shortSide, longSide, upright, endA, endB, homeBar, side) => {
          fc.pre(longSide > shortSide);
          // Upright: notch on top (up to 59 px), home bar below (up to 34 px).
          // Turned by the browser: cut-outs left and right (up to 59 px), home bar below (up to 21 px).
          const viewport = upright ? { w: shortSide, h: longSide } : { w: longSide, h: shortSide };
          const insets = upright
            ? { top: endA, bottom: Math.min(endB, 34), left: 0, right: 0 }
            : { left: endA, right: endB, top: 0, bottom: homeBar };
          const plan = planLayout(layout, viewport, insets, side);
          for (const zone of plan.zones) {
            expect(zone.inner.w).toBeGreaterThanOrEqual(MIN_ZONE);
            expect(zone.inner.h).toBeGreaterThanOrEqual(MIN_ZONE);
          }
          expect(plan.panel).not.toBeNull();
          expect((plan.panel?.w ?? 0) * (plan.panel?.h ?? 0)).toBeGreaterThan(0);
          // Read-outs are never under a thumb on the left or right edge of a wide stage.
          if (plan.shape === 'wide' && plan.panel !== null) {
            expect(plan.panel.x).toBeGreaterThanOrEqual(plan.safe.x + MIN_ZONE);
          }
        },
      ),
      RUNS,
    );
  });

  // Property 4 (kit-pad 4.10): the panel gives way before the zones do.
  it('Property 4: on a tall stage with read-outs, zone rows keep 96 px whenever the stage has room for them', () => {
    const withBoth = layoutArb.filter((layout) => layout.zones.length > 0 && (layout.display?.length ?? 0) > 0);
    fc.assert(
      fc.property(withBoth, fc.integer({ min: 100, max: 500 }), fc.integer({ min: 0, max: 700 }), (layout, w, spare) => {
        const count = (...areas: ZoneSpec['area'][]) => layout.zones.filter((zone) => areas.includes(zone.area)).length;
        const rows = Math.max(count('left'), count('right'), count('top', 'center', 'full', 'bottom'));
        // Just enough height for the strip and the rows, plus some spare for the panel to take.
        const h = Math.max(w, 44 + rows * MIN_ZONE + spare);
        const plan = planLayout({ ...layout, orientation: 'portrait' }, { w, h }, { top: 0, right: 0, bottom: 0, left: 0 }, 1);
        expect(plan.shape).toBe('tall');
        for (const zone of plan.zones) expect(zone.inner.h).toBeGreaterThanOrEqual(MIN_ZONE);
        // And the panel takes its share once there is room to spare.
        if (h - 44 - rows * MIN_ZONE >= 120) expect(plan.panel?.h ?? 0).toBeGreaterThanOrEqual(120);
      }),
      RUNS,
    );
  });
});

describe('pad geometry properties', () => {
  // Property 5 (kit-pad 7.1, 7.2, 7.3): rotation choice.
  it('Property 5: the stage turns only for landscape layouts on tall viewports, by the side', () => {
    fc.assert(
      fc.property(fc.constantFrom('portrait', 'landscape'), sizeArb, sideArb, (orientation, viewport, side) => {
        const rotation = rotationFor(orientation, viewport, side);
        if (orientation === 'portrait' || viewport.w >= viewport.h) expect(rotation).toBe(0);
        else expect(rotation).toBe(side === 1 ? 90 : -90);
      }),
      RUNS,
    );
  });

  it('Property 5: the side changes only on a clear reading of up[0]', () => {
    const up0 = fc.oneof(fc.double({ min: -1, max: 1, noNaN: true }), fc.double(), fc.constantFrom(Number.NaN, Infinity, -Infinity));
    fc.assert(
      fc.property(sideArb, fc.array(up0, { maxLength: 30 }), (start, readings) => {
        let side = start;
        for (const value of readings) {
          const next = nextSide(side, value);
          if (!Number.isFinite(value) || Math.abs(value) < SIDE_THRESHOLD) expect(next).toBe(side);
          else expect(next).toBe(value > 0 ? 1 : -1);
          side = next;
        }
      }),
      RUNS,
    );
  });

  // Property 6 (kit-pad 7.4, 7.5): coordinates turn exactly.
  it('Property 6: toStage reverses exactly, keeps points on the stage, and safe points stay safe', () => {
    fc.assert(
      fc.property(
        fc.record({ w: fc.integer({ min: 1, max: 1400 }), h: fc.integer({ min: 1, max: 1400 }) }),
        rotationArb,
        fc.record({ top: fc.nat(60), right: fc.nat(60), bottom: fc.nat(60), left: fc.nat(60) }),
        fc.integer({ min: 0, max: 1400 }),
        fc.integer({ min: 0, max: 1400 }),
        (viewport, rotation, insets, px, py) => {
          const p = { x: px % (viewport.w + 1), y: py % (viewport.h + 1) };
          const s = toStage(p, viewport, rotation);
          expect(toViewport(s, viewport, rotation)).toEqual(p);
          const stage = stageSize(viewport, rotation);
          expect(s.x).toBeGreaterThanOrEqual(0);
          expect(s.y).toBeGreaterThanOrEqual(0);
          expect(s.x).toBeLessThanOrEqual(stage.w);
          expect(s.y).toBeLessThanOrEqual(stage.h);

          const safeInViewport =
            p.x >= insets.left && p.x <= viewport.w - insets.right && p.y >= insets.top && p.y <= viewport.h - insets.bottom;
          const turned = rotateInsets(insets, rotation);
          const safeOnStage =
            s.x >= turned.left && s.x <= stage.w - turned.right && s.y >= turned.top && s.y <= stage.h - turned.bottom;
          expect(safeOnStage).toBe(safeInViewport);
        },
      ),
      RUNS,
    );
  });

  it('Property 6: sizes and insets are cleaned to whole, non-negative pixels', () => {
    const wild = fc.oneof(fc.double(), fc.constantFrom(Number.NaN, Infinity, -Infinity, -1));
    fc.assert(
      fc.property(wild, wild, wild, wild, (a, b, c, d) => {
        const size = cleanSize({ w: a, h: b });
        const insets = cleanInsets({ top: a, right: b, bottom: c, left: d });
        for (const n of [size.w, size.h, insets.top, insets.right, insets.bottom, insets.left]) {
          expect(Number.isInteger(n)).toBe(true);
          expect(n).toBeGreaterThanOrEqual(0);
        }
      }),
      RUNS,
    );
  });
});

describe('pad read-out properties', () => {
  // Property 11 (kit-pad 6.2, 6.3, 6.4): read-outs stay in bounds.
  it('Property 11: a patch only fills declared read-outs; meters stay in 0..1; pictures are data URLs', () => {
    const valueArb = fc.oneof(fc.string({ maxLength: 20 }), fc.double(), fc.constant('data:image/png;base64,AA'));
    const patchArb = fc.array(fc.tuple(idArb, valueArb), { maxLength: 8 }).map((entries) => Object.fromEntries(entries));
    fc.assert(
      fc.property(fc.array(displaySpecArb, { maxLength: 6 }), fc.array(patchArb, { maxLength: 4 }), valueArb, (specs, patches, value) => {
        let values = {};
        for (const patch of patches) values = applyPatch(values, specs, patch);
        const ids = specs.map((spec) => spec.id);
        for (const [key, held] of Object.entries(values)) {
          expect(ids).toContain(key);
          expect(typeof held === 'string' || Number.isFinite(held)).toBe(true);
        }
        const fraction = meterFraction(value);
        expect(fraction).toBeGreaterThanOrEqual(0);
        expect(fraction).toBeLessThanOrEqual(1);
        const src = safeImageSrc(value);
        expect(src === null || src.startsWith('data:image/')).toBe(true);
      }),
      RUNS,
    );
  });
});

describe('pad URL properties', () => {
  // Property 13 (kit-pad 1.6): the URL reader is total.
  it('Property 13: readQuery never throws and only ever returns a real room code', () => {
    const search = fc.oneof(
      fc.string({ maxLength: 40 }),
      fc.string({ unit: 'binary', maxLength: 40 }),
      fc.string({ maxLength: 8 }).map((r) => `?r=${r}`),
      fc.stringMatching(/^[A-Za-z0-9]{5}$/).map((r) => `?r=${r}&dev=tabs`),
    );
    fc.assert(
      fc.property(search, (text) => {
        const query = readQuery(text);
        expect(query.room === null || isRoomCode(query.room)).toBe(true);
        expect([null, 'tabs']).toContain(query.dev);
        expect([null, 'last-ride', 'clicker']).toContain(query.demo);
      }),
      RUNS,
    );
  });
});

describe('zone helper properties', () => {
  const zones: ZoneSpec[] = [
    { id: 'gas', label: 'Gas', area: 'right', mode: 'hold' },
    { id: 'brake', label: 'Brake', area: 'left', mode: 'hold' },
    { id: 'next', label: 'Next', area: 'top', mode: 'tap' },
    { id: 'prev', label: 'Prev', area: 'bottom', mode: 'tap' },
  ];
  const pointer = fc.integer({ min: 0, max: 3 });
  const touchArb: fc.Arbitrary<Omit<ZoneTouch, 't'> & { dt: number }> = fc.oneof(
    fc.record({ phase: fc.constant('down' as const), pointer, zone: fc.constantFrom('gas', 'brake', 'next', 'prev', 'nowhere'), dt: fc.nat(300) }),
    fc.record({ phase: fc.constant('move' as const), pointer, inside: fc.boolean(), dt: fc.nat(300) }),
    fc.record({ phase: fc.constantFrom('up' as const, 'cancel' as const), pointer, dt: fc.nat(300) }),
  );

  // Property 14 (kit-pad 5.2): the zone helper keeps the promises the pad relies on.
  it('Property 14: taps and holds never mix, and holds balance after a cancel for every pointer', () => {
    fc.assert(
      fc.property(fc.array(touchArb, { maxLength: 40 }), (steps) => {
        let state = kit.emptyZoneState();
        let t = 0;
        const events: PadEvents['zone'][] = [];
        for (const step of steps) {
          t += step.dt;
          const { dt: _dt, ...rest } = step;
          const [next, out] = kit.zoneStep(state, { ...rest, t } as ZoneTouch, zones);
          state = next;
          events.push(...out);
        }
        for (const id of [0, 1, 2, 3]) {
          const [next, out] = kit.zoneStep(state, { phase: 'cancel', pointer: id, t }, zones);
          state = next;
          events.push(...out);
        }
        for (const zone of zones) {
          const mine = events.filter((e) => e.id === zone.id);
          if (zone.mode === 'tap') {
            expect(mine.every((e) => e.phase === 'tap')).toBe(true);
          } else {
            expect(mine.every((e) => e.phase !== 'tap')).toBe(true);
            expect(mine.filter((e) => e.phase === 'down')).toHaveLength(mine.filter((e) => e.phase === 'up').length);
            // down and up alternate, starting with down
            mine.forEach((e, i) => expect(e.phase).toBe(i % 2 === 0 ? 'down' : 'up'));
          }
        }
      }),
      RUNS,
    );
  });
});
