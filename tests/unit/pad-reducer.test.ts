import { describe, expect, it } from 'vitest';
import { zoneKit as kit } from '../../kit/src/pad/kit-adapter';
import {
  FIRST_JOIN_DELAYS_MS,
  RETRY_DELAYS_MS,
  initialModel,
  reduce,
  safePattern,
  screenOf,
  showsMotionNotice,
  wantsSensors,
  wantsStream,
  type PadEffect,
  type PadEvent,
  type PadModel,
} from '../../kit/src/pad/reducer';
import { CLICKER_LAYOUT, LAST_RIDE_LAYOUT } from '../../kit/src/pad/sample-layouts';
import { PROTOCOL_VERSION, type Message } from '../../kit/src/protocol';
import type { MotionFrame, PadLayout } from '../../kit/src/types';

const NO_INSETS = { top: 0, right: 0, bottom: 0, left: 0 };
const WIDE = { w: 844, h: 390 };
const TALL = { w: 390, h: 844 };

/** Run events in order. Returns the last model and every effect, in order. */
function run(events: PadEvent[], from: PadModel = initialModel()): { model: PadModel; effects: PadEffect[] } {
  let model = from;
  const effects: PadEffect[] = [];
  for (const event of events) {
    const [next, out] = reduce(model, event, kit);
    model = next;
    effects.push(...out);
  }
  return { model, effects };
}

const start = (viewport = WIDE, room: string | null = 'ABCDE', canVibrate = true): PadEvent => ({
  type: 'start',
  room,
  canVibrate,
  viewport,
  insets: NO_INSETS,
});
const message = (msg: Message): PadEvent => ({ type: 'message', msg });
const welcome = (layout: PadLayout, app = 'Last Ride'): PadEvent =>
  message({ k: 'welcome', v: PROTOCOL_VERSION, app, layout });
const frame = (seq: number, up0 = 0, t = seq * 16): MotionFrame => ({
  seq,
  t,
  alpha: 0,
  beta: 0,
  gamma: 0,
  ax: 0,
  ay: 0,
  az: 0,
  up: [up0, 0, 1],
});
const pointer = (phase: 'down' | 'move' | 'up' | 'cancel', id: number, x: number, y: number, t: number): PadEvent => ({
  type: 'pointer',
  phase,
  pointer: id,
  x,
  y,
  t,
});

/** Paired, tapped, welcomed with the given layout. */
function playing(layout: PadLayout, viewport = WIDE, permission: 'granted' | 'denied' = 'granted'): PadModel {
  return run([start(viewport), { type: 'tap' }, { type: 'permission', result: permission }, { type: 'joined' }, welcome(layout)]).model;
}

const sends = (effects: PadEffect[]) => effects.flatMap((e) => (e.type === 'send' ? [e] : []));
const zoneMessages = (effects: PadEffect[]) => sends(effects).flatMap((e) => (e.msg.k === 'zone' ? [`${e.msg.id}:${e.msg.phase}`] : []));

describe('joining (kit-pad 1.1 to 1.4)', () => {
  it('starts joining at once when the address has a code, before any tap', () => {
    const { model, effects } = run([start()]);
    expect(model.link).toBe('joining');
    expect(effects).toEqual([{ type: 'join', room: 'ABCDE', delayMs: 0, retry: false }]);
    expect(screenOf(model)).toBe('tap');
  });

  it('shows the code screen when there is no code', () => {
    const { model, effects } = run([start(WIDE, null)]);
    expect(effects).toEqual([]);
    expect(screenOf(model)).toBe('code');
  });

  it('joins a typed code, tidied', () => {
    const { model, effects } = run([start(WIDE, null), { type: 'code', input: ' abcde ' }]);
    expect(model.room).toBe('ABCDE');
    expect(effects).toEqual([{ type: 'join', room: 'ABCDE', delayMs: 0, retry: false }]);
  });

  it('says there is no such table for text that is not a code', () => {
    const { model, effects } = run([start(WIDE, null), { type: 'code', input: 'hello!' }]);
    expect(model.link).toBe('no-table');
    expect(screenOf(model)).toBe('code');
    expect(effects).toEqual([]);
  });

  it('tries the first join again before calling it a wrong code', () => {
    const fail: PadEvent = { type: 'join-failed', code: 'peer-unavailable' };
    const first = run([start(), fail]);
    expect(first.model.link).toBe('joining');
    expect(first.effects[1]).toEqual({ type: 'join', room: 'ABCDE', delayMs: FIRST_JOIN_DELAYS_MS[0], retry: true });
    const last = run([fail, fail], first.model);
    expect(last.model.link).toBe('no-table');
    expect(screenOf(last.model)).toBe('code');
  });

  it('ends in "no answer" when the first join fails for another reason', () => {
    const fail: PadEvent = { type: 'join-failed', code: 'broker-unreachable' };
    const { model } = run([start(), fail, fail, fail]);
    expect(model.link).toBe('lost');
    expect(screenOf(model)).toBe('lost');
    const unsupported = run([start(), { type: 'join-failed', code: 'unsupported' }]);
    expect(unsupported.model.link).toBe('lost');
  });

  it('starts over from "no answer" when asked', () => {
    const lost = run([start(), { type: 'join-failed', code: 'unsupported' }]).model;
    const { model, effects } = run([{ type: 'retry' }], lost);
    expect(model.link).toBe('joining');
    expect(effects).toEqual([{ type: 'join', room: 'ABCDE', delayMs: 0, retry: false }]);
  });
});

describe('the tap and hello (kit-pad 2.3, 2.4, 3.1, 3.2)', () => {
  it('asks for the wake lock on the tap, and again when the page comes back', () => {
    const tapped = run([start(), { type: 'tap' }]);
    expect(tapped.effects).toContainEqual({ type: 'wake-lock' });
    expect(run([{ type: 'visible' }], tapped.model).effects).toEqual([{ type: 'wake-lock' }]);
    expect(run([start(), { type: 'visible' }]).effects.filter((e) => e.type === 'wake-lock')).toEqual([]);
  });

  it('sends hello only when joined, tapped and answered, whatever the order', () => {
    const hello = { type: 'send', reliable: true, msg: { k: 'hello', v: PROTOCOL_VERSION, caps: { vibrate: true, motion: true } } };
    const a = run([start(), { type: 'joined' }]);
    expect(sends(a.effects)).toEqual([]);
    const b = run([{ type: 'tap' }], a.model);
    expect(sends(b.effects)).toEqual([]);
    const c = run([{ type: 'permission', result: 'granted' }], b.model);
    expect(sends(c.effects)).toEqual([hello]);

    const other = run([start(), { type: 'tap' }, { type: 'permission', result: 'granted' }, { type: 'joined' }]);
    expect(sends(other.effects)).toEqual([hello]);
    expect(screenOf(other.model)).toBe('wait');
  });

  it('reports what the phone cannot do', () => {
    const { effects } = run([start(WIDE, 'ABCDE', false), { type: 'tap' }, { type: 'permission', result: 'denied' }, { type: 'joined' }]);
    expect(sends(effects)[0]?.msg).toEqual({ k: 'hello', v: PROTOCOL_VERSION, caps: { vibrate: false, motion: false } });
  });
});

describe('welcome, layout and display (kit-pad 3.3, 6.2, 6.6, 9.2, 9.6)', () => {
  it('shows the layout on welcome and starts the sensors when it asks for a gesture', () => {
    const before = run([start(), { type: 'tap' }, { type: 'permission', result: 'granted' }, { type: 'joined' }]).model;
    const { model, effects } = run([welcome(LAST_RIDE_LAYOUT)], before);
    expect(screenOf(model)).toBe('pad');
    expect(model.app).toBe('Last Ride');
    expect(model.plan?.zones.map((z) => z.spec.id)).toEqual(['brake', 'gas']);
    expect(effects).toEqual([{ type: 'sensors', on: true }]);
  });

  it('ignores welcome, layout, display and vibrate that come too early', () => {
    const early = run([start(), { type: 'joined' }]).model;
    const { model, effects } = run(
      [
        welcome(LAST_RIDE_LAYOUT),
        message({ k: 'layout', layout: CLICKER_LAYOUT }),
        message({ k: 'display', patch: { speed: 1 } }),
        message({ k: 'vibrate', pattern: 50 }),
        message({ k: 'ping', t: 1 }),
      ],
      early,
    );
    expect(model).toEqual(early);
    expect(effects).toEqual([]);
  });

  it('ignores messages only a phone sends', () => {
    const model = playing(LAST_RIDE_LAYOUT);
    const { effects, model: after } = run(
      [
        message({ k: 'hello', v: PROTOCOL_VERSION, caps: { vibrate: true, motion: true } }),
        message({ k: 'motion', frame: frame(1) }),
        message({ k: 'zone', id: 'gas', phase: 'down', t: 1 }),
        message({ k: 'pong', t: 1 }),
      ],
      model,
    );
    expect(effects).toEqual([]);
    expect(after).toEqual(model);
  });

  it('updates read-outs, and keeps matching ones across a new layout', () => {
    const model = run([message({ k: 'display', patch: { speed: '88 mph', boost: 0.5, status: 'Rolling', ghost: 1 } })], playing(LAST_RIDE_LAYOUT)).model;
    expect(model.values).toEqual({ speed: '88 mph', boost: 0.5, status: 'Rolling' });
    const next: PadLayout = { ...LAST_RIDE_LAYOUT, display: [{ id: 'speed', kind: 'text' }, { id: 'status', kind: 'notes' }] };
    expect(run([message({ k: 'layout', layout: next })], model).model.values).toEqual({ speed: '88 mph' });
  });

  it('answers ping with pong', () => {
    const { effects } = run([message({ k: 'ping', t: 42 })], playing(CLICKER_LAYOUT, TALL));
    expect(effects).toEqual([{ type: 'send', msg: { k: 'pong', t: 42 }, reliable: true }]);
  });

  it('vibrates with a safe pattern, and not at all on a phone that cannot', () => {
    const { effects } = run([message({ k: 'vibrate', pattern: [30.4, -5, 99999] })], playing(LAST_RIDE_LAYOUT));
    expect(effects).toEqual([{ type: 'vibrate', pattern: [30, 0, 5000] }]);
    const mute = run([start(WIDE, 'ABCDE', false), { type: 'tap' }, { type: 'permission', result: 'granted' }, { type: 'joined' }, welcome(LAST_RIDE_LAYOUT)]).model;
    expect(run([message({ k: 'vibrate', pattern: 50 })], mute).effects).toEqual([]);
    expect(safePattern(40)).toEqual([40]);
    expect(safePattern(Array.from({ length: 100 }, () => 10))).toHaveLength(32);
  });
});

describe('motion (kit-pad 8.1 to 8.3)', () => {
  it('streams frames unreliably when the layout has a gesture', () => {
    const { effects } = run([{ type: 'frame', frame: frame(0) }], playing(LAST_RIDE_LAYOUT));
    expect(effects).toEqual([{ type: 'send', msg: { k: 'motion', frame: frame(0) }, reliable: false }]);
  });

  it('does not stream when the layout has no gesture, but still reads to turn a landscape layout', () => {
    const quiet: PadLayout = { ...LAST_RIDE_LAYOUT, gestures: [] };
    const model = playing(quiet);
    expect(wantsStream(model)).toBe(false);
    expect(wantsSensors(model)).toBe(true);
    expect(run([{ type: 'frame', frame: frame(0) }], model).effects).toEqual([]);
  });

  it('does not read sensors at all for a portrait layout with no gesture', () => {
    const model = playing({ ...CLICKER_LAYOUT, gestures: [] }, TALL);
    expect(wantsSensors(model)).toBe(false);
    expect(model.reading).toBe(false);
  });

  it('does not read sensors when motion was refused, and stops when it turns out to be missing', () => {
    expect(playing(LAST_RIDE_LAYOUT, WIDE, 'denied').reading).toBe(false);
    const { model, effects } = run([{ type: 'motion-unavailable' }], playing(LAST_RIDE_LAYOUT));
    expect(model.motion).toBe('unavailable');
    expect(effects).toEqual([{ type: 'sensors', on: false }]);
  });

  it('keeps a row for the no-motion line only when a gesture is asked for and motion is off (kit-pad 2.5)', () => {
    expect(playing(LAST_RIDE_LAYOUT).plan?.notice).toBeNull();
    expect(showsMotionNotice(playing(LAST_RIDE_LAYOUT))).toBe(false);

    const denied = playing(LAST_RIDE_LAYOUT, WIDE, 'denied');
    expect(showsMotionNotice(denied)).toBe(true);
    expect(denied.plan?.notice).toEqual({ x: 0, y: 44, w: 844, h: 40 });
    expect(denied.plan?.panel?.y).toBe(84);

    const tapsOnly: PadLayout = { ...LAST_RIDE_LAYOUT, gestures: [] };
    expect(playing(tapsOnly, WIDE, 'denied').plan?.notice).toBeNull();

    // Found out late: the plan is made again, and a thumb that is down stays down.
    const held = run([pointer('down', 1, 800, 200, 10)], playing(LAST_RIDE_LAYOUT)).model;
    const late = run([{ type: 'motion-unavailable' }], held);
    expect(late.model.plan?.notice).toEqual({ x: 0, y: 44, w: 844, h: 40 });
    expect(Object.keys(late.model.pointers)).toEqual(['1']);
    expect(late.effects.filter((e) => e.type === 'send')).toEqual([]);
    // A layout without gestures takes the row away again.
    expect(run([message({ k: 'layout', layout: tapsOnly })], late.model).model.plan?.notice).toBeNull();
  });

  it('stops the sensors when a layout without gestures replaces one with', () => {
    const { effects } = run([message({ k: 'layout', layout: { ...CLICKER_LAYOUT, gestures: [] } })], playing(CLICKER_LAYOUT, TALL));
    expect(effects).toEqual([{ type: 'sensors', on: false }]);
  });
});

describe('turning the stage (kit-pad 7.1, 7.3, 5.5)', () => {
  it('turns a landscape layout on a locked upright phone, and flips with the side', () => {
    const model = playing(LAST_RIDE_LAYOUT, TALL);
    expect(model.plan?.rotation).toBe(90);
    const flat = run([{ type: 'frame', frame: frame(0, -0.2) }], model).model;
    expect(flat.plan?.rotation).toBe(90);
    const flipped = run([{ type: 'frame', frame: frame(1, -0.8) }], model).model;
    expect(flipped.plan?.rotation).toBe(-90);
  });

  it('lets go of held zones when the stage flips', () => {
    const model = playing(LAST_RIDE_LAYOUT, TALL);
    // Turned 90: the stage's right edge (gas) is the viewport's bottom.
    const held = run([pointer('down', 1, 200, 800, 10)], model);
    expect(zoneMessages(held.effects)).toEqual(['gas:down']);
    const flipped = run([{ type: 'frame', frame: frame(1, -0.8, 500) }], held.model);
    expect(zoneMessages(flipped.effects)).toEqual(['gas:up']);
    expect(flipped.model.pointers).toEqual({});
  });
});

describe('zones (kit-pad 5.1 to 5.7)', () => {
  it('holds gas and brake together with two thumbs', () => {
    const { effects, model } = run(
      [pointer('down', 1, 10, 200, 0), pointer('down', 2, 830, 200, 5), pointer('up', 1, 10, 200, 400), pointer('up', 2, 830, 200, 900)],
      playing(LAST_RIDE_LAYOUT),
    );
    expect(zoneMessages(effects)).toEqual(['brake:down', 'gas:down', 'brake:up', 'gas:up']);
    expect(sends(effects).every((e) => e.reliable)).toBe(true);
    expect(model.pointers).toEqual({});
  });

  it('remembers where the finger is, for the glow', () => {
    const { model } = run([pointer('down', 7, 0, 44, 0)], playing(LAST_RIDE_LAYOUT));
    expect(model.pointers['7']).toEqual({ zone: 'brake', index: 0, x: 0, y: 0, lit: true });
  });

  it('taps next on a quick press and not on a slow one', () => {
    const model = playing(CLICKER_LAYOUT, TALL);
    expect(zoneMessages(run([pointer('down', 1, 380, 600, 0), pointer('up', 1, 380, 600, 120)], model).effects)).toEqual(['next:tap']);
    expect(zoneMessages(run([pointer('down', 1, 380, 600, 0), pointer('up', 1, 380, 600, 400)], model).effects)).toEqual([]);
  });

  it('calls a tap off when the thumb slides out, and darkens the zone', () => {
    const model = playing(CLICKER_LAYOUT, TALL);
    const slid = run([pointer('down', 1, 380, 600, 0), pointer('move', 1, 200, 600, 50)], model);
    expect(slid.model.pointers['1']?.lit).toBe(false);
    expect(zoneMessages(run([pointer('up', 1, 380, 600, 100)], slid.model).effects)).toEqual([]);
  });

  it('keeps a hold when the thumb slides out', () => {
    const model = playing(LAST_RIDE_LAYOUT);
    const slid = run([pointer('down', 1, 830, 200, 0), pointer('move', 1, 400, 200, 50)], model);
    expect(slid.model.pointers['1']?.lit).toBe(true);
    expect(zoneMessages(run([pointer('up', 1, 400, 200, 100)], slid.model).effects)).toEqual(['gas:up']);
  });

  it('ignores touches on the read-outs and the strip', () => {
    const { effects, model } = run([pointer('down', 1, 422, 200, 0), pointer('down', 2, 422, 10, 0)], playing(LAST_RIDE_LAYOUT));
    expect(effects).toEqual([]);
    expect(model.pointers).toEqual({});
  });

  it('lets go when the page is hidden or the layout is replaced', () => {
    const held = run([pointer('down', 1, 830, 200, 100)], playing(LAST_RIDE_LAYOUT)).model;
    const hidden = run([{ type: 'hidden', t: 300 }], held);
    expect(sends(hidden.effects).map((e) => e.msg)).toEqual([{ k: 'zone', id: 'gas', phase: 'up', t: 300 }]);
    const replaced = run([message({ k: 'layout', layout: CLICKER_LAYOUT })], held);
    expect(zoneMessages(replaced.effects)).toEqual(['gas:up']);
    expect(replaced.model.pointers).toEqual({});
  });

  it('does nothing with touches before welcome', () => {
    const early = run([start(), { type: 'tap' }, { type: 'permission', result: 'granted' }, { type: 'joined' }]).model;
    expect(run([pointer('down', 1, 10, 200, 0)], early).effects).toEqual([]);
  });
});

describe('dropping and coming back (kit-pad 9.5, 10.1 to 10.3, 5.6)', () => {
  it('forgets held zones without sending, and rejoins after a second', () => {
    const held = run([pointer('down', 1, 830, 200, 0)], playing(LAST_RIDE_LAYOUT)).model;
    const { model, effects } = run([{ type: 'closed' }], held);
    expect(model.link).toBe('reconnecting');
    expect(model.pointers).toEqual({});
    expect(screenOf(model)).toBe('pad');
    expect(effects).toEqual([
      { type: 'join', room: 'ABCDE', delayMs: 1000, retry: true },
      { type: 'sensors', on: false },
    ]);
  });

  it('keeps trying on the schedule, then gives up', () => {
    let model = run([{ type: 'closed' }], playing(LAST_RIDE_LAYOUT)).model;
    const delays: number[] = [];
    for (let i = 0; i < RETRY_DELAYS_MS.length; i++) {
      const step = run([{ type: 'join-failed', code: i % 2 === 0 ? 'timeout' : 'peer-unavailable' }], model);
      model = step.model;
      for (const e of step.effects) if (e.type === 'join') delays.push(e.delayMs);
    }
    expect(delays).toEqual(RETRY_DELAYS_MS.slice(1));
    expect(model.link).toBe('lost');
    expect(screenOf(model)).toBe('lost');
  });

  it('says hello again on the new channel and returns to the pad on welcome', () => {
    const dropped = run([{ type: 'closed' }, { type: 'join-failed', code: 'timeout' }], playing(LAST_RIDE_LAYOUT)).model;
    const back = run([{ type: 'joined' }], dropped);
    expect(sends(back.effects).map((e) => e.msg.k)).toEqual(['hello']);
    expect(back.model.welcomed).toBe(false);
    const again = run([welcome(LAST_RIDE_LAYOUT)], back.model);
    expect(again.model.welcomed).toBe(true);
    expect(again.effects).toContainEqual({ type: 'sensors', on: true });
  });

  it('ends on bye: hangs up, stops the sensors, and does not rejoin', () => {
    const { model, effects } = run([message({ k: 'bye', reason: 'done' })], playing(LAST_RIDE_LAYOUT));
    expect(model.link).toBe('ended');
    expect(screenOf(model)).toBe('ended');
    expect(effects).toEqual([{ type: 'hang-up' }, { type: 'sensors', on: false }]);
    expect(run([{ type: 'closed' }], model).effects).toEqual([]);
  });
});

describe('resizing (kit-pad 4.1, 5.5)', () => {
  it('plans again for the new size and lets go of held zones', () => {
    const held = run([pointer('down', 1, 830, 200, 0)], playing(LAST_RIDE_LAYOUT)).model;
    const { model, effects } = run([{ type: 'resize', viewport: TALL, insets: NO_INSETS }], held);
    expect(model.plan?.rotation).toBe(90);
    expect(zoneMessages(effects)).toEqual(['gas:up']);
  });
});
