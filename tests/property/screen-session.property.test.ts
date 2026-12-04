import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { decode, encode, type Message } from '../../kit/src/protocol';
import {
  DEFAULT_TUNING,
  type DisplayPatch,
  type GestureName,
  type MotionFrame,
  type PadLayout,
  type PadStatus,
  type Tuning,
  type ZoneSpec,
} from '../../kit/src/types';
import {
  checkLayout,
  createSession,
  padStatus,
  sessionStep,
  type SessionEffect,
  type SessionInput,
  type SessionState,
} from '../../kit/src/screen/session';

// --- arbitraries ---------------------------------------------------------------

const ZONE_IDS = ['a', 'b', 'c', 'd'];
const READ_IDS = ['r1', 'r2', 'r3'];
const GESTURES: GestureName[] = ['tilt', 'point', 'shake'];

const zoneArb: fc.Arbitrary<ZoneSpec> = fc.record({
  id: fc.constantFrom(...ZONE_IDS),
  label: fc.constantFrom('Go', 'Stop', ''),
  area: fc.constantFrom('left', 'right', 'top', 'bottom', 'center', 'full'),
  mode: fc.constantFrom('tap', 'hold'),
});

const layoutArb: fc.Arbitrary<PadLayout> = fc
  .record({
    orientation: fc.constantFrom('portrait' as const, 'landscape' as const),
    gestures: fc.subarray(GESTURES),
    zones: fc.uniqueArray(zoneArb, { selector: (zone) => zone.id, maxLength: 4 }),
    readIds: fc.subarray(READ_IDS),
  })
  .map(({ readIds, ...layout }) => ({
    ...layout,
    display: readIds.map((id) => ({ id, kind: 'text' as const })),
  }));

/** Evenly spread numbers, the edges, and now and then something tiny. */
const span = (min: number, max: number): fc.Arbitrary<number> =>
  fc.oneof(
    { weight: 5, arbitrary: fc.integer({ min: 0, max: 10000 }).map((i) => min + ((max - min) * i) / 10000) },
    { weight: 1, arbitrary: fc.constantFrom(min, max, 0) },
    { weight: 1, arbitrary: fc.double({ min, max, noNaN: true, noDefaultInfinity: true }) },
  );

const frameArb: fc.Arbitrary<MotionFrame> = fc.record({
  seq: fc.nat(40),
  t: span(0, 60000),
  alpha: span(0, 360),
  beta: span(-180, 180),
  gamma: span(-90, 90),
  ax: span(-80, 80),
  ay: span(-80, 80),
  az: span(-80, 80),
  // Not always a unit vector: the screen cannot trust what arrives.
  up: fc.tuple(span(-1.5, 1.5), span(-1.5, 1.5), span(-1.5, 1.5)),
});

const tuningArb: fc.Arbitrary<Tuning> = fc.record({
  steerMaxDeg: span(1, 90),
  steerDeadDeg: span(0, 20),
  pointYawDeg: span(1, 60),
  pointPitchDeg: span(1, 40),
  smoothing: span(0, 1),
  shakeThreshold: span(1, 40),
});

const helloArb: fc.Arbitrary<Message> = fc.record({
  k: fc.constant('hello' as const),
  v: fc.constant(1 as const),
  caps: fc.record({ vibrate: fc.boolean(), motion: fc.boolean() }),
});

const phoneMessageArb: fc.Arbitrary<Message> = fc.oneof(
  { weight: 3, arbitrary: helloArb },
  { weight: 8, arbitrary: frameArb.map((frame): Message => ({ k: 'motion', frame })) },
  {
    weight: 8,
    arbitrary: fc.record({
      k: fc.constant('zone' as const),
      id: fc.constantFrom(...ZONE_IDS, 'nobody'),
      phase: fc.constantFrom('down' as const, 'up' as const, 'tap' as const),
      t: span(0, 60000),
    }),
  },
  { weight: 2, arbitrary: span(0, 60000).map((t): Message => ({ k: 'pong', t })) },
  // Kinds only the screen sends. A phone that sends them must be ignored.
  { weight: 1, arbitrary: fc.constantFrom<Message>({ k: 'ping', t: 1 }, { k: 'bye' }, { k: 'vibrate', pattern: 5 }) },
);

const textArb: fc.Arbitrary<string> = fc.oneof(
  { weight: 12, arbitrary: phoneMessageArb.map(encode) },
  // A valid message cut short or with a field knocked out.
  { weight: 2, arbitrary: fc.tuple(phoneMessageArb.map(encode), fc.nat(60)).map(([s, cut]) => s.slice(0, cut)) },
  { weight: 1, arbitrary: fc.constantFrom('{"k":"hello","v":2,"caps":{"vibrate":true,"motion":true}}', '{"k":"motion","frame":{}}', 'null', '[]') },
  { weight: 2, arbitrary: fc.string() },
);

const patchArb: fc.Arbitrary<DisplayPatch> = fc.dictionary(
  fc.constantFrom(...READ_IDS, 'other'),
  fc.oneof(fc.integer({ min: 0, max: 3 }), fc.constantFrom('', 'x', 'y')),
  { maxKeys: 3 },
);

const junk = <T>(value: unknown): T => value as T;

const inputArb: fc.Arbitrary<SessionInput> = fc.oneof(
  { weight: 3, arbitrary: fc.constant<SessionInput>({ type: 'opened' }) },
  { weight: 30, arbitrary: textArb.map((data): SessionInput => ({ type: 'text', data })) },
  { weight: 2, arbitrary: fc.constant<SessionInput>({ type: 'dropped' }) },
  { weight: 1, arbitrary: fc.constant<SessionInput>({ type: 'gave-up' }) },
  { weight: 3, arbitrary: fc.constant<SessionInput>({ type: 'tick' }) },
  { weight: 2, arbitrary: layoutArb.map((layout): SessionInput => ({ type: 'layout', layout })) },
  { weight: 1, arbitrary: fc.constantFrom<SessionInput>({ type: 'layout', layout: junk(null) }, { type: 'layout', layout: junk({ zones: 3 }) }) },
  { weight: 4, arbitrary: patchArb.map((patch): SessionInput => ({ type: 'display', patch })) },
  { weight: 1, arbitrary: fc.constantFrom<SessionInput>({ type: 'display', patch: junk(null) }, { type: 'display', patch: junk({ r1: Number.NaN, r2: {} }) }) },
  {
    weight: 3,
    arbitrary: fc
      .oneof(fc.integer({ min: 0, max: 500 }), fc.array(fc.integer({ min: 0, max: 500 }), { maxLength: 4 }))
      .map((pattern): SessionInput => ({ type: 'vibrate', pattern })),
  },
  { weight: 1, arbitrary: fc.constantFrom<SessionInput>({ type: 'vibrate', pattern: -1 }, { type: 'vibrate', pattern: Number.NaN }, { type: 'vibrate', pattern: junk('long') }) },
  { weight: 2, arbitrary: fc.constant<SessionInput>({ type: 'recenter' }) },
  { weight: 1, arbitrary: frameArb.map((frame): SessionInput => ({ type: 'recenter', frame })) },
);

const closeInput: SessionInput = { type: 'close' };

/**
 * Half the scripts start with a phone saying hello, so the interesting states are reached.
 * `size: 'max'` spreads the lengths evenly up to 60; the default keeps most arrays under 10.
 */
const scriptArb: fc.Arbitrary<SessionInput[]> = fc
  .tuple(fc.boolean(), helloArb, fc.array(inputArb, { maxLength: 60, size: 'max' }))
  .map(([greet, hello, rest]): SessionInput[] =>
    greet ? [{ type: 'opened' }, { type: 'text', data: encode(hello) }, ...rest] : rest,
  );

interface Step {
  input: SessionInput;
  before: SessionState;
  after: SessionState;
  effects: SessionEffect[];
}

function play(layout: PadLayout, tuning: Tuning, inputs: SessionInput[]): Step[] {
  const clean = checkLayout(layout);
  if (!clean) throw new Error('the layout arbitrary made a bad layout');
  let state = createSession({ app: 'Prop', layout: clean, tuning });
  const steps: Step[] = [];
  inputs.forEach((input, index) => {
    const [after, effects] = sessionStep(state, input, index * 500);
    steps.push({ input, before: state, after, effects });
    state = after;
  });
  return steps;
}

const RUNS = { numRuns: 300 };

describe('kit-screen session properties', () => {
  // Property 1 (kit-screen 4.10, 7.10): for any inputs, with text that is arbitrary, valid or
  // corrupted, sessionStep never throws and every message it sends is one the protocol reads.
  it('Property 1: the session never throws', () => {
    fc.assert(
      fc.property(layoutArb, tuningArb, scriptArb, fc.boolean(), (layout, tuning, script, close) => {
        const steps = play(layout, tuning, close ? [...script, closeInput, ...script] : script);
        for (const { effects } of steps) {
          for (const effect of effects) {
            if (effect.type !== 'send') continue;
            const back = decode(encode(effect.msg));
            expect(back.ok).toBe(true);
            if (back.ok) expect(back.msg).toEqual(effect.msg);
          }
        }
      }),
      RUNS,
    );
  });

  // Property 2 (kit-screen 5.6): every tilt has steer and pitch in -1..1, every point has
  // x and y in 0..1, every shake has strength in 0..1.
  it('Property 2: ranges', () => {
    fc.assert(
      fc.property(layoutArb, tuningArb, scriptArb, (layout, tuning, script) => {
        for (const { effects } of play(layout, tuning, script)) {
          for (const effect of effects) {
            if (effect.type !== 'emit') continue;
            if (effect.event === 'tilt') {
              expect(Math.abs(effect.payload.steer)).toBeLessThanOrEqual(1);
              expect(Math.abs(effect.payload.pitch)).toBeLessThanOrEqual(1);
            } else if (effect.event === 'point') {
              for (const v of [effect.payload.x, effect.payload.y]) {
                expect(v).toBeGreaterThanOrEqual(0);
                expect(v).toBeLessThanOrEqual(1);
              }
            } else if (effect.event === 'shake') {
              expect(effect.payload.strength).toBeGreaterThanOrEqual(0);
              expect(effect.payload.strength).toBeLessThanOrEqual(1);
            }
          }
        }
      }),
      RUNS,
    );
  });

  // Property 3 (kit-screen 5.3, 5.4): no tilt, point or shake event is emitted unless the
  // layout current at that step names it.
  it('Property 3: only named gestures', () => {
    fc.assert(
      fc.property(layoutArb, tuningArb, scriptArb, (layout, tuning, script) => {
        for (const { before, effects } of play(layout, tuning, script)) {
          for (const effect of effects) {
            if (effect.type !== 'emit') continue;
            if (effect.event === 'tilt' || effect.event === 'point' || effect.event === 'shake') {
              expect(before.layout.gestures).toContain(effect.event);
            }
          }
        }
      }),
      RUNS,
    );
  });

  // Property 4 (kit-screen 5.1, 5.2): on one greeted channel, for frames with any seq values,
  // the seq of the emitted raw events rises strictly and each emitted frame is one that was sent.
  it('Property 4: frames are never replayed', () => {
    fc.assert(
      fc.property(layoutArb, fc.array(fc.oneof({ weight: 5, arbitrary: frameArb }, { weight: 1, arbitrary: fc.string() }), { maxLength: 60 }), (layout, items) => {
        const hello: SessionInput = { type: 'text', data: encode({ k: 'hello', v: 1, caps: { vibrate: false, motion: true } }) };
        const inputs = items.map((item): SessionInput => ({ type: 'text', data: typeof item === 'string' ? item : encode({ k: 'motion', frame: item }) }));
        const sent = items.filter((item): item is MotionFrame => typeof item !== 'string');
        // JSON has no -0, so a frame is compared in the form it has after the wire.
        const arrived = sent.map((frame) => JSON.parse(JSON.stringify(frame)) as MotionFrame);
        let last = -1;
        let accepted = 0;
        for (const { effects } of play(layout, DEFAULT_TUNING, [{ type: 'opened' }, hello, ...inputs])) {
          for (const effect of effects) {
            if (effect.type !== 'emit' || effect.event !== 'raw') continue;
            expect(effect.payload.seq).toBeGreaterThan(last);
            last = effect.payload.seq;
            accepted++;
            expect(arrived).toContainEqual(effect.payload);
          }
        }
        // Exactly the frames that set a new highest seq get through.
        let high = -1;
        const expected = sent.filter((frame) => (frame.seq > high ? ((high = frame.seq), true) : false)).length;
        expect(accepted).toBe(expected);
      }),
      RUNS,
    );
  });

  // Property 5 (kit-screen 6.1 to 6.4): for each zone id, down and up alternate starting with
  // down; tap comes only from tap zones and down/up only from hold zones of the layout current
  // at that step; and right after dropped, layout or close no zone is held.
  it('Property 5: zones alternate and are released', () => {
    fc.assert(
      fc.property(layoutArb, scriptArb, fc.boolean(), (layout, script, close) => {
        const down = new Set<string>();
        for (const { input, before, after, effects } of play(layout, DEFAULT_TUNING, close ? [...script, closeInput] : script)) {
          for (const effect of effects) {
            if (effect.type !== 'emit' || effect.event !== 'zone') continue;
            const { id, phase } = effect.payload;
            const spec = before.layout.zones.find((zone) => zone.id === id);
            expect(spec).toBeDefined();
            if (phase === 'tap') {
              expect(spec?.mode).toBe('tap');
            } else {
              expect(spec?.mode).toBe('hold');
              expect(down.has(id)).toBe(phase === 'up');
              if (phase === 'down') down.add(id);
              else down.delete(id);
            }
          }
          expect([...after.held].sort()).toEqual([...down].sort());
          const letsGo = input.type === 'dropped' || input.type === 'close' || (input.type === 'layout' && checkLayout(input.layout) !== null);
          if (letsGo) expect(after.held).toEqual([]);
        }
      }),
      RUNS,
    );
  });

  // Property 6, session half (kit-screen 7.8, 7.9): no step after a close step returns an effect.
  it('Property 6: silence after close', () => {
    fc.assert(
      fc.property(layoutArb, scriptArb, scriptArb, (layout, beforeClose, afterClose) => {
        const steps = play(layout, DEFAULT_TUNING, [...beforeClose, closeInput, ...afterClose, closeInput]);
        const tail = steps.slice(beforeClose.length + 1);
        for (const { effects, before, after } of tail) {
          expect(effects).toEqual([]);
          expect(after).toBe(before);
        }
        expect(padStatus(steps[steps.length - 1]?.after ?? steps[0]!.after)).toBe('closed');
      }),
      RUNS,
    );
  });

  // Property 7 (kit-screen 4.5 to 4.7, 4.9): two status events in a row never carry the same
  // value, and each equals padStatus(state) after that step.
  it('Property 7: status changes are real', () => {
    fc.assert(
      fc.property(layoutArb, scriptArb, fc.boolean(), (layout, script, close) => {
        let last: PadStatus | null = null;
        for (const { after, effects } of play(layout, DEFAULT_TUNING, close ? [...script, closeInput] : script)) {
          const statuses = effects.flatMap((effect) => (effect.type === 'emit' && effect.event === 'status' ? [effect.payload] : []));
          expect(statuses.length).toBeLessThanOrEqual(1);
          for (const status of statuses) {
            expect(status).not.toBe(last);
            expect(status).toBe(padStatus(after));
            last = status;
          }
          // And the other way round: what Pad.status reads is what the last event said.
          if (last !== null) expect(padStatus(after)).toBe(last);
        }
      }),
      RUNS,
    );
  });

  // Property 8 (kit-screen 7.6, 7.7): a vibrate message is sent only while greeted and only
  // if the latest hello said the phone can vibrate. The test keeps its own count of both.
  it('Property 8: vibrate respects the cap', () => {
    fc.assert(
      fc.property(layoutArb, scriptArb, (layout, script) => {
        let linked = false;
        let canBuzz = false;
        for (const { input, effects } of play(layout, DEFAULT_TUNING, script)) {
          const buzzes = effects.filter((effect) => effect.type === 'send' && effect.msg.k === 'vibrate');
          if (input.type === 'vibrate') {
            const p = input.pattern;
            const ok = (n: unknown): boolean => typeof n === 'number' && Number.isFinite(n) && n >= 0;
            const valid = Array.isArray(p) ? p.every(ok) : ok(p);
            expect(buzzes.length).toBe(canBuzz && valid ? 1 : 0);
          } else {
            expect(buzzes.length).toBe(0);
          }
          if (input.type === 'opened') {
            linked = true;
            canBuzz = false;
          } else if (input.type === 'dropped') {
            linked = false;
            canBuzz = false;
          } else if (input.type === 'text' && linked) {
            const result = decode(input.data);
            if (result.ok && result.msg.k === 'hello') canBuzz = result.msg.caps.vibrate;
          }
        }
      }),
      RUNS,
    );
  });

  // Property 9 (kit-screen 7.5, 4.1): while greeted, replaying the sent patches in order gives
  // the same values as merging the inputs, no sent entry repeats the value already sent, and
  // a phone that says hello again is sent the merged values in one message.
  it('Property 9: display is remembered and minimal', () => {
    fc.assert(
      fc.property(layoutArb, fc.array(patchArb, { maxLength: 30 }), (layout, patches) => {
        const hello: SessionInput = { type: 'text', data: encode({ k: 'hello', v: 1, caps: { vibrate: false, motion: true } }) };
        const inputs = patches.map((patch): SessionInput => ({ type: 'display', patch }));
        const steps = play(layout, DEFAULT_TUNING, [{ type: 'opened' }, hello, ...inputs, { type: 'dropped' }, { type: 'opened' }, hello]);

        const merged: DisplayPatch = {};
        for (const patch of patches) Object.assign(merged, patch);

        const replayed: DisplayPatch = {};
        for (const { effects } of steps.slice(2, 2 + inputs.length)) {
          for (const effect of effects) {
            expect(effect.type).toBe('send');
            if (effect.type !== 'send' || effect.msg.k !== 'display') continue;
            expect(Object.keys(effect.msg.patch).length).toBeGreaterThan(0);
            for (const [id, value] of Object.entries(effect.msg.patch)) {
              expect(Object.hasOwn(replayed, id) && replayed[id] === value).toBe(false);
              replayed[id] = value;
            }
          }
        }
        expect(replayed).toEqual(merged);

        const again = steps[steps.length - 1]?.effects.flatMap((effect) => (effect.type === 'send' && effect.msg.k === 'display' ? [effect.msg.patch] : []));
        expect(again).toEqual(Object.keys(merged).length > 0 ? [merged] : []);
      }),
      RUNS,
    );
  });
});
