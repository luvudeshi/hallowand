import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { zoneKit as kit } from '../../kit/src/pad/kit-adapter';
import { initialModel, reduce, safePattern, screenOf, type PadEffect, type PadEvent, type PadModel } from '../../kit/src/pad/reducer';
import { CLICKER_LAYOUT, LAST_RIDE_LAYOUT } from '../../kit/src/pad/sample-layouts';
import { PROTOCOL_VERSION, decode, encode, type Message } from '../../kit/src/protocol';
import type { DisplaySpec, MotionFrame, PadLayout, ZoneSpec } from '../../kit/src/types';

const RUNS = { numRuns: 300 };

// ---------------------------------------------------------------------------
// Generators
// ---------------------------------------------------------------------------

const idArb = fc.constantFrom('a', 'b', 'c', 'gas', 'brake', 'next', '__proto__', '');
const finite = fc.double({ noNaN: true, noDefaultInfinity: true }).map((n) => n + 0);

const zoneSpecArb: fc.Arbitrary<ZoneSpec> = fc.record({
  id: idArb,
  label: fc.string({ maxLength: 8 }),
  area: fc.constantFrom('left', 'right', 'top', 'bottom', 'center', 'full'),
  mode: fc.constantFrom('tap', 'hold'),
});

const displaySpecArb: fc.Arbitrary<DisplaySpec> = fc.record(
  { id: idArb, kind: fc.constantFrom('text', 'number', 'meter', 'image', 'notes'), label: fc.string({ maxLength: 8 }) },
  { requiredKeys: ['id', 'kind'] },
);

const layoutArb: fc.Arbitrary<PadLayout> = fc.oneof(
  fc.constantFrom(LAST_RIDE_LAYOUT, CLICKER_LAYOUT),
  fc.record(
    {
      orientation: fc.constantFrom('portrait', 'landscape'),
      gestures: fc.subarray(['tilt', 'point', 'shake'] as const).map((g) => [...g]),
      title: fc.string({ maxLength: 8 }),
      theme: fc.constantFrom('ember', 'spectral'),
      zones: fc.array(zoneSpecArb, { maxLength: 6 }),
      display: fc.array(displaySpecArb, { maxLength: 4 }),
    },
    { requiredKeys: ['orientation', 'gestures', 'zones'] },
  ),
);

const frameArb: fc.Arbitrary<MotionFrame> = fc.record({
  seq: fc.nat(100000),
  t: fc.oneof(fc.nat(60000), finite),
  alpha: finite,
  beta: finite,
  gamma: finite,
  ax: finite,
  ay: finite,
  az: finite,
  up: fc.tuple(fc.oneof(fc.double({ min: -1, max: 1, noNaN: true }), finite), finite, finite),
});

const patchArb = fc
  .array(fc.tuple(idArb, fc.oneof(fc.string({ maxLength: 12 }), finite)), { maxLength: 5 })
  .map((entries) => Object.fromEntries(entries));

const patternArb = fc.oneof(finite, fc.array(finite, { maxLength: 50 }));

/** Every kind of message, passed through the real encode and decode. */
const messageArb: fc.Arbitrary<Message> = fc
  .oneof<fc.Arbitrary<Message>[]>(
    fc.record({ k: fc.constant('welcome' as const), v: fc.constant(PROTOCOL_VERSION), app: fc.string({ maxLength: 12 }), layout: layoutArb }),
    fc.record({ k: fc.constant('layout' as const), layout: layoutArb }),
    fc.record({ k: fc.constant('display' as const), patch: patchArb }),
    fc.record({ k: fc.constant('vibrate' as const), pattern: patternArb }),
    fc.record({ k: fc.constant('ping' as const), t: finite }),
    fc.record({ k: fc.constant('bye' as const), reason: fc.string({ maxLength: 8 }) }, { requiredKeys: ['k'] }),
    fc.record({ k: fc.constant('hello' as const), v: fc.constant(PROTOCOL_VERSION), caps: fc.record({ vibrate: fc.boolean(), motion: fc.boolean() }) }),
    fc.record({ k: fc.constant('motion' as const), frame: frameArb }),
    fc.record({ k: fc.constant('zone' as const), id: idArb, phase: fc.constantFrom('down', 'up', 'tap'), t: finite }),
    fc.record({ k: fc.constant('pong' as const), t: finite }),
  )
  .map((msg) => {
    const result = decode(encode(msg));
    if (!result.ok) throw new Error(`generator made an undecodable message: ${result.reason}`);
    return result.msg;
  });

const sizeArb = fc.constantFrom({ w: 390, h: 844 }, { w: 844, h: 390 }, { w: 360, h: 640 }, { w: 0, h: 0 }, { w: 500.5, h: 500.5 });
const insetsArb = fc.constantFrom({ top: 0, right: 0, bottom: 0, left: 0 }, { top: 47, right: 0, bottom: 34, left: 0 });
const wild = fc.oneof({ weight: 12, arbitrary: fc.integer({ min: -20, max: 900 }) }, { weight: 1, arbitrary: fc.constantFrom(Number.NaN, Infinity) });

const pointerArb: fc.Arbitrary<PadEvent> = fc.record({
  type: fc.constant('pointer' as const),
  phase: fc.constantFrom('down' as const, 'down' as const, 'move' as const, 'up' as const, 'cancel' as const),
  pointer: fc.oneof({ weight: 12, arbitrary: fc.integer({ min: 0, max: 3 }) }, { weight: 1, arbitrary: fc.constant(Number.NaN) }),
  x: wild,
  y: wild,
  t: fc.oneof({ weight: 12, arbitrary: fc.nat(60000) }, { weight: 1, arbitrary: fc.constant(Number.NaN) }),
});

const one = <T>(arbitrary: fc.Arbitrary<T>, weight = 1) => ({ weight, arbitrary });

// Touches and messages come up most, so held zones meet layout changes, drops and turns.
const eventArb: fc.Arbitrary<PadEvent> = fc.oneof(
  one(pointerArb, 10),
  one(fc.record({ type: fc.constant('message' as const), msg: messageArb }), 6),
  one(fc.record({ type: fc.constant('frame' as const), frame: frameArb }), 3),
  one(fc.constant<PadEvent>({ type: 'joined' }), 2),
  one(fc.constant<PadEvent>({ type: 'closed' }), 2),
  one(fc.constant<PadEvent>({ type: 'tap' })),
  one(fc.record({ type: fc.constant('permission' as const), result: fc.constantFrom('granted' as const, 'denied' as const) })),
  one(fc.record({ type: fc.constant('start' as const), room: fc.constantFrom('ABCDE', null, 'nope'), canVibrate: fc.boolean(), viewport: sizeArb, insets: insetsArb })),
  one(fc.record({ type: fc.constant('code' as const), input: fc.oneof(fc.constant('abcde'), fc.string({ maxLength: 6 })) })),
  one(fc.record({ type: fc.constant('join-failed' as const), code: fc.constantFrom('peer-unavailable', 'timeout', 'failed', 'unsupported', '') })),
  one(fc.constant<PadEvent>({ type: 'motion-unavailable' })),
  one(fc.record({ type: fc.constant('resize' as const), viewport: sizeArb, insets: insetsArb })),
  one(fc.record({ type: fc.constant('hidden' as const), t: fc.oneof(fc.nat(60000), fc.constant(Number.NaN)) })),
  one(fc.constant<PadEvent>({ type: 'visible' })),
  one(fc.constant<PadEvent>({ type: 'retry' })),
);

const phoneArb = fc.constantFrom({ w: 390, h: 844 }, { w: 844, h: 390 });
const startAt = (viewport: { w: number; h: number }): PadEvent => ({
  type: 'start',
  room: 'ABCDE',
  canVibrate: true,
  viewport,
  insets: { top: 0, right: 0, bottom: 0, left: 0 },
});

/** A phone that needs no permission tap (kit-pad 13.1). */
const startFree = (viewport: { w: number; h: number }, room: string | null = 'ABCDE'): PadEvent => ({
  type: 'start',
  room,
  canVibrate: true,
  viewport,
  insets: { top: 0, right: 0, bottom: 0, left: 0 },
  needsTap: false,
});

/** Already playing: paired, tapped, welcomed. */
const playingPrefix = (layout: PadLayout, viewport: { w: number; h: number }): PadEvent[] => [
  startAt(viewport),
  { type: 'tap' },
  { type: 'permission', result: 'granted' },
  { type: 'joined' },
  { type: 'message', msg: { k: 'welcome', v: PROTOCOL_VERSION, app: 'App', layout } },
];

// Runs begin at different points on the way in, so every half-way state is reached often.
const prefixArb: fc.Arbitrary<PadEvent[]> = fc.oneof(
  one(fc.constant<PadEvent[]>([])),
  one(phoneArb.map((v): PadEvent[] => [startAt(v), { type: 'joined' }])),
  one(phoneArb.map((v): PadEvent[] => [startAt(v), { type: 'joined' }, { type: 'tap' }])),
  one(phoneArb.map((v): PadEvent[] => [startAt(v), { type: 'tap' }, { type: 'permission', result: 'denied' }])),
  one(fc.tuple(layoutArb, phoneArb).map(([layout, viewport]) => playingPrefix(layout, viewport)), 5),
  one(phoneArb.map((v): PadEvent[] => [startFree(v), { type: 'joined' }])),
  one(
    fc.tuple(layoutArb, phoneArb).map(([layout, viewport]): PadEvent[] => [
      startFree(viewport),
      { type: 'joined' },
      { type: 'message', msg: { k: 'welcome', v: PROTOCOL_VERSION, app: 'App', layout } },
    ]),
    2,
  ),
);

const sequenceArb: fc.Arbitrary<PadEvent[]> = fc
  .tuple(prefixArb, fc.array(eventArb, { maxLength: 40 }))
  .map(([prefix, rest]) => [...prefix, ...rest]);

interface Step {
  before: PadModel;
  event: PadEvent;
  after: PadModel;
  effects: PadEffect[];
}

function play(events: PadEvent[]): Step[] {
  let model = initialModel();
  const steps: Step[] = [];
  for (const event of events) {
    const [after, effects] = reduce(model, event, kit);
    steps.push({ before: model, event, after, effects });
    model = after;
  }
  return steps;
}

const sendsOf = (step: Step) => step.effects.flatMap((e) => (e.type === 'send' ? [e] : []));

describe('pad reducer properties', () => {
  // Property 7 (kit-pad 9.1, 9.6): the reducer never throws.
  it('Property 7: never throws, keeps a plan exactly when it has a layout, and tracks only real zones', () => {
    fc.assert(
      fc.property(sequenceArb, (events) => {
        for (const { after } of play(events)) {
          expect(after.plan !== null).toBe(after.layout !== null);
          expect(after.plan?.zones.length ?? 0).toBe(after.layout?.zones.length ?? 0);
          for (const tracked of Object.values(after.pointers)) {
            expect(after.layout?.zones[tracked.index]?.id).toBe(tracked.zone);
            expect(tracked.x).toBeGreaterThanOrEqual(0);
            expect(tracked.x).toBeLessThanOrEqual(1);
            expect(tracked.y).toBeGreaterThanOrEqual(0);
            expect(tracked.y).toBeLessThanOrEqual(1);
          }
          expect(Number.isFinite(after.clock)).toBe(true);
          expect([1, -1]).toContain(after.side);
        }
      }),
      RUNS,
    );
  });

  // Property 8 (kit-pad 8.1, 8.2): motion only when asked.
  it('Property 8: motion is sent only for a layout with a gesture, unreliably; everything else is reliable', () => {
    fc.assert(
      fc.property(sequenceArb, (events) => {
        for (const step of play(events)) {
          for (const send of sendsOf(step)) {
            if (send.msg.k === 'motion') {
              expect(send.reliable).toBe(false);
              expect(step.after.link).toBe('open');
              expect(step.after.helloSent).toBe(true);
              expect(step.after.welcomed).toBe(true);
              expect(step.after.layout?.gestures.length ?? 0).toBeGreaterThan(0);
              expect(step.event.type).toBe('frame');
            } else {
              expect(send.reliable).toBe(true);
            }
          }
        }
      }),
      RUNS,
    );
  });

  // Property 9 (kit-pad 3.1, 3.2, 3.4): hello first, once.
  it('Property 9: on every channel hello goes first and once, after the tap and the permission answer', () => {
    fc.assert(
      fc.property(sequenceArb, (events) => {
        let channel: string[] | null = null;
        for (const step of play(events)) {
          if (step.after.link === 'open' && step.before.link !== 'open') channel = [];
          const kinds = sendsOf(step).map((send) => send.msg.k);
          if (kinds.length > 0) {
            // Nothing is ever sent without an open channel.
            expect(step.after.link).toBe('open');
            expect(channel).not.toBeNull();
            if (kinds.includes('hello')) {
              expect(step.after.tapped).toBe(true);
              expect(step.after.motion).not.toBe('unknown');
            }
            channel?.push(...kinds);
          }
          if (channel !== null && channel.length > 0) {
            expect(channel[0]).toBe('hello');
            expect(channel.filter((k) => k === 'hello')).toHaveLength(1);
          }
          if (step.after.link !== 'open') channel = null;
        }
      }),
      RUNS,
    );
  });

  // Property 19 (kit-pad 13.1, 13.4): no tap, same hello.
  it('Property 19: after a start that needs no tap, no step shows the tap screen and each channel still opens with one hello', () => {
    fc.assert(
      fc.property(phoneArb, fc.boolean(), fc.array(eventArb, { maxLength: 40 }), (viewport, withRoom, rest) => {
        let channel: string[] | null = null;
        for (const step of play([startFree(viewport, withRoom ? 'ABCDE' : null), ...rest])) {
          expect(screenOf(step.after)).not.toBe('tap');
          expect(step.after.tapped).toBe(true);
          if (step.after.link === 'open' && step.before.link !== 'open') {
            channel = [];
            // The hello goes out in the same step the link opens: nothing waits for a tap.
            expect(sendsOf(step).map((send) => send.msg.k)).toEqual(['hello']);
            const hello = sendsOf(step)[0]?.msg;
            expect(hello).toEqual({
              k: 'hello',
              v: PROTOCOL_VERSION,
              caps: { vibrate: step.after.canVibrate, motion: step.after.motion === 'granted' },
            });
          }
          const kinds = sendsOf(step).map((send) => send.msg.k);
          channel?.push(...kinds);
          if (channel !== null && channel.length > 0) {
            expect(channel[0]).toBe('hello');
            expect(channel.filter((k) => k === 'hello')).toHaveLength(1);
          }
          if (step.after.link !== 'open') channel = null;
        }
      }),
      RUNS,
    );
  });

  // Property 10 (kit-pad 5.5, 5.6, 5.7): holds balance.
  it('Property 10: on a channel, down and up alternate per zone, and hiding the page leaves nothing held', () => {
    fc.assert(
      fc.property(sequenceArb, (events) => {
        const steps = play([...events, { type: 'hidden', t: 60001 }]);
        let held = new Map<string, number>();
        for (const step of steps) {
          if (step.after.link === 'open' && step.before.link !== 'open') held = new Map();
          for (const send of sendsOf(step)) {
            if (send.msg.k !== 'zone' || send.msg.phase === 'tap') continue;
            const now = (held.get(send.msg.id) ?? 0) + (send.msg.phase === 'down' ? 1 : -1);
            expect([0, 1]).toContain(now);
            held.set(send.msg.id, now);
          }
          // A layout change, a turn of the stage or a hidden page lets go of everything.
          const letGo = step.event.type === 'hidden' || step.after.layout !== step.before.layout || step.after.plan?.rotation !== step.before.plan?.rotation;
          if (letGo) {
            expect(step.after.pointers).toEqual({});
            if (step.after.link === 'open' && step.before.link === 'open') {
              for (const count of held.values()) expect(count).toBe(0);
            }
          }
          if (step.after.link !== 'open') expect(step.after.pointers).toEqual({});
        }
      }),
      RUNS,
    );
  });
});

describe('pad vibration property', () => {
  // Property 12 (kit-pad 9.3): safe vibration.
  it('Property 12: any pattern becomes at most 32 whole numbers within 0..5000', () => {
    const anything = fc.oneof(fc.double(), fc.array(fc.double(), { maxLength: 80 }));
    fc.assert(
      fc.property(anything, (pattern) => {
        const safe = safePattern(pattern);
        expect(safe.length).toBeLessThanOrEqual(32);
        for (const n of safe) {
          expect(Number.isInteger(n)).toBe(true);
          expect(n).toBeGreaterThanOrEqual(0);
          expect(n).toBeLessThanOrEqual(5000);
        }
      }),
      RUNS,
    );
  });
});
