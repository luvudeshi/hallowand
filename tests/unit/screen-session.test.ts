import { describe, expect, it } from 'vitest';
import { encode, type Message, type ScreenMessage } from '../../kit/src/protocol';
import { DEFAULT_TUNING, type MotionFrame, type PadLayout } from '../../kit/src/types';
import {
  MAX_UNANSWERED,
  checkLayout,
  createSession,
  padStatus,
  sessionStep,
  wire,
  type SessionEffect,
  type SessionInput,
  type SessionState,
} from '../../kit/src/screen/session';
import { CLICKER_LAYOUT, RIDE_LAYOUT, frameAt } from '../../kit/src/screen/testing';

const HELLO: Message = { k: 'hello', v: 1, caps: { vibrate: true, motion: true } };
const text = (msg: Message): SessionInput => ({ type: 'text', data: encode(msg) });
const motion = (frame: MotionFrame): SessionInput => text({ k: 'motion', frame });
const zone = (id: string, phase: 'down' | 'up' | 'tap', t: number): SessionInput => text({ k: 'zone', id, phase, t });

function fresh(layout: PadLayout = RIDE_LAYOUT): SessionState {
  return createSession({ app: 'Test', layout, tuning: { ...DEFAULT_TUNING, smoothing: 0 } });
}

function run(state: SessionState, inputs: SessionInput[], now = 0): [SessionState, SessionEffect[]] {
  const all: SessionEffect[] = [];
  let current = state;
  for (const input of inputs) {
    const [next, effects] = sessionStep(current, input, now);
    current = next;
    all.push(...effects);
  }
  return [current, all];
}

/** A session with a phone that has said hello. */
function greeted(layout: PadLayout = RIDE_LAYOUT, hello: Message = HELLO): SessionState {
  return run(fresh(layout), [{ type: 'opened' }, text(hello)])[0];
}

const sends = (effects: SessionEffect[]): ScreenMessage[] =>
  effects.flatMap((effect) => (effect.type === 'send' ? [effect.msg] : []));
const emits = (effects: SessionEffect[], event: string): unknown[] =>
  effects.flatMap((effect) => (effect.type === 'emit' && effect.event === event ? [effect.payload] : []));

describe('session: hello', () => {
  it('answers hello with welcome, reports greeted and becomes connected', () => {
    const [state, effects] = run(fresh(), [{ type: 'opened' }, text(HELLO)]);
    expect(effects).toEqual([
      { type: 'send', msg: { k: 'welcome', v: 1, app: 'Test', layout: RIDE_LAYOUT } },
      { type: 'greeted' },
      { type: 'emit', event: 'status', payload: 'connected' },
    ]);
    expect(state.status).toBe('connected');
    expect(padStatus(state)).toBe('connected');
    expect(state.caps).toEqual({ vibrate: true, motion: true });
  });

  it('ignores everything before a channel is open, and everything but hello before hello', () => {
    expect(run(fresh(), [text(HELLO), motion(frameAt(0))])[1]).toEqual([]);
    const [state, effects] = run(fresh(), [{ type: 'opened' }, motion(frameAt(0)), zone('gas', 'down', 1), { type: 'tick' }]);
    expect(effects).toEqual([]);
    expect(state.greeted).toBe(false);
  });

  it('says bye to a hello with another protocol version', () => {
    const data = JSON.stringify({ k: 'hello', v: 2, caps: { vibrate: true, motion: true } });
    const [state, effects] = run(fresh(), [{ type: 'opened' }, { type: 'text', data }]);
    expect(effects).toEqual([{ type: 'send', msg: { k: 'bye', reason: 'wrong-version' } }]);
    expect(state.greeted).toBe(false);
  });

  it('reads as reconnecting from outside until the first hello', () => {
    expect(padStatus(fresh())).toBe('reconnecting');
  });

  it('never throws on text that is not a message', () => {
    const junk = ['', 'x', '{}', '[]', 'null', '{"k":"motion"}', '{"k":"zone","id":3}', '{"k":"welcome","v":1}'];
    const [state, effects] = run(greeted(), junk.map((data): SessionInput => ({ type: 'text', data })));
    expect(effects).toEqual([]);
    expect(state.status).toBe('connected');
  });
});

describe('session: motion', () => {
  it('emits raw, then the gestures the layout names', () => {
    const frame = frameAt(0, { up: [1, 0, 0] });
    const [, effects] = run(greeted(), [motion(frame)]);
    expect(effects).toEqual([
      { type: 'emit', event: 'raw', payload: frame },
      { type: 'emit', event: 'tilt', payload: { steer: 0, pitch: 0, t: 0 } },
    ]);
  });

  it('drops frames whose seq is not above the last one accepted', () => {
    const [, effects] = run(greeted(), [0, 2, 1, 2, 3].map((seq) => motion(frameAt(seq))));
    expect(emits(effects, 'raw').map((frame) => (frame as MotionFrame).seq)).toEqual([0, 2, 3]);
  });

  it('a new hello starts the frame count again and calibrates again', () => {
    const RAD = Math.PI / 180;
    const wheel = (seq: number, deg: number) => frameAt(seq, { up: [Math.cos(deg * RAD), Math.sin(deg * RAD), 0] });
    const [, effects] = run(greeted(), [motion(wheel(0, 0)), motion(wheel(9, 30)), text(HELLO), motion(wheel(0, 30))]);
    const tilts = emits(effects, 'tilt') as Array<{ steer: number }>;
    expect(tilts.length).toBe(3);
    expect(tilts[1]?.steer).toBeGreaterThan(0.7);
    expect(tilts[2]?.steer).toBe(0);
  });

  it('recenter makes the latest pose neutral; before any frame it waits for the next one', () => {
    const RAD = Math.PI / 180;
    const wheel = (seq: number, deg: number) => frameAt(seq, { up: [Math.cos(deg * RAD), Math.sin(deg * RAD), 0] });
    const [, effects] = run(greeted(), [
      { type: 'recenter' },
      motion(wheel(0, 20)),
      motion(wheel(1, 50)),
      { type: 'recenter' },
      motion(wheel(2, 50)),
      { type: 'recenter', frame: wheel(0, 0) },
      motion(wheel(3, 50)),
    ]);
    const steers = (emits(effects, 'tilt') as Array<{ steer: number }>).map((tilt) => tilt.steer);
    expect(steers[0]).toBe(0);
    expect(steers[1]).toBeGreaterThan(0.7);
    expect(steers[2]).toBe(0);
    expect(steers[3]).toBe(1);
  });
});

describe('session: zones', () => {
  it('passes on tap for tap zones and down/up for hold zones, with the phone time', () => {
    const [state, effects] = run(greeted(CLICKER_LAYOUT), [
      zone('next', 'tap', 5),
      zone('spotlight', 'down', 6),
      zone('ink', 'down', 7),
      zone('spotlight', 'up', 8),
    ]);
    expect(emits(effects, 'zone')).toEqual([
      { id: 'next', phase: 'tap', t: 5 },
      { id: 'spotlight', phase: 'down', t: 6 },
      { id: 'ink', phase: 'down', t: 7 },
      { id: 'spotlight', phase: 'up', t: 8 },
    ]);
    expect(state.held).toEqual(['ink']);
  });

  it('drops phases that do not fit the zone, repeats, and ids the layout does not have', () => {
    const [, effects] = run(greeted(CLICKER_LAYOUT), [
      zone('next', 'down', 1),
      zone('next', 'up', 2),
      zone('spotlight', 'tap', 3),
      zone('spotlight', 'up', 4),
      zone('spotlight', 'down', 5),
      zone('spotlight', 'down', 6),
      zone('ghost', 'tap', 7),
    ]);
    expect(emits(effects, 'zone')).toEqual([{ id: 'spotlight', phase: 'down', t: 5 }]);
  });

  it('lets go of held zones when the channel drops, at the last phone time seen', () => {
    const [state, effects] = run(greeted(), [zone('gas', 'down', 10), zone('brake', 'down', 12), motion(frameAt(3)), { type: 'dropped' }]);
    expect(emits(effects, 'zone').slice(2)).toEqual([
      { id: 'gas', phase: 'up', t: 48 },
      { id: 'brake', phase: 'up', t: 48 },
    ]);
    expect(state.held).toEqual([]);
  });
});

describe('session: status', () => {
  it('goes connected, reconnecting, closed, and back to connected on a new hello', () => {
    const [state, effects] = run(fresh(), [
      { type: 'opened' },
      text(HELLO),
      { type: 'dropped' },
      { type: 'dropped' },
      { type: 'gave-up' },
      { type: 'gave-up' },
      { type: 'opened' },
      text(HELLO),
    ]);
    expect(emits(effects, 'status')).toEqual(['connected', 'reconnecting', 'closed', 'connected']);
    expect(state.status).toBe('connected');
  });

  it('gave-up means nothing unless reconnecting', () => {
    expect(run(fresh(), [{ type: 'gave-up' }])[1]).toEqual([]);
    expect(run(greeted(), [{ type: 'gave-up' }])[1]).toEqual([]);
  });

  it('a second channel opening replaces the first', () => {
    const [state, effects] = run(greeted(), [zone('gas', 'down', 1), { type: 'opened' }]);
    expect(emits(effects, 'zone')).toEqual([
      { id: 'gas', phase: 'down', t: 1 },
      { id: 'gas', phase: 'up', t: 1 },
    ]);
    expect(emits(effects, 'status')).toEqual(['reconnecting']);
    expect(state.linked).toBe(true);
    expect(state.greeted).toBe(false);
  });
});

describe('session: liveness', () => {
  it('sends a ping with the screen time on every tick', () => {
    const [, effects] = sessionStep(greeted(), { type: 'tick' }, 1234);
    expect(effects).toEqual([{ type: 'send', msg: { k: 'ping', t: 1234 } }]);
  });

  it('hangs up after three pings in a row with no answer, once the phone has ponged', () => {
    const pong = text({ k: 'pong', t: 0 });
    const ticks = Array.from({ length: MAX_UNANSWERED }, (): SessionInput => ({ type: 'tick' }));
    const [state, effects] = run(greeted(), [{ type: 'tick' }, pong, ...ticks]);
    expect(effects.every((effect) => effect.type === 'send')).toBe(true);
    expect(sessionStep(state, { type: 'tick' }, 0)[1]).toEqual([{ type: 'hangup' }]);
  });

  it('anything heard from the phone counts as an answer', () => {
    const pong = text({ k: 'pong', t: 0 });
    const [state] = run(greeted(), [{ type: 'tick' }, pong, { type: 'tick' }, { type: 'tick' }, { type: 'tick' }, motion(frameAt(0))]);
    expect(sessionStep(state, { type: 'tick' }, 0)[1]).toEqual([{ type: 'send', msg: { k: 'ping', t: 0 } }]);
  });

  it('does not hang up on a phone that never ponged', () => {
    const ticks = Array.from({ length: 10 }, (): SessionInput => ({ type: 'tick' }));
    const [, effects] = run(greeted(), ticks);
    expect(effects.some((effect) => effect.type === 'hangup')).toBe(false);
  });
});

describe('session: pad calls', () => {
  it('display sends only changed values and remembers them for a phone that comes back', () => {
    const [state, effects] = run(greeted(), [
      { type: 'display', patch: { speed: 10, status: 'Go' } },
      { type: 'display', patch: { speed: 10, status: 'Stop' } },
      { type: 'display', patch: { speed: 10 } },
    ]);
    expect(sends(effects)).toEqual([
      { k: 'display', patch: { speed: 10, status: 'Go' } },
      { k: 'display', patch: { status: 'Stop' } },
    ]);
    const [, again] = run(state, [{ type: 'dropped' }, { type: 'display', patch: { lanterns: 2 } }, { type: 'opened' }, text(HELLO)]);
    expect(sends(again)).toEqual([
      { k: 'welcome', v: 1, app: 'Test', layout: RIDE_LAYOUT },
      { k: 'display', patch: { speed: 10, status: 'Stop', lanterns: 2 } },
    ]);
  });

  it('display leaves out values the protocol cannot carry', () => {
    const patch = { speed: Number.NaN, status: 'ok', bad: null } as unknown as Record<string, string | number>;
    const [, effects] = run(greeted(), [{ type: 'display', patch }]);
    expect(sends(effects)).toEqual([{ k: 'display', patch: { status: 'ok' } }]);
  });

  it('layout sends the new layout, lets go of held zones and forgets read-outs that are gone', () => {
    const [state, effects] = run(greeted(), [
      { type: 'display', patch: { speed: 3, status: 'Go' } },
      zone('gas', 'down', 4),
      { type: 'layout', layout: { ...CLICKER_LAYOUT, display: [{ id: 'status', kind: 'text' }] } },
    ]);
    expect(emits(effects, 'zone')).toEqual([
      { id: 'gas', phase: 'down', t: 4 },
      { id: 'gas', phase: 'up', t: 4 },
    ]);
    expect(sends(effects).slice(1)).toEqual([
      { k: 'layout', layout: { ...CLICKER_LAYOUT, display: [{ id: 'status', kind: 'text' }] } },
      { k: 'display', patch: { status: 'Go' } },
    ]);
    expect(state.layout.orientation).toBe('portrait');
    expect(state.pipeline.calibrated).toBe(false);
  });

  it('layout ignores a layout the phone could not read, and is kept for later when no phone is there', () => {
    const bad = { orientation: 'landscape', gestures: ['wave'], zones: [] } as unknown as PadLayout;
    const [same, none] = run(greeted(), [{ type: 'layout', layout: bad }]);
    expect(none).toEqual([]);
    expect(same.layout).toEqual(RIDE_LAYOUT);

    const [later, effects] = run(fresh(), [{ type: 'layout', layout: CLICKER_LAYOUT }, { type: 'opened' }, text(HELLO)]);
    expect(sends(effects)).toEqual([{ k: 'welcome', v: 1, app: 'Test', layout: CLICKER_LAYOUT }]);
    expect(later.layout).toEqual(CLICKER_LAYOUT);
  });

  it('vibrate is sent only to a greeted phone that said it can vibrate', () => {
    const can = greeted();
    expect(sends(run(can, [{ type: 'vibrate', pattern: [10, 20] }])[1])).toEqual([{ k: 'vibrate', pattern: [10, 20] }]);
    expect(run(can, [{ type: 'vibrate', pattern: -5 }, { type: 'vibrate', pattern: [1, Number.NaN] }])[1]).toEqual([]);
    const cannot = greeted(RIDE_LAYOUT, { k: 'hello', v: 1, caps: { vibrate: false, motion: true } });
    expect(run(cannot, [{ type: 'vibrate', pattern: 30 }])[1]).toEqual([]);
    expect(run(fresh(), [{ type: 'vibrate', pattern: 30 }])[1]).toEqual([]);
    expect(run(can, [{ type: 'dropped' }, { type: 'vibrate', pattern: 30 }])[1].filter((e) => e.type === 'send')).toEqual([]);
  });

  it('close lets go of zones, says bye, hangs up, reports closed, and then stays silent', () => {
    const [state, effects] = run(greeted(), [zone('gas', 'down', 9), { type: 'close' }]);
    expect(effects.slice(1)).toEqual([
      { type: 'emit', event: 'zone', payload: { id: 'gas', phase: 'up', t: 9 } },
      { type: 'send', msg: { k: 'bye' } },
      { type: 'hangup' },
      { type: 'emit', event: 'status', payload: 'closed' },
    ]);
    expect(padStatus(state)).toBe('closed');
    const after: SessionInput[] = [{ type: 'opened' }, text(HELLO), motion(frameAt(0)), { type: 'tick' }, { type: 'close' }];
    const [end, silence] = run(state, after);
    expect(silence).toEqual([]);
    expect(end).toBe(state);
  });

  it('close after giving up does not report closed twice', () => {
    const [, effects] = run(greeted(), [{ type: 'dropped' }, { type: 'gave-up' }, { type: 'close' }]);
    expect(emits(effects, 'status')).toEqual(['reconnecting', 'closed']);
  });
});

describe('session: helpers', () => {
  it('checkLayout gives a clean copy and drops what the contract does not name', () => {
    const noisy = { ...RIDE_LAYOUT, extra: 1 } as PadLayout;
    const clean = checkLayout(noisy);
    expect(clean).toEqual(RIDE_LAYOUT);
    expect(clean).not.toBe(noisy);
    expect(checkLayout(null)).toBeNull();
    expect(checkLayout({ orientation: 'portrait' })).toBeNull();
    const loop: Record<string, unknown> = {};
    loop.self = loop;
    expect(checkLayout(loop)).toBeNull();
  });

  it('wire gives the text the protocol decodes', () => {
    expect(JSON.parse(wire({ k: 'ping', t: 7 }))).toEqual({ k: 'ping', t: 7 });
  });
});
