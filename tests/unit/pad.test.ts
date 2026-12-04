import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { COPY } from '../../kit/src/pad/copy';
import { applyPatch, displayLabel, keepValues, meterFraction, readoutText, safeImageSrc } from '../../kit/src/pad/display';
import { nextSide, rotateInsets, rotationFor, stageSize, toStage, toViewport } from '../../kit/src/pad/geometry';
import { zoneKit, type ZoneTouch } from '../../kit/src/pad/kit-adapter';
import { MIN_ZONE, STRIP_H, hitTest, noticeHeight, planLayout } from '../../kit/src/pad/plan';
import { readQuery } from '../../kit/src/pad/query';
import { CLICKER_LAYOUT, LAST_RIDE_LAYOUT } from '../../kit/src/pad/sample-layouts';
import type { DisplaySpec, PadEvents, PadLayout, ZoneSpec } from '../../kit/src/types';

const NO_INSETS = { top: 0, right: 0, bottom: 0, left: 0 };

describe('pad copy (kit-pad 11.6)', () => {
  it('uses the voice table in design.md word for word', () => {
    const voice = readFileSync(resolve(import.meta.dirname, '../../.kiro/steering/design.md'), 'utf8');
    for (const line of [COPY.tap, COPY.tapNote, COPY.connected, COPY.dropped, COPY.gaveUp, COPY.noMotion, COPY.wrongCode]) {
      expect(voice).toContain(line);
    }
  });

  it('has no exclamation marks and no blame', () => {
    for (const line of Object.values(COPY)) {
      expect(line).not.toMatch(/!/);
      expect(line).not.toMatch(/\b(you failed|your fault|invalid|error)\b/i);
    }
  });
});

describe('readQuery (kit-pad 1.1, 1.2, 1.5)', () => {
  it('reads a room code and tidies its case', () => {
    expect(readQuery('?r=ABCDE')).toEqual({ room: 'ABCDE', dev: null, demo: null });
    expect(readQuery('?r=abcde')).toEqual({ room: 'ABCDE', dev: null, demo: null });
  });

  it('gives null for a missing or impossible code', () => {
    expect(readQuery('').room).toBeNull();
    expect(readQuery('?r=').room).toBeNull();
    expect(readQuery('?r=ABCD').room).toBeNull();
    expect(readQuery('?r=ABCDO').room).toBeNull(); // O is not in the alphabet
    expect(readQuery('?r=%E0%A4%A').room).toBeNull();
  });

  it('reads dev=tabs and the two demos, and nothing else', () => {
    expect(readQuery('?r=ABCDE&dev=tabs').dev).toBe('tabs');
    expect(readQuery('?dev=other').dev).toBeNull();
    expect(readQuery('?demo=last-ride').demo).toBe('last-ride');
    expect(readQuery('?demo=clicker').demo).toBe('clicker');
    expect(readQuery('?demo=other').demo).toBeNull();
  });
});

describe('side and rotation (kit-pad 7.1 to 7.3)', () => {
  const tall = { w: 390, h: 844 };
  const wide = { w: 844, h: 390 };

  it('turns a landscape layout on a tall viewport, by the side', () => {
    expect(rotationFor('landscape', tall, 1)).toBe(90);
    expect(rotationFor('landscape', tall, -1)).toBe(-90);
  });

  it('does not turn portrait layouts or viewports that are already wide', () => {
    expect(rotationFor('portrait', tall, 1)).toBe(0);
    expect(rotationFor('portrait', wide, -1)).toBe(0);
    expect(rotationFor('landscape', wide, 1)).toBe(0);
    expect(rotationFor('landscape', wide, -1)).toBe(0);
  });

  it('changes side only on a clear reading', () => {
    expect(nextSide(1, -0.9)).toBe(-1);
    expect(nextSide(-1, 0.9)).toBe(1);
    expect(nextSide(1, -0.2)).toBe(1);
    expect(nextSide(-1, 0.2)).toBe(-1);
    expect(nextSide(-1, 0)).toBe(-1);
    expect(nextSide(1, Number.NaN)).toBe(1);
  });

  it('swaps the stage size when turned', () => {
    expect(stageSize(tall, 0)).toEqual({ w: 390, h: 844 });
    expect(stageSize(tall, 90)).toEqual({ w: 844, h: 390 });
    expect(stageSize(tall, -90)).toEqual({ w: 844, h: 390 });
  });
});

describe('coordinate maps (kit-pad 7.4, 7.5)', () => {
  const viewport = { w: 390, h: 844 };

  it('sends the viewport corners to the right stage corners', () => {
    // Turned clockwise: the stage's top-left sits at the viewport's top-right.
    expect(toStage({ x: 390, y: 0 }, viewport, 90)).toEqual({ x: 0, y: 0 });
    expect(toStage({ x: 0, y: 844 }, viewport, 90)).toEqual({ x: 844, y: 390 });
    // Turned anticlockwise: the stage's top-left sits at the viewport's bottom-left.
    expect(toStage({ x: 0, y: 844 }, viewport, -90)).toEqual({ x: 0, y: 0 });
    expect(toStage({ x: 390, y: 0 }, viewport, -90)).toEqual({ x: 844, y: 390 });
    expect(toStage({ x: 12, y: 34 }, viewport, 0)).toEqual({ x: 12, y: 34 });
  });

  it('reverses exactly', () => {
    for (const rotation of [0, 90, -90] as const) {
      expect(toViewport(toStage({ x: 100, y: 200 }, viewport, rotation), viewport, rotation)).toEqual({ x: 100, y: 200 });
    }
  });

  it('carries the notch to the stage edge it lands on', () => {
    const notch = { top: 47, right: 0, bottom: 34, left: 0 };
    expect(rotateInsets(notch, 0)).toEqual(notch);
    expect(rotateInsets(notch, 90)).toEqual({ left: 47, top: 0, right: 34, bottom: 0 });
    expect(rotateInsets(notch, -90)).toEqual({ left: 34, top: 0, right: 47, bottom: 0 });
  });
});

describe('planLayout: Last Ride (kit-pad 4.2, 4.7, 4.9)', () => {
  it('on a sideways phone with rotation lock: brake left, read-outs in the middle, gas right', () => {
    const plan = planLayout(LAST_RIDE_LAYOUT, { w: 390, h: 844 }, NO_INSETS, 1);
    expect(plan.rotation).toBe(90);
    expect(plan.stage).toEqual({ w: 844, h: 390 });
    expect(plan.shape).toBe('wide');
    expect(plan.strip).toEqual({ x: 0, y: 0, w: 844, h: STRIP_H });
    const [brake, gas] = plan.zones;
    expect(brake?.spec.id).toBe('brake');
    expect(brake?.rect).toEqual({ x: 0, y: 44, w: 248, h: 346 });
    expect(plan.panel).toEqual({ x: 248, y: 44, w: 348, h: 346 });
    expect(gas?.spec.id).toBe('gas');
    expect(gas?.rect).toEqual({ x: 596, y: 44, w: 248, h: 346 });
  });

  it('keeps labels clear of the notch but lets the zone reach the glass edge', () => {
    // Notch at the viewport top lands on the stage's left when turned clockwise.
    const plan = planLayout(LAST_RIDE_LAYOUT, { w: 390, h: 844 }, { top: 47, right: 0, bottom: 34, left: 0 }, 1);
    const brake = plan.zones[0];
    const gas = plan.zones[1];
    expect(plan.safe).toEqual({ x: 47, y: 0, w: 763, h: 390 });
    expect(brake?.rect.x).toBe(0);
    expect(brake?.inner.x).toBe(47);
    expect((gas?.rect.x ?? 0) + (gas?.rect.w ?? 0)).toBe(844);
    expect((gas?.inner.x ?? 0) + (gas?.inner.w ?? 0)).toBe(810);
  });

  it('hits brake on the left edge and gas on the right edge, and nothing on the read-outs', () => {
    const plan = planLayout(LAST_RIDE_LAYOUT, { w: 844, h: 390 }, NO_INSETS, 1);
    expect(plan.rotation).toBe(0);
    expect(hitTest(plan, { x: 2, y: 380 })?.spec.id).toBe('brake');
    expect(hitTest(plan, { x: 842, y: 100 })?.spec.id).toBe('gas');
    expect(hitTest(plan, { x: 422, y: 200 })).toBeNull();
    expect(hitTest(plan, { x: 422, y: 10 })).toBeNull();
  });
});

describe('planLayout: Clicker (kit-pad 4.2, 4.9, 4.10)', () => {
  const plan = planLayout(CLICKER_LAYOUT, { w: 390, h: 844 }, NO_INSETS, 1);
  const zone = (id: string) => plan.zones.find((z) => z.spec.id === id);

  it('puts the read-outs on top and the zones below', () => {
    expect(plan.rotation).toBe(0);
    expect(plan.shape).toBe('tall');
    expect(plan.panel).toEqual({ x: 0, y: 44, w: 390, h: 336 });
  });

  it('runs prev down the left edge and next down the right edge', () => {
    expect(zone('prev')?.rect).toEqual({ x: 0, y: 380, w: 122, h: 464 });
    expect(zone('next')?.rect).toEqual({ x: 268, y: 380, w: 122, h: 464 });
  });

  it('stacks ink, recenter, spotlight between them, top to bottom', () => {
    expect(zone('ink')?.rect).toEqual({ x: 122, y: 380, w: 146, h: 155 });
    expect(zone('recenter')?.rect).toEqual({ x: 122, y: 535, w: 146, h: 154 });
    expect(zone('spotlight')?.rect).toEqual({ x: 122, y: 689, w: 146, h: 155 });
  });

  it('keeps every zone at least 96 px on a small phone, and shrinks the panel to do it', () => {
    const small = planLayout(CLICKER_LAYOUT, { w: 360, h: 640 }, { top: 59, right: 0, bottom: 34, left: 0 }, 1);
    for (const z of small.zones) {
      expect(z.inner.w).toBeGreaterThanOrEqual(MIN_ZONE);
      expect(z.inner.h).toBeGreaterThanOrEqual(MIN_ZONE);
    }
    expect(small.panel?.h).toBeGreaterThan(0);
  });
});

describe('planLayout: other shapes (kit-pad 4.3, 4.4)', () => {
  const base: PadLayout = { orientation: 'portrait', gestures: [], zones: [] };
  const z = (id: string, area: ZoneSpec['area']): ZoneSpec => ({ id, label: id, area, mode: 'tap' });

  it('lets a lone zone of any area fill everything under the strip', () => {
    for (const area of ['left', 'right', 'top', 'bottom', 'center', 'full'] as const) {
      const plan = planLayout({ ...base, zones: [z('only', area)] }, { w: 400, h: 800 }, NO_INSETS, 1);
      expect(plan.zones[0]?.rect).toEqual({ x: 0, y: STRIP_H, w: 400, h: 800 - STRIP_H });
      expect(plan.panel).toBeNull();
    }
  });

  it('splits a shared column evenly, in layout order', () => {
    const plan = planLayout({ ...base, zones: [z('a', 'left'), z('b', 'left'), z('c', 'right')] }, { w: 400, h: 844 }, NO_INSETS, 1);
    expect(plan.zones.map((p) => p.rect)).toEqual([
      { x: 0, y: 44, w: 200, h: 400 },
      { x: 0, y: 444, w: 200, h: 400 },
      { x: 200, y: 44, w: 200, h: 800 },
    ]);
  });

  it('gives the whole content to the panel when there are read-outs and no zones', () => {
    const plan = planLayout({ ...base, display: [{ id: 'n', kind: 'notes' }] }, { w: 400, h: 800 }, NO_INSETS, 1);
    expect(plan.zones).toEqual([]);
    expect(plan.panel).toEqual({ x: 0, y: STRIP_H, w: 400, h: 800 - STRIP_H });
  });

  it('gives a notice its own row under the strip, and moves everything else down (kit-pad 2.5)', () => {
    expect(planLayout(CLICKER_LAYOUT, { w: 390, h: 844 }, NO_INSETS, 1).notice).toBeNull();
    const tall = planLayout(CLICKER_LAYOUT, { w: 390, h: 844 }, NO_INSETS, 1, true);
    expect(tall.notice).toEqual({ x: 0, y: STRIP_H, w: 390, h: 88 });
    expect(tall.panel?.y).toBe(STRIP_H + 88);
    for (const zone of tall.zones) {
      expect(zone.rect.y).toBeGreaterThanOrEqual((tall.panel?.y ?? 0) + (tall.panel?.h ?? 0));
      expect(zone.inner.h).toBeGreaterThanOrEqual(MIN_ZONE);
    }
    const wide = planLayout(LAST_RIDE_LAYOUT, { w: 844, h: 390 }, NO_INSETS, 1, true);
    expect(wide.notice).toEqual({ x: 0, y: STRIP_H, w: 844, h: 40 });
    expect(wide.panel).toEqual({ x: 248, y: 84, w: 348, h: 306 });
    expect(wide.zones.map((z) => z.rect.y)).toEqual([84, 84]);
    expect([noticeHeight(419), noticeHeight(420), noticeHeight(799), noticeHeight(800)]).toEqual([88, 64, 64, 40]);
    // A notch on the turned stage narrows the safe width, so the line may need two rows.
    expect(planLayout(LAST_RIDE_LAYOUT, { w: 390, h: 844 }, { top: 47, right: 0, bottom: 34, left: 0 }, 1, true).notice).toEqual({ x: 47, y: 44, w: 763, h: 64 });
    // With no room at all the row is simply empty.
    expect(planLayout(CLICKER_LAYOUT, { w: 390, h: 60 }, NO_INSETS, 1, true).notice).toEqual({ x: 0, y: 44, w: 390, h: 16 });
  });

  it('survives a stage of no size', () => {
    const plan = planLayout(CLICKER_LAYOUT, { w: 0, h: 0 }, NO_INSETS, 1);
    expect(plan.zones).toHaveLength(5);
    expect(hitTest(plan, { x: 0, y: 0 })).toBeNull();
  });
});

describe('read-outs (kit-pad 6.2 to 6.4, 6.6)', () => {
  const specs: DisplaySpec[] = [
    { id: 'speed', kind: 'number', label: 'Speed' },
    { id: 'fuel', kind: 'meter' },
    { id: 'pic', kind: 'image' },
  ];

  it('takes values only for read-outs of the layout', () => {
    const values = applyPatch({}, specs, { speed: 88, ghost: 'boo', fuel: 0.5 });
    expect(values).toEqual({ speed: 88, fuel: 0.5 });
  });

  it('returns the same object when nothing changed', () => {
    const values = applyPatch({}, specs, { speed: 88 });
    expect(applyPatch(values, specs, { speed: 88 })).toBe(values);
    expect(applyPatch(values, specs, { other: 1 })).toBe(values);
  });

  it('treats a key named __proto__ as plain data', () => {
    const patch = JSON.parse('{"__proto__": 5}') as Record<string, number>;
    const values = applyPatch({}, [{ id: '__proto__', kind: 'number' }], patch);
    expect(Object.keys(values)).toEqual(['__proto__']);
    expect(Object.getPrototypeOf(values)).toBe(Object.prototype);
  });

  it('keeps values across a new layout only for the same id and kind', () => {
    const values = { speed: 88, fuel: 0.5, pic: 'data:image/png;base64,AA' };
    const after: DisplaySpec[] = [
      { id: 'speed', kind: 'number' },
      { id: 'fuel', kind: 'text' },
    ];
    expect(keepValues(values, specs, after)).toEqual({ speed: 88 });
  });

  it('clamps meters and reads rubbish as empty', () => {
    expect(meterFraction(0.25)).toBe(0.25);
    expect(meterFraction(7)).toBe(1);
    expect(meterFraction(-1)).toBe(0);
    expect(meterFraction('0.5')).toBe(0.5);
    expect(meterFraction('full')).toBe(0);
    expect(meterFraction(undefined)).toBe(0);
  });

  it('shows only data URL pictures', () => {
    expect(safeImageSrc('data:image/png;base64,AAAA')).toBe('data:image/png;base64,AAAA');
    expect(safeImageSrc('https://example.com/a.png')).toBeNull();
    expect(safeImageSrc('data:text/html,<script>')).toBeNull();
    expect(safeImageSrc(3)).toBeNull();
    expect(safeImageSrc(undefined)).toBeNull();
  });

  it('labels a read-out with its label, or its id', () => {
    expect(displayLabel({ id: 'speed', kind: 'number', label: 'Speed' })).toBe('Speed');
    expect(displayLabel({ id: 'speed', kind: 'number' })).toBe('speed');
    expect(readoutText(88)).toBe('88');
    expect(readoutText(undefined)).toBe('');
  });
});

// What the pad relies on from kit/src/gestures/zones.ts, checked through the adapter.
describe('zone helper as the pad uses it (kit-pad 5.2)', () => {
  const zones: ZoneSpec[] = [
    { id: 'gas', label: 'Gas', area: 'right', mode: 'hold' },
    { id: 'next', label: 'Next', area: 'left', mode: 'tap' },
  ];
  const run = (touches: ZoneTouch[]): PadEvents['zone'][] => {
    let state = zoneKit.emptyZoneState();
    const out: PadEvents['zone'][] = [];
    for (const touch of touches) {
      const [next, events] = zoneKit.zoneStep(state, touch, zones);
      state = next;
      out.push(...events);
    }
    return out;
  };

  it('taps on a quick press that stays inside', () => {
    expect(
      run([
        { phase: 'down', pointer: 1, zone: 'next', t: 0 },
        { phase: 'move', pointer: 1, inside: true, t: 100 },
        { phase: 'up', pointer: 1, t: 250 },
      ]),
    ).toEqual([{ id: 'next', phase: 'tap', t: 250 }]);
  });

  it('gives nothing for a slow press, a press that left, or a cancel', () => {
    expect(run([{ phase: 'down', pointer: 1, zone: 'next', t: 0 }, { phase: 'up', pointer: 1, t: 251 }])).toEqual([]);
    expect(
      run([
        { phase: 'down', pointer: 1, zone: 'next', t: 0 },
        { phase: 'move', pointer: 1, inside: false, t: 10 },
        { phase: 'move', pointer: 1, inside: true, t: 20 },
        { phase: 'up', pointer: 1, t: 30 },
      ]),
    ).toEqual([]);
    expect(run([{ phase: 'down', pointer: 1, zone: 'next', t: 0 }, { phase: 'cancel', pointer: 1, t: 10 }])).toEqual([]);
  });

  it('holds from the first finger down to the last finger up', () => {
    expect(
      run([
        { phase: 'down', pointer: 1, zone: 'gas', t: 0 },
        { phase: 'down', pointer: 2, zone: 'gas', t: 5 },
        { phase: 'move', pointer: 1, inside: false, t: 6 },
        { phase: 'up', pointer: 1, t: 10 },
        { phase: 'cancel', pointer: 2, t: 900 },
      ]),
    ).toEqual([
      { id: 'gas', phase: 'down', t: 0 },
      { id: 'gas', phase: 'up', t: 900 },
    ]);
  });

  it('ignores unknown zones, unknown pointers and a second down', () => {
    expect(
      run([
        { phase: 'down', pointer: 1, zone: 'nowhere', t: 0 },
        { phase: 'up', pointer: 9, t: 1 },
        { phase: 'down', pointer: 2, zone: 'gas', t: 2 },
        { phase: 'down', pointer: 2, zone: 'next', t: 3 },
        { phase: 'up', pointer: 2, t: 4 },
      ]),
    ).toEqual([
      { id: 'gas', phase: 'down', t: 2 },
      { id: 'gas', phase: 'up', t: 4 },
    ]);
  });
});
