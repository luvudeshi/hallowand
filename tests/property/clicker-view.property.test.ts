import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import {
  fitRect,
  slideUnitToStage,
  stageUnitToSlideUnit,
  unitToStage,
  type Size,
} from '../../apps/clicker/src/view/geometry';
import {
  LASER_FADE_MS,
  LASER_IDLE_MS,
  LASER_MAX_RADIUS,
  LASER_MIN_RADIUS,
  TRAIL_MAX_POINTS,
  TRAIL_MS,
  laserOpacity,
  laserRadius,
  pushTrail,
  trailAlpha,
  trailSegments,
  type Trail,
} from '../../apps/clicker/src/view/trail';
import {
  SPOTLIGHT_MIN_PX,
  SPOTLIGHT_SCALE_MAX,
  SPOTLIGHT_SCALE_MIN,
  spotlightRadius,
  stepSpotlightScale,
} from '../../apps/clicker/src/view/spotlight';
import { keyAction, zoneAction } from '../../apps/clicker/src/view/actions';
import { LOAD_MARKS, litMarks, loadPercent, loadProgress } from '../../apps/clicker/src/view/loader';
import { LESSONS, cardToShow, hintWanted, markTaught, nextLesson, putAwayFrom, readTaught, writeTaught, type LessonId } from '../../apps/clicker/src/view/coach';
import { SPOTLIGHT_EASE_MS, spotlightAmount } from '../../apps/clicker/src/view/spotlight';
import { INK_MIN_WIDTH, inkRuns, inkWidth } from '../../apps/clicker/src/view/ink-shape';
import { NO_HOLDS, applyHold, isInking, isSpotlight, pointAllowed, type HoldEvent, type Holds } from '../../apps/clicker/src/view/holds';
import { slideLabel } from '../../apps/clicker/src/view/pad-layout';
import { CHROME_AWAKE_MS, CHROME_EDGE, chromeVisible } from '../../apps/clicker/src/view/presence';
import { HINT_KEY, markHintDone, shouldShowHint, type HintStorage } from '../../apps/clicker/src/view/hint';
import { parseHex, toRgba } from '../../apps/clicker/src/view/color';
import { forgetNotes, type KeyedStorage } from '../../apps/clicker/src/view/forget';

const RUNS = { numRuns: 200 };
const EPS = 1e-6;

const anyDouble = fc.double();
const stageSide = fc.double({ min: 1, max: 8000, noNaN: true });
const stageArb: fc.Arbitrary<Size> = fc.record({ width: stageSide, height: stageSide });
const aspectArb = fc.double({ min: 0.2, max: 5, noNaN: true });
const unit = fc.double({ min: 0, max: 1, noNaN: true });

describe('clicker-view geometry', () => {
  // Property 1 (clicker-view 2.1, 2.7): the slide rectangle is inside the stage.
  it('Property 1: fitRect stays inside the stage, keeps the aspect, touches two edges and is centred', () => {
    fc.assert(
      fc.property(stageArb, aspectArb, (stage, aspect) => {
        const r = fitRect(stage, aspect);
        expect(r.x).toBeGreaterThanOrEqual(0);
        expect(r.y).toBeGreaterThanOrEqual(0);
        expect(r.x + r.width).toBeLessThanOrEqual(stage.width + EPS);
        expect(r.y + r.height).toBeLessThanOrEqual(stage.height + EPS);
        expect(Math.abs(r.width / r.height - aspect)).toBeLessThanOrEqual(EPS * aspect);
        const fillsWidth = Math.abs(r.width - stage.width) <= EPS;
        const fillsHeight = Math.abs(r.height - stage.height) <= EPS;
        expect(fillsWidth || fillsHeight).toBe(true);
        expect(Math.abs(r.x - (stage.width - r.width) / 2)).toBeLessThanOrEqual(EPS);
        expect(Math.abs(r.y - (stage.height - r.height) / 2)).toBeLessThanOrEqual(EPS);
      }),
      RUNS,
    );
  });

  it('Property 1: fitRect returns finite numbers for any doubles at all', () => {
    fc.assert(
      fc.property(anyDouble, anyDouble, anyDouble, (width, height, aspect) => {
        const r = fitRect({ width, height }, aspect);
        for (const v of [r.x, r.y, r.width, r.height]) expect(Number.isFinite(v)).toBe(true);
        expect(r.width).toBeGreaterThanOrEqual(0);
        expect(r.height).toBeGreaterThanOrEqual(0);
      }),
      RUNS,
    );
  });

  // Property 2 (clicker-view 5.3, 3.9): ink points never leave the slide.
  it('Property 2: any stage point maps to slide coordinates in 0..1 and back inside the slide rectangle', () => {
    fc.assert(
      fc.property(stageArb, aspectArb, anyDouble, anyDouble, (stage, aspect, x, y) => {
        const slide = fitRect(stage, aspect);
        const u = stageUnitToSlideUnit({ x, y }, stage, slide);
        expect(u.x).toBeGreaterThanOrEqual(0);
        expect(u.x).toBeLessThanOrEqual(1);
        expect(u.y).toBeGreaterThanOrEqual(0);
        expect(u.y).toBeLessThanOrEqual(1);
        const px = slideUnitToStage(u, slide);
        expect(px.x).toBeGreaterThanOrEqual(slide.x - EPS);
        expect(px.x).toBeLessThanOrEqual(slide.x + slide.width + EPS);
        expect(px.y).toBeGreaterThanOrEqual(slide.y - EPS);
        expect(px.y).toBeLessThanOrEqual(slide.y + slide.height + EPS);
      }),
      RUNS,
    );
  });

  // Property 3 (clicker-view 3.1, 3.9, 5.3): stage and slide mappings agree.
  it('Property 3: inside the slide, going through slide coordinates lands on the same pixel', () => {
    fc.assert(
      fc.property(stageArb, aspectArb, unit, unit, (stage, aspect, u, v) => {
        const slide = fitRect(stage, aspect);
        const p = { x: (slide.x + u * slide.width) / stage.width, y: (slide.y + v * slide.height) / stage.height };
        const direct = unitToStage(p, stage);
        const viaSlide = slideUnitToStage(stageUnitToSlideUnit(p, stage, slide), slide);
        expect(Math.abs(direct.x - viaSlide.x)).toBeLessThanOrEqual(EPS);
        expect(Math.abs(direct.y - viaSlide.y)).toBeLessThanOrEqual(EPS);
      }),
      RUNS,
    );
  });

  it('Property 3: unitToStage stays on the stage for any doubles', () => {
    fc.assert(
      fc.property(stageArb, anyDouble, anyDouble, (stage, x, y) => {
        const px = unitToStage({ x, y }, stage);
        expect(px.x).toBeGreaterThanOrEqual(0);
        expect(px.x).toBeLessThanOrEqual(stage.width);
        expect(px.y).toBeGreaterThanOrEqual(0);
        expect(px.y).toBeLessThanOrEqual(stage.height);
      }),
      RUNS,
    );
  });
});

const pushArb = fc.record({ x: anyDouble, y: anyDouble, dt: fc.double({ min: 0, max: 400, noNaN: true }) });

function buildTrail(pushes: ReadonlyArray<{ x: number; y: number; dt: number }>): { trail: Trail; now: number } {
  let trail: Trail = [];
  let now = 1000;
  for (const push of pushes) {
    now += push.dt;
    trail = pushTrail(trail, push, now);
  }
  return { trail, now };
}

describe('clicker-view laser trail', () => {
  // Property 4 (clicker-view 3.3, 3.4): the trail is bounded and fresh.
  it('Property 4: the trail never exceeds its size or its lifetime, and stays ordered and in 0..1', () => {
    fc.assert(
      fc.property(fc.array(pushArb, { maxLength: 150 }), (pushes) => {
        let trail: Trail = [];
        let now = 1000;
        for (const push of pushes) {
          now += push.dt;
          const before = trail;
          trail = pushTrail(trail, push, now);
          if (!Number.isFinite(push.x) || !Number.isFinite(push.y)) {
            expect(trail).toBe(before);
            continue;
          }
          expect(trail.length).toBeGreaterThanOrEqual(1);
          expect(trail.length).toBeLessThanOrEqual(TRAIL_MAX_POINTS);
          const newest = trail[trail.length - 1];
          expect(newest?.t).toBe(now);
          let previous = -Infinity;
          for (const point of trail) {
            expect(now - point.t).toBeLessThanOrEqual(TRAIL_MS);
            expect(point.t).toBeGreaterThanOrEqual(previous);
            previous = point.t;
            expect(point.x).toBeGreaterThanOrEqual(0);
            expect(point.x).toBeLessThanOrEqual(1);
            expect(point.y).toBeGreaterThanOrEqual(0);
            expect(point.y).toBeLessThanOrEqual(1);
          }
        }
      }),
      RUNS,
    );
  });

  it('Property 4: a time that is not finite leaves the trail unchanged', () => {
    fc.assert(
      fc.property(fc.array(pushArb, { maxLength: 20 }), fc.constantFrom(NaN, Infinity, -Infinity), (pushes, badTime) => {
        const { trail } = buildTrail(pushes);
        expect(pushTrail(trail, { x: 0.5, y: 0.5 }, badTime)).toBe(trail);
      }),
      RUNS,
    );
  });

  // Property 5 (clicker-view 3.3): the trail fades in order.
  it('Property 5: trailAlpha is in 0..1 and never rises with age', () => {
    fc.assert(
      fc.property(anyDouble, anyDouble, (a, b) => {
        const alphaA = trailAlpha(a);
        const alphaB = trailAlpha(b);
        expect(alphaA).toBeGreaterThanOrEqual(0);
        expect(alphaA).toBeLessThanOrEqual(1);
        if (a <= b) expect(alphaA).toBeGreaterThanOrEqual(alphaB);
        if (a >= TRAIL_MS) expect(alphaA).toBe(0);
      }),
      RUNS,
    );
    expect(trailAlpha(0)).toBe(1);
  });

  it('Property 5: segments get stronger and wider from the oldest to the newest', () => {
    fc.assert(
      fc.property(fc.array(pushArb, { maxLength: 80 }), fc.double({ min: 0, max: 400, noNaN: true }), (pushes, later) => {
        const { trail, now } = buildTrail(pushes);
        const segments = trailSegments(trail, now + later);
        expect(segments.length).toBe(Math.max(0, trail.length - 1));
        let lastAlpha = 0;
        let lastWidth = 0;
        for (const segment of segments) {
          expect(segment.alpha).toBeGreaterThanOrEqual(lastAlpha);
          expect(segment.width).toBeGreaterThanOrEqual(lastWidth);
          expect(segment.alpha).toBeLessThanOrEqual(1);
          expect(segment.width).toBeLessThanOrEqual(1);
          lastAlpha = segment.alpha;
          lastWidth = segment.width;
        }
      }),
      RUNS,
    );
  });

  // Property 6 (clicker-view 3.7, 3.8): laser size and presence stay in range.
  it('Property 6: the laser radius is between 6 and 16 px for any stage', () => {
    fc.assert(
      fc.property(anyDouble, anyDouble, (width, height) => {
        const r = laserRadius({ width, height });
        expect(r).toBeGreaterThanOrEqual(LASER_MIN_RADIUS);
        expect(r).toBeLessThanOrEqual(LASER_MAX_RADIUS);
      }),
      RUNS,
    );
  });

  it('Property 6: the laser is solid while fresh, then fades, and never comes back by waiting', () => {
    fc.assert(
      fc.property(anyDouble, anyDouble, (a, b) => {
        const opacityA = laserOpacity(a);
        const opacityB = laserOpacity(b);
        expect(opacityA).toBeGreaterThanOrEqual(0);
        expect(opacityA).toBeLessThanOrEqual(1);
        if (a <= b) expect(opacityA).toBeGreaterThanOrEqual(opacityB);
        if (a <= LASER_IDLE_MS) expect(opacityA).toBe(1);
        if (a >= LASER_IDLE_MS + LASER_FADE_MS) expect(opacityA).toBe(0);
      }),
      RUNS,
    );
  });
});

describe('clicker-view spotlight', () => {
  // Property 7 (clicker-view 4.3, 4.4): the spotlight radius stays within bounds.
  it('Property 7: the radius is at least 48 px and at most half the shorter side', () => {
    fc.assert(
      fc.property(stageArb, anyDouble, (stage, scale) => {
        const r = spotlightRadius(stage, scale);
        const shorter = Math.min(stage.width, stage.height);
        expect(Number.isFinite(r)).toBe(true);
        expect(r).toBeGreaterThanOrEqual(SPOTLIGHT_MIN_PX);
        expect(r).toBeLessThanOrEqual(Math.max(SPOTLIGHT_MIN_PX, shorter / 2));
      }),
      RUNS,
    );
  });

  it('Property 7: the radius is finite and at least 48 px for any doubles, and never shrinks as the scale grows', () => {
    fc.assert(
      fc.property(anyDouble, anyDouble, fc.double({ noNaN: true }), fc.double({ noNaN: true }), (width, height, a, b) => {
        const small = spotlightRadius({ width, height }, Math.min(a, b));
        const large = spotlightRadius({ width, height }, Math.max(a, b));
        expect(Number.isFinite(small)).toBe(true);
        expect(small).toBeGreaterThanOrEqual(SPOTLIGHT_MIN_PX);
        expect(large).toBeGreaterThanOrEqual(small);
      }),
      RUNS,
    );
  });

  it('Property 7: stepping the scale any number of times keeps it in 0.5..2.5', () => {
    fc.assert(
      fc.property(anyDouble, fc.array(fc.constantFrom<-1 | 1>(-1, 1), { maxLength: 60 }), (start, steps) => {
        let scale = start;
        for (const direction of steps) {
          scale = stepSpotlightScale(scale, direction);
          expect(scale).toBeGreaterThanOrEqual(SPOTLIGHT_SCALE_MIN);
          expect(scale).toBeLessThanOrEqual(SPOTLIGHT_SCALE_MAX);
        }
      }),
      RUNS,
    );
  });
});

const holdEventArb: fc.Arbitrary<HoldEvent> = fc.oneof(
  fc.constant<HoldEvent>({ kind: 'spotlight-toggle' }),
  fc.constant<HoldEvent>({ kind: 'pad-lost' }),
  fc.record({ kind: fc.constant('mouse' as const), down: fc.boolean() }),
  fc.record({ kind: fc.constant('zone' as const), hold: fc.constantFrom('spotlight' as const, 'ink' as const), down: fc.boolean() }),
);

describe('clicker-view holds and actions', () => {
  // Property 8 (clicker-view 5.1, 5.2, 5.7, 6.8): ink never sticks.
  it('Property 8: inking and spotlight always match the sources that are down, and releasing everything stops ink', () => {
    fc.assert(
      fc.property(fc.array(holdEventArb, { maxLength: 80 }), (events) => {
        let holds: Holds = NO_HOLDS;
        const model = { latched: false, spotlightZone: false, inkZone: false, inkMouse: false };
        for (const event of events) {
          const before = { ...holds };
          const input = holds;
          holds = applyHold(holds, event);
          expect(input).toEqual(before);

          if (event.kind === 'spotlight-toggle') model.latched = !model.latched;
          else if (event.kind === 'mouse') model.inkMouse = event.down;
          else if (event.kind === 'zone' && event.hold === 'ink') model.inkZone = event.down;
          else if (event.kind === 'zone') model.spotlightZone = event.down;
          else {
            model.inkZone = false;
            model.spotlightZone = false;
          }
          expect(isInking(holds)).toBe(model.inkZone || model.inkMouse);
          expect(isSpotlight(holds)).toBe(model.latched || model.spotlightZone);
          if (event.kind === 'pad-lost') {
            expect(holds.inkZone).toBe(false);
            expect(holds.spotlightZone).toBe(false);
            expect(holds.spotlightLatched).toBe(before.spotlightLatched);
          }
        }
        const released = applyHold(applyHold(holds, { kind: 'zone', hold: 'ink', down: false }), { kind: 'mouse', down: false });
        expect(isInking(released)).toBe(false);
      }),
      RUNS,
    );
  });

  // Property 9 (clicker-view 6.4, 8.2): key and zone mapping are total and safe.
  it('Property 9: keyAction never throws, ignores modified keys, and leaves typing alone', () => {
    const knownKeys = fc.constantFrom('ArrowRight', 'ArrowLeft', ' ', 'Enter', 'Backspace', 'f', 'R', 's', 'c', 'n', 't', '[', ']', 'Home', 'End', 'Escape');
    fc.assert(
      fc.property(
        fc.oneof(fc.string(), knownKeys),
        fc.boolean(),
        fc.boolean(),
        fc.boolean(),
        fc.boolean(),
        fc.boolean(),
        (key, ctrlKey, altKey, metaKey, repeat, inTextField) => {
          const action = keyAction({ key, ctrlKey, altKey, metaKey, repeat, inTextField });
          if (ctrlKey || altKey || metaKey) expect(action).toBeNull();
          if (inTextField && key !== 'Escape' && key !== 'Esc') expect(action).toBeNull();
          if (action !== null) expect(typeof action.type).toBe('string');
        },
      ),
      RUNS,
    );
  });

  it('Property 9: zoneAction answers only the seven pairs of issue #9', () => {
    const ids = fc.oneof(fc.string(), fc.constantFrom('prev', 'next', 'recenter', 'spotlight', 'ink'));
    const phases = fc.oneof(fc.string(), fc.constantFrom('tap', 'down', 'up'));
    const known = new Set(['prev:tap', 'next:tap', 'recenter:tap', 'spotlight:down', 'spotlight:up', 'ink:down', 'ink:up']);
    fc.assert(
      fc.property(ids, phases, (id, phase) => {
        const action = zoneAction(id, phase);
        expect(action !== null).toBe(known.has(`${id}:${phase}`));
      }),
      RUNS,
    );
  });
});

describe('clicker-view phone text', () => {
  // Property 10 (clicker-view 6.5): the slide label is always in range.
  it('Property 10: slideLabel is "n / count" with 1 <= n <= count for any doubles', () => {
    fc.assert(
      fc.property(anyDouble, anyDouble, (index, pageCount) => {
        const match = /^(\d+) \/ (\d+)$/.exec(slideLabel(index, pageCount));
        expect(match).not.toBeNull();
        const n = Number(match?.[1]);
        const count = Number(match?.[2]);
        expect(n).toBeGreaterThanOrEqual(1);
        expect(n).toBeLessThanOrEqual(count);
      }),
      RUNS,
    );
  });

  it('Property 10: inside the deck the label is exactly index + 1', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 500 }), fc.nat(), (pageCount, seed) => {
        const index = seed % pageCount;
        expect(slideLabel(index, pageCount)).toBe(`${index + 1} / ${pageCount}`);
      }),
      RUNS,
    );
  });
});

describe('clicker-view chrome, hint and colour', () => {
  // Property 11 (clicker-view 10.1, 10.2): chrome visibility.
  it('Property 11: the chrome shows for focus, a panel, the bottom edge or a recent wake, and only then', () => {
    const time = fc.double({ min: 0, max: 1e7, noNaN: true });
    fc.assert(
      fc.property(time, time, fc.option(unit, { nil: null }), fc.boolean(), fc.boolean(), (now, lastWakeAt, pointerY, focusInside, panelOpen) => {
        const visible = chromeVisible({ now, lastWakeAt, pointerY, focusInside, panelOpen });
        const atEdge = pointerY !== null && pointerY >= 1 - CHROME_EDGE;
        const awake = now >= lastWakeAt && now - lastWakeAt < CHROME_AWAKE_MS;
        if (focusInside || panelOpen || atEdge || awake) expect(visible).toBe(true);
        else expect(visible).toBe(false);
      }),
      RUNS,
    );
  });

  // Property 12 (clicker-view 7.3, 7.4): the hint goes away for good and never throws.
  it('Property 12: any stored value gives a boolean, and marking it done hides the hint', () => {
    fc.assert(
      fc.property(fc.option(fc.string(), { nil: null }), (stored) => {
        const items = new Map<string, string>();
        if (stored !== null) items.set(HINT_KEY, stored);
        const storage: HintStorage = {
          getItem: (key) => items.get(key) ?? null,
          setItem: (key, value) => void items.set(key, value),
        };
        expect(typeof shouldShowHint(storage)).toBe('boolean');
        expect(markHintDone(storage)).toBe(true);
        expect(shouldShowHint(storage)).toBe(false);
      }),
      RUNS,
    );
  });

  it('Property 12: a storage that throws never breaks the hint', () => {
    fc.assert(
      fc.property(fc.string(), (message) => {
        const storage: HintStorage = {
          getItem: () => {
            throw new Error(message);
          },
          setItem: () => {
            throw new Error(message);
          },
        };
        expect(shouldShowHint(storage)).toBe(true);
        expect(markHintDone(storage)).toBe(false);
        expect(shouldShowHint(null)).toBe(true);
        expect(markHintDone(null)).toBe(false);
      }),
      RUNS,
    );
  });

  // Property 13 (clicker-view 11.1): colour strings are well formed.
  it('Property 13: six-digit hex round-trips and rgba is always well formed', () => {
    const channel = fc.integer({ min: 0, max: 255 });
    fc.assert(
      fc.property(channel, channel, channel, anyDouble, (r, g, b, alpha) => {
        const hex = `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
        expect(parseHex(hex)).toEqual({ r, g, b });
        expect(parseHex(` ${hex.toUpperCase()} `)).toEqual({ r, g, b });
        expect(toRgba({ r, g, b }, alpha)).toMatch(/^rgba\(\d+, \d+, \d+, (0|1|0\.\d+)\)$/);
      }),
      RUNS,
    );
  });

  it('Property 13: parseHex never throws and rgba copes with any numbers', () => {
    fc.assert(
      fc.property(fc.string(), anyDouble, anyDouble, anyDouble, anyDouble, (text, r, g, b, alpha) => {
        const parsed = parseHex(text);
        if (parsed !== null) {
          for (const v of [parsed.r, parsed.g, parsed.b]) {
            expect(Number.isInteger(v)).toBe(true);
            expect(v).toBeGreaterThanOrEqual(0);
            expect(v).toBeLessThanOrEqual(255);
          }
        }
        expect(toRgba({ r, g, b }, alpha)).toMatch(/^rgba\(\d+, \d+, \d+, (0|1|0\.\d+)\)$/);
      }),
      RUNS,
    );
  });

  // Property 14 (clicker-view design.md), validates requirements 9.7 and 9.8.
  it('Property 14: forgetting removes every key with the prefix and no other', () => {
    const prefix = fc.string({ minLength: 1, maxLength: 6 });
    const tail = fc.string({ maxLength: 8 });
    fc.assert(
      fc.property(prefix, fc.array(tail, { maxLength: 12 }), fc.array(fc.string({ maxLength: 12 }), { maxLength: 12 }), (pre, tails, others) => {
        const data = new Map<string, string>();
        for (const [i, other] of others.entries()) data.set(other, `other ${i}`);
        for (const [i, t] of tails.entries()) data.set(pre + t, `note ${i}`);
        const before = new Map(data);
        const storage: KeyedStorage = {
          get length() {
            return data.size;
          },
          key: (index) => [...data.keys()][index] ?? null,
          removeItem: (key) => {
            data.delete(key);
          },
        };

        const result = forgetNotes(storage, pre);

        expect(result.ok).toBe(true);
        const expected = [...before].filter(([key]) => !key.startsWith(pre));
        expect([...data]).toEqual(expected);
        expect(result.removed).toBe(before.size - expected.length);
        // A second go finds nothing left to forget.
        expect(forgetNotes(storage, pre)).toEqual({ removed: 0, ok: true });
      }),
      RUNS,
    );
  });
});

// ---------------------------------------------------------------------------
// Round 2 (clicker-view 13)
// ---------------------------------------------------------------------------

describe('round 2 properties', () => {
  const stageOrder = ['reader', 'file', 'slide', 'done'] as const;

  it('Property 15: loader progress never goes down and is 1 only when done (13.1)', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 3 }),
        fc.integer({ min: 0, max: 3 }),
        fc.double({ min: 0, max: 1e7, noNaN: true }),
        fc.double({ min: 0, max: 1e7, noNaN: true }),
        (a, b, msA, msB) => {
          const first = Math.min(a, b);
          const second = Math.max(a, b);
          const early = stageOrder[first] ?? 'reader';
          const late = stageOrder[second] ?? 'done';
          // A later stage, or the same stage later on, is never behind.
          const before = loadProgress(early, first === second ? Math.min(msA, msB) : msA);
          const after = loadProgress(late, first === second ? Math.max(msA, msB) : msB);
          expect(after).toBeGreaterThanOrEqual(before);
          for (const value of [before, after]) {
            expect(value).toBeGreaterThanOrEqual(0);
            expect(value).toBeLessThanOrEqual(1);
          }
          if (late !== 'done') {
            expect(after).toBeLessThan(1);
            expect(loadPercent(late, msB)).toBeLessThanOrEqual(99);
            expect(litMarks(late, msB)).toBeLessThan(LOAD_MARKS);
          }
        },
      ),
      { numRuns: 300 },
    );
  });

  it('Property 16a: one card at a time, and no re-centre hint for the virtual phone (14.1, 14.3, 14.4)', () => {
    fc.assert(
      fc.property(
        fc.record({
          hintOwed: fc.boolean(),
          connected: fc.boolean(),
          virtualPad: fc.boolean(),
          pairing: fc.boolean(),
          coachReady: fc.boolean(),
          keysOpen: fc.boolean(),
          doneList: fc.subarray([...LESSONS]),
        }),
        ({ doneList, ...rest }) => {
          const state = { ...rest, taught: new Set<LessonId>(doneList) };
          const card = cardToShow(state);
          // The hint wins the corner whenever it is wanted; otherwise only a lesson may show.
          expect(card === 'hint').toBe(hintWanted(state));
          if (state.virtualPad) expect(card).not.toBe('hint');
          if (card !== null && card !== 'hint') {
            expect(state.taught.has(card)).toBe(false);
            // "Got it" on it leaves no lesson after it to chain into.
            const after = putAwayFrom(state.taught, card);
            for (const id of LESSONS.slice(LESSONS.indexOf(card))) expect(after.has(id)).toBe(true);
          }
        },
      ),
      { numRuns: 300 },
    );
  });

  it('Property 16: the next lesson is never one already done, and doing it moves on (13.9)', () => {
    fc.assert(
      fc.property(fc.subarray([...LESSONS]), (doneList) => {
        const done = new Set<LessonId>(doneList);
        const lesson = nextLesson(done);
        if (lesson === null) {
          expect(done.size).toBe(LESSONS.length);
          return;
        }
        expect(done.has(lesson)).toBe(false);
        // Every lesson before it in the order is done.
        for (const id of LESSONS.slice(0, LESSONS.indexOf(lesson))) expect(done.has(id)).toBe(true);
        const after = markTaught(done, lesson);
        expect(after.size).toBe(done.size + 1);
        expect(nextLesson(after)).not.toBe(lesson);
        // What was written is what is read back.
        const data = new Map<string, string>();
        const storage = { getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => void data.set(key, value) };
        writeTaught(storage, after);
        expect([...readTaught(storage)].sort()).toEqual([...after].sort());
      }),
      { numRuns: 200 },
    );
  });

  it('Property 17: the spotlight ease stays between its ends and never goes back (13.6)', () => {
    fc.assert(
      fc.property(
        fc.double({ min: 0, max: 1, noNaN: true }),
        fc.boolean(),
        fc.double({ min: 0, max: 2000, noNaN: true }),
        fc.double({ min: 0, max: 2000, noNaN: true }),
        (from, on, msA, msB) => {
          const to = on ? 1 : 0;
          const early = spotlightAmount(from, to, Math.min(msA, msB));
          const late = spotlightAmount(from, to, Math.max(msA, msB));
          const low = Math.min(from, to) - 1e-9;
          const high = Math.max(from, to) + 1e-9;
          for (const value of [early, late]) {
            expect(value).toBeGreaterThanOrEqual(low);
            expect(value).toBeLessThanOrEqual(high);
          }
          // Later is never further from the target.
          expect(Math.abs(late - to)).toBeLessThanOrEqual(Math.abs(early - to) + 1e-9);
          expect(spotlightAmount(from, to, SPOTLIGHT_EASE_MS)).toBeCloseTo(to, 9);
        },
      ),
      { numRuns: 300 },
    );
  });

  it('Property 18: ink widths stay in range and the runs cover the whole stroke (13.12)', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 400 }), fc.integer({ min: 0, max: 400 }), (count, index) => {
        const width = inkWidth(Math.min(index, Math.max(0, count - 1)), count);
        expect(width).toBeGreaterThanOrEqual(INK_MIN_WIDTH - 1e-9);
        expect(width).toBeLessThanOrEqual(1);
        // The same distance from either end gives the same width.
        if (count > 0 && index < count) expect(inkWidth(index, count)).toBeCloseTo(inkWidth(count - 1 - index, count), 9);

        const runs = inkRuns(count);
        if (count < 2) {
          expect(runs).toEqual([]);
          return;
        }
        expect(runs[0]?.from).toBe(0);
        expect(runs[runs.length - 1]?.to).toBe(count - 1);
        let last = 0;
        for (const run of runs) {
          expect(run.from).toBe(last);
          expect(run.to).toBeGreaterThan(run.from);
          expect(run.width).toBeGreaterThanOrEqual(INK_MIN_WIDTH - 1e-9);
          expect(run.width).toBeLessThanOrEqual(1);
          last = run.to;
        }
      }),
      { numRuns: 300 },
    );
  });

  // Property 19: one source leads the laser, and one always can (13.12)
  it('Property 19: a stroke takes points from one source, and the laser always has one (13.12)', () => {
    fc.assert(
      fc.property(fc.boolean(), fc.boolean(), fc.boolean(), fc.boolean(), fc.boolean(), fc.boolean(), (latched, spotZone, inkZone, inkMouse, virtualPad, mouseOnStage) => {
        const holds: Holds = { spotlightLatched: latched, spotlightZone: spotZone, inkZone, inkMouse };
        const context = { holds, virtualPad, mouseOnStage };
        const mouse = pointAllowed('mouse', context);
        const phone = pointAllowed('phone', context);
        // The laser never loses both.
        expect(mouse || phone).toBe(true);
        // While something is drawing, the two never both feed the stroke.
        // (A mouse point only ever arrives while the mouse is on the stage.)
        if (isInking(holds) && mouseOnStage) expect(mouse && phone).toBe(false);
        // The mouse always wins a stroke it started.
        if (inkMouse) expect(mouse).toBe(true);
        // The virtual phone never competes with the mouse it copies.
        if (virtualPad && mouseOnStage) expect(phone).toBe(false);
      }),
      { numRuns: 200 },
    );
  });
});
