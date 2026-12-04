// Round 2 of the Last Ride HUD (issue #47): hint cards, the speed dial, the racer
// strip, the layout at the three sizes, and the loader. Pure maths only: no DOM, no canvas.

import { describe, expect, it } from 'vitest';
import * as fc from 'fast-check';
import {
  MIN_TEXT_PX,
  boostWordRoom,
  centreBlock,
  contrastOnPlaque,
  fitPx,
  hintTextRoom,
  kartBlock,
  layoutHud,
  plaques,
  textWidth,
} from '../../apps/last-ride/src/view/hud';
import type { Box } from '../../apps/last-ride/src/view/hud';
import { DIAL_END, DIAL_START, POP_SECONDS, boostArcs, dialAngle, dialFraction, popGlow, popScale } from '../../apps/last-ride/src/view/hud-dial';
import { HINT_GAP, HINT_SECONDS, hintCopy, hintFade, newHints, stepHints } from '../../apps/last-ride/src/view/hud-hints';
import type { HintCard, HintWorld } from '../../apps/last-ride/src/view/hud-hints';
import { LOADER_RING, loaderView } from '../../apps/last-ride/src/view/hud-loader';
import { stripMarks } from '../../apps/last-ride/src/view/hud-strip';
import { rgbOf, TOKENS } from '../../apps/last-ride/src/view/palette';
import { RIVAL_CHARACTERS } from '../../apps/last-ride/src/view/ride';
import type { RideRival, RideSnapshot } from '../../apps/last-ride/src/view/ride';

const RUNS = { numRuns: 300 };
const EPS = 1e-6;
const NAMES = ['Granny Hex', 'Rattle', 'Gourdon', 'Baron Dusk', 'Tatters', 'Old Thatch', 'Mr Toll'];

const hostileArb = fc.oneof(
  fc.double(),
  fc.constantFrom(Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, -1, 0, 1e12),
);
const viewArb = fc.record({
  width: fc.double({ min: 480, max: 3840, noNaN: true }),
  height: fc.double({ min: 270, max: 2160, noNaN: true }),
});
/** From 1024 by 576 up to 1920 by 1080, any shape between. */
const deskArb = fc.record({
  width: fc.double({ min: 1024, max: 1920, noNaN: true }),
  height: fc.double({ min: 576, max: 1080, noNaN: true }),
});
const bigArb = fc.record({
  width: fc.double({ min: 1280, max: 3840, noNaN: true }),
  height: fc.double({ min: 720, max: 2160, noNaN: true }),
});
const THREE_SIZES = [
  { width: 1024, height: 576 },
  { width: 1280, height: 720 },
  { width: 1920, height: 1080 },
];

function inside(inner: Box, outer: Box): boolean {
  return (
    inner.x >= outer.x - EPS &&
    inner.y >= outer.y - EPS &&
    inner.x + inner.w <= outer.x + outer.w + EPS &&
    inner.y + inner.h <= outer.y + outer.h + EPS
  );
}

function overlap(a: Box, b: Box): boolean {
  return a.x < b.x + b.w - EPS && b.x < a.x + a.w - EPS && a.y < b.y + b.h - EPS && b.y < a.y + a.h - EPS;
}

function rivals(zs: readonly number[]): RideRival[] {
  return zs.map((z, i) => ({ id: i, character: RIVAL_CHARACTERS[i % 7] ?? 'witch', name: NAMES[i % 7] ?? 'Rival', z, x: 0 }));
}

function snapshotWith(part: Partial<RideSnapshot>): RideSnapshot {
  return {
    seed: 1,
    time: 0,
    distance: 0,
    x: 0,
    speed: 0,
    maxSpeed: 22,
    steer: 0,
    lives: 3,
    lanterns: 0,
    score: 0,
    invulnerable: 0,
    offroad: false,
    gameOver: false,
    obstacles: [],
    rivals: [],
    position: 1,
    racers: 8,
    lap: 1,
    laps: 3,
    lapLength: 550,
    countdown: 0,
    drifting: false,
    driftDir: 0,
    boostCharge: 0,
    boostTier: 0,
    boosting: false,
    finished: false,
    finishTime: 0,
    finishPlace: 0,
    ...part,
  };
}

function checkLayout(view: { width: number; height: number }): void {
  const layout = layoutHud(view);
  const canvas: Box = { x: 0, y: 0, w: view.width, h: view.height };
  const centre = centreBlock(view);
  const kart = kartBlock(view);
  const all = plaques(layout);
  for (const box of all) {
    expect(inside(box, canvas)).toBe(true);
    expect(overlap(box, centre)).toBe(false);
    expect(overlap(box, layout.hint)).toBe(false);
  }
  for (let i = 0; i < all.length; i += 1) {
    for (let j = i + 1; j < all.length; j += 1) {
      const a = all[i];
      const b = all[j];
      if (a && b) expect(overlap(a, b)).toBe(false);
    }
  }
  // The hint card: on the screen, beside the road, never on the kart or the centre block.
  expect(inside(layout.hint, canvas)).toBe(true);
  expect(overlap(layout.hint, kart)).toBe(false);
  expect(overlap(layout.hint, centre)).toBe(false);
  expect(layout.hint.x).toBeGreaterThanOrEqual(view.width * 0.6);
  // The dial is a circle inside its box, with the boost arc outside the speed arc.
  const d = layout.dial;
  expect(inside({ x: d.cx - d.r, y: d.cy - d.r, w: 2 * d.r, h: 2 * d.r }, layout.speed)).toBe(true);
  expect(d.speedR).toBeGreaterThan(0);
  expect(d.boostR - d.band / 2).toBeGreaterThan(d.speedR);
  expect(d.boostR + d.band / 2).toBeLessThan(d.r);
}

describe('Last Ride view, round 2: hint cards', () => {
  const stepArb = fc.record({
    dt: fc.double({ min: 0, max: 0.6, noNaN: true }),
    bend: fc.double({ min: 0, max: 0.6, noNaN: true }),
    bendAhead: fc.double({ min: 0, max: 0.6, noNaN: true }),
    speed: fc.double({ min: 0, max: 62, noNaN: true }),
    drifting: fc.boolean(),
    boostTier: fc.constantFrom(0 as const, 1 as const, 2 as const, 3 as const),
    boosting: fc.boolean(),
    position: fc.integer({ min: 1, max: 8 }),
    phone: fc.boolean(),
    behind: fc.integer({ min: 0, max: 6 }), // which rival sits just behind the player
    newRace: fc.integer({ min: 0, max: 40 }), // 0 starts a new race
  });

  // Property 22 (last-ride-view 17.4, 17.5, 17.6, 17.8): hint cards
  it('Property 22: a card shows at most once in a race, never two at once, and never for longer than 4 s', () => {
    fc.assert(
      fc.property(fc.array(stepArb, { minLength: 1, maxLength: 120 }), (steps) => {
        let seed = 1;
        let time = 0;
        let state = newHints(seed);
        let seen: string[] = [];
        let last: HintCard | null = null;
        let lastGone = Number.NEGATIVE_INFINITY;
        for (const step of steps) {
          if (step.newRace === 0) {
            seed += 1;
            time = 0;
            seen = [];
            last = null;
            lastGone = Number.NEGATIVE_INFINITY;
          }
          time += step.dt;
          const zs = [0, 1, 2, 3, 4, 5, 6].map((i) => (i === step.behind ? 990 : i < step.behind ? 900 - i : 1100 + i));
          const snapshot = snapshotWith({
            seed,
            time,
            distance: 1000,
            speed: step.speed,
            drifting: step.drifting,
            boostTier: step.boostTier,
            boosting: step.boosting,
            position: step.position,
            rivals: rivals(zs),
          });
          const world: HintWorld = { bend: step.bend, bendAhead: step.bendAhead, phone: step.phone };
          const next = stepHints(state, snapshot, world);
          // Looking twice at the same moment changes nothing.
          expect(stepHints(next, snapshot, world)).toEqual(next);

          const card = next.card;
          if (card) {
            expect(card.until - card.since).toBeLessThanOrEqual(HINT_SECONDS + EPS);
            expect(time).toBeLessThan(card.until);
            expect(time).toBeGreaterThanOrEqual(card.since - EPS);
            expect(card.label.length).toBeGreaterThan(0);
            expect(card.text.length).toBeGreaterThan(0);
            if (last && last.key !== card.key) throw new Error('one card replaced another with no gap');
            if (!last) {
              // A new card: never seen before in this race, and after a quiet gap.
              expect(seen).not.toContain(card.key);
              seen.push(card.key);
              expect(time - lastGone).toBeGreaterThanOrEqual(HINT_GAP - EPS);
            }
          } else if (last) {
            lastGone = time;
          }
          last = card;
          expect([...next.shown]).toEqual(seen);
          state = next;
        }
      }),
      RUNS,
    );
  });

  it('Property 22: no card during the countdown or after the race, and hostile numbers never throw', () => {
    fc.assert(
      fc.property(hostileArb, hostileArb, hostileArb, fc.boolean(), fc.constantFrom('countdown', 'finished', 'over'), (time, speed, bend, phone, phase) => {
        const snapshot = snapshotWith({
          time,
          speed,
          boostTier: 3,
          position: 2,
          countdown: phase === 'countdown' ? 2 : 0,
          finished: phase === 'finished',
          gameOver: phase === 'over',
        });
        const world: HintWorld = { bend, bendAhead: bend, phone };
        expect(stepHints(newHints(1), snapshot, world).card).toBeNull();
        const racing = stepHints(newHints(1), { ...snapshot, countdown: 0, finished: false, gameOver: false }, world);
        if (racing.card) expect(hintFade(racing.card, time)).toBeGreaterThanOrEqual(0);
      }),
      RUNS,
    );
  });

  it('Property 22: every card fits its plaque at 18 px or more from 1280 by 720 up', () => {
    const copies = [
      ...(['drift', 'boost', 'brake'] as const).flatMap((kind) => [hintCopy(kind, false), hintCopy(kind, true)]),
      ...NAMES.flatMap((name) => [1, 4, 8].map((place) => hintCopy('pass', false, name, place, 8))),
    ];
    fc.assert(
      fc.property(bigArb, (view) => {
        const layout = layoutHud(view);
        const room = hintTextRoom(layout);
        for (const copy of copies) {
          const labelPx = fitPx(copy.label, layout.labelPx, room, false);
          const textPx = fitPx(copy.text, layout.hintPx, room, false);
          expect(labelPx).toBeGreaterThanOrEqual(18);
          expect(textPx).toBeGreaterThanOrEqual(18);
          expect(textWidth(copy.label, labelPx, false)).toBeLessThanOrEqual(room + EPS);
          expect(textWidth(copy.text, textPx, false)).toBeLessThanOrEqual(room + EPS);
        }
      }),
      RUNS,
    );
  });
});

describe('Last Ride view, round 2: the speed dial', () => {
  // Property 23 (last-ride-view 16.1, 16.3, 16.4): dial maths
  it('Property 23: the needle stays inside the sweep and never falls as the speed rises', () => {
    fc.assert(
      fc.property(hostileArb, hostileArb, (a, b) => {
        for (const v of [a, b]) {
          expect(dialAngle(v)).toBeGreaterThanOrEqual(DIAL_START);
          expect(dialAngle(v)).toBeLessThanOrEqual(DIAL_END);
          expect(dialFraction(v)).toBeGreaterThanOrEqual(0);
          expect(dialFraction(v)).toBeLessThanOrEqual(1);
        }
        if (Number.isFinite(a) && Number.isFinite(b)) {
          const lo = Math.min(a, b);
          const hi = Math.max(a, b);
          expect(dialAngle(lo)).toBeLessThanOrEqual(dialAngle(hi));
        }
      }),
      RUNS,
    );
    expect(dialAngle(0)).toBe(DIAL_START);
    expect(dialAngle(1000)).toBe(DIAL_END);
  });

  it('Property 23: three boost arcs, in order, inside the sweep, filled by the charge', () => {
    fc.assert(
      fc.property(hostileArb, hostileArb, hostileArb, (charge, other, tier) => {
        const arcs = boostArcs(charge, tier);
        expect(arcs.length).toBe(3);
        let end = DIAL_START - EPS;
        for (const arc of arcs) {
          expect(arc.from).toBeGreaterThanOrEqual(end);
          expect(arc.to).toBeGreaterThan(arc.from);
          expect(arc.fill).toBeGreaterThanOrEqual(arc.from - EPS);
          expect(arc.fill).toBeLessThanOrEqual(arc.to + EPS);
          end = arc.to;
        }
        expect(end).toBeLessThanOrEqual(DIAL_END + EPS);
        // A tier is lit only after the ones before it.
        const lit = arcs.map((arc) => arc.lit);
        expect(lit).toEqual([...lit].sort((x, y) => Number(y) - Number(x)));
        // More charge never fills less.
        const filled = (c: number): number => boostArcs(c, 0).reduce((sum, arc) => sum + (arc.fill - arc.from), 0);
        if (Number.isFinite(charge) && Number.isFinite(other)) {
          expect(filled(Math.min(charge, other))).toBeLessThanOrEqual(filled(Math.max(charge, other)) + EPS);
        }
      }),
      RUNS,
    );
    expect(boostArcs(0, 0).every((arc) => arc.fill === arc.from && !arc.lit)).toBe(true);
    expect(boostArcs(1, 3).every((arc) => Math.abs(arc.fill - arc.to) < EPS && arc.lit)).toBe(true);
  });

  it('Property 23: the place badge pops to at most 22% larger, settles to exactly 1, and stays 1 with reduced motion', () => {
    fc.assert(
      fc.property(hostileArb, fc.boolean(), (age, reduced) => {
        const k = popScale(age, reduced);
        expect(k).toBeGreaterThanOrEqual(1);
        expect(k).toBeLessThanOrEqual(1.22 + EPS);
        if (reduced || !(age >= 0) || age >= POP_SECONDS) expect(k).toBe(1);
        const g = popGlow(age);
        expect(g).toBeGreaterThanOrEqual(0);
        expect(g).toBeLessThanOrEqual(1);
      }),
      RUNS,
    );
  });
});

describe('Last Ride view, round 2: the racer strip', () => {
  // Property 24 (last-ride-view 16.5): the racer strip
  it('Property 24: one mark per racer, all inside the strip, in order along the lap, the player last', () => {
    fc.assert(
      fc.property(viewArb, fc.array(hostileArb, { maxLength: 9 }), hostileArb, hostileArb, (view, zs, distance, lapLength) => {
        const strip = layoutHud(view).progress;
        const marks = stripMarks(snapshotWith({ rivals: rivals(zs), distance, lapLength }), strip);
        expect(marks.length).toBe(zs.length + 1);
        expect(marks.filter((m) => m.player).length).toBe(1);
        expect(marks[marks.length - 1]?.player).toBe(true);
        for (const mark of marks) {
          expect(mark.x).toBeGreaterThanOrEqual(strip.x - EPS);
          expect(mark.x).toBeLessThanOrEqual(strip.x + strip.w + EPS);
          expect(mark.along).toBeGreaterThanOrEqual(0);
          expect(mark.along).toBeLessThanOrEqual(1);
        }
        const rivalMarks = marks.slice(0, -1);
        for (let i = 1; i < rivalMarks.length; i += 1) {
          expect(rivalMarks[i]?.x ?? 0).toBeGreaterThanOrEqual((rivalMarks[i - 1]?.x ?? 0) - EPS);
        }
      }),
      RUNS,
    );
  });

  it('Property 24: on the same lap, a racer further down the road is never drawn left of one behind', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 2 }),
        fc.double({ min: 0, max: 549, noNaN: true }),
        fc.double({ min: 0, max: 549, noNaN: true }),
        fc.double({ min: 0, max: 549, noNaN: true }),
        (lap, a, b, own) => {
          const strip = layoutHud({ width: 1280, height: 720 }).progress;
          const za = lap * 550 + Math.min(a, b);
          const zb = lap * 550 + Math.max(a, b);
          const marks = stripMarks(snapshotWith({ rivals: rivals([zb, za]), distance: lap * 550 + own }), strip);
          const [first, second, player] = marks;
          if (!first || !second || !player) throw new Error('three marks expected');
          expect(first.along).toBeCloseTo(Math.min(a, b) / 550, 9);
          expect(second.along).toBeCloseTo(Math.max(a, b) / 550, 9);
          expect(first.x).toBeLessThanOrEqual(second.x + EPS);
          // The player sits between two rivals exactly when its distance does.
          if (own >= Math.min(a, b)) expect(player.x).toBeGreaterThanOrEqual(first.x - EPS);
          if (own <= Math.max(a, b)) expect(player.x).toBeLessThanOrEqual(second.x + EPS);
        },
      ),
      RUNS,
    );
  });
});

describe('Last Ride view, round 2: the HUD layout', () => {
  // Property 25 (last-ride-view 16.2, 16.6, 16.7, 17.7): the round 2 layout
  it('Property 25: at 1024 by 576, 1280 by 720 and 1920 by 1080 nothing overlaps, leaves the screen or touches the centre block', () => {
    for (const view of THREE_SIZES) checkLayout(view);
    expect(layoutHud({ width: 1920, height: 1080 }).scale).toBe(1.5);
    expect(layoutHud({ width: 1024, height: 576 }).scale).toBeCloseTo(0.8, 9);
  });

  it('Property 25: the same holds for any size between them, and for any size of 480 by 270 or more', () => {
    fc.assert(fc.property(deskArb, checkLayout), RUNS);
    fc.assert(fc.property(viewArb, checkLayout), RUNS);
  });

  it('Property 25: every HUD word is 18 px or more from 1280 by 720 up, and never under 12 px', () => {
    fc.assert(
      fc.property(bigArb, (view) => {
        const layout = layoutHud(view);
        expect(layout.labelPx).toBeGreaterThanOrEqual(18);
        expect(layout.hintPx).toBeGreaterThanOrEqual(18);
        expect(layout.dialPx).toBeGreaterThanOrEqual(18);
        expect(layout.bigPx).toBeGreaterThanOrEqual(56);
        // The number in the dial and the word beside the boost pips fit without shrinking under 18 px.
        expect(fitPx('000', layout.dialPx, (layout.dial.speedR - 12 * layout.scale) * 2, true)).toBeGreaterThanOrEqual(18);
        for (const word of ['Boosting', 'Full', 'Tier 1', 'Tier 2', 'Not ready']) {
          const px = fitPx(word, layout.labelPx, boostWordRoom(layout), false);
          expect(px).toBeGreaterThanOrEqual(18);
          expect(textWidth(word, px, false)).toBeLessThanOrEqual(boostWordRoom(layout) + EPS);
        }
      }),
      RUNS,
    );
    fc.assert(
      fc.property(viewArb, (view) => {
        const layout = layoutHud(view);
        expect(layout.hintPx).toBeGreaterThanOrEqual(MIN_TEXT_PX);
        expect(layout.dialPx).toBeGreaterThanOrEqual(MIN_TEXT_PX);
      }),
      RUNS,
    );
  });

  // last-ride-view 16.8: words on a plaque keep 8:1 whatever the scene behind
  it('Property 25: bone and spectral keep 8:1 on a plaque over any scene colour', () => {
    const channel = fc.integer({ min: 0, max: 255 });
    fc.assert(
      fc.property(channel, channel, channel, (r, g, b) => {
        for (const ink of [TOKENS.bone, TOKENS.spectral]) {
          expect(contrastOnPlaque(rgbOf(ink), rgbOf(TOKENS.ink), [r, g, b])).toBeGreaterThanOrEqual(8);
        }
      }),
      RUNS,
    );
    // The worst case is a pure white scene.
    expect(contrastOnPlaque(rgbOf(TOKENS.bone), rgbOf(TOKENS.ink), [255, 255, 255])).toBeGreaterThanOrEqual(8);
  });
});

describe('Last Ride view, round 2: the loader', () => {
  // Property 26 (last-ride-view 14.2, 14.3): the loader ring
  it('Property 26: the ring is clamped for hostile numbers and never runs backwards', () => {
    fc.assert(
      fc.property(fc.array(hostileArb, { minLength: 1, maxLength: 30 }), (values) => {
        let floor = 0;
        for (const value of values) {
          const view = loaderView(value, floor);
          expect(view.progress).toBeGreaterThanOrEqual(floor);
          expect(view.progress).toBeLessThanOrEqual(1);
          expect(Number.isInteger(view.percent)).toBe(true);
          expect(view.percent).toBeGreaterThanOrEqual(0);
          expect(view.percent).toBeLessThanOrEqual(100);
          expect(view.offset).toBeGreaterThanOrEqual(0);
          expect(view.offset).toBeLessThanOrEqual(LOADER_RING + EPS);
          expect(view.line.length).toBeGreaterThan(0);
          expect(view.line).not.toMatch(/!|NaN|undefined/);
          floor = view.progress;
        }
      }),
      RUNS,
    );
  });
});
