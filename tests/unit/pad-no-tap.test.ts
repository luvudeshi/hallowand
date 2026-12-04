import { describe, expect, it } from 'vitest';
import { zoneKit as kit } from '../../kit/src/pad/kit-adapter';
import {
  initialModel,
  reduce,
  screenOf,
  showsMotionNotice,
  type PadEffect,
  type PadEvent,
  type PadModel,
} from '../../kit/src/pad/reducer';
import { CLICKER_LAYOUT, LAST_RIDE_LAYOUT } from '../../kit/src/pad/sample-layouts';
import { PROTOCOL_VERSION } from '../../kit/src/protocol';
import type { PadLayout } from '../../kit/src/types';

// Motion on by default. Spec: .kiro/specs/kit-pad/ (requirement 13).

const NO_INSETS = { top: 0, right: 0, bottom: 0, left: 0 };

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

const start = (needsTap?: boolean, room: string | null = 'ABCDE'): PadEvent => ({
  type: 'start',
  room,
  canVibrate: true,
  viewport: { w: 844, h: 390 },
  insets: NO_INSETS,
  ...(needsTap === undefined ? {} : { needsTap }),
});
const welcome = (layout: PadLayout): PadEvent => ({
  type: 'message',
  msg: { k: 'welcome', v: PROTOCOL_VERSION, app: 'App', layout },
});
const sends = (effects: PadEffect[]) => effects.flatMap((e) => (e.type === 'send' ? [e.msg] : []));

describe('no tap where no permission is needed (kit-pad 13.1)', () => {
  it('skips the tap screen and treats motion as granted from the start', () => {
    const { model, effects } = run([start(false)]);
    expect(model.tapped).toBe(true);
    expect(model.motion).toBe('granted');
    expect(screenOf(model)).toBe('wait');
    expect(effects).toEqual([{ type: 'wake-lock' }, { type: 'join', room: 'ABCDE', delayMs: 0, retry: false }]);
  });

  it('says hello the moment the link opens, with no tap and no permission answer', () => {
    const { model, effects } = run([start(false), { type: 'joined' }]);
    expect(sends(effects)).toEqual([{ k: 'hello', v: PROTOCOL_VERSION, caps: { vibrate: true, motion: true } }]);
    expect(model.helloSent).toBe(true);
  });

  it('goes straight to the pad and switches the sensors on when the layout asks', () => {
    const { model, effects } = run([start(false), { type: 'joined' }, welcome(LAST_RIDE_LAYOUT)]);
    expect(screenOf(model)).toBe('pad');
    expect(effects).toContainEqual({ type: 'sensors', on: true });
    const clicker = run([start(false), { type: 'joined' }, welcome(CLICKER_LAYOUT)]);
    expect(clicker.effects).toContainEqual({ type: 'sensors', on: true });
  });

  it('never shows the tap screen on the way in, with or without a code in the address', () => {
    const screens: string[] = [];
    let model = initialModel();
    for (const event of [start(false, null), { type: 'code', input: 'abcde' } as PadEvent, { type: 'joined' } as PadEvent, welcome(LAST_RIDE_LAYOUT)]) {
      [model] = reduce(model, event, kit);
      screens.push(screenOf(model));
    }
    expect(screens).toEqual(['code', 'wait', 'wait', 'pad']);
  });

  it('asks for the wake lock once, and a stray tap changes nothing', () => {
    const first = run([start(false, null)]);
    expect(first.effects).toEqual([{ type: 'wake-lock' }]);
    const again = run([start(false, null), { type: 'tap' }, { type: 'permission', result: 'denied' }], first.model);
    expect(again.effects).toEqual([]);
    expect(again.model.motion).toBe('granted');
  });

  it('falls back to taps when no motion arrives (kit-pad 13.5)', () => {
    const playing = run([start(false), { type: 'joined' }, welcome(LAST_RIDE_LAYOUT)]).model;
    const { model, effects } = run([{ type: 'motion-unavailable' }], playing);
    expect(model.motion).toBe('unavailable');
    expect(showsMotionNotice(model)).toBe(true);
    expect(model.plan?.notice).not.toBeNull();
    expect(effects).toEqual([{ type: 'sensors', on: false }]);
  });
});

describe('the one tap where permission is needed (kit-pad 13.2, 13.3)', () => {
  it.each([[true], [undefined]])('keeps the tap screen when needsTap is %s', (needsTap) => {
    const { model, effects } = run([start(needsTap), { type: 'joined' }]);
    expect(model.tapped).toBe(false);
    expect(model.motion).toBe('unknown');
    expect(screenOf(model)).toBe('tap');
    expect(sends(effects)).toEqual([]);
    expect(effects).not.toContainEqual({ type: 'wake-lock' });
  });

  it('sends the same hello after the tap as the no-tap path does (kit-pad 13.4)', () => {
    const tapped = run([start(true), { type: 'joined' }, { type: 'tap' }, { type: 'permission', result: 'granted' }]);
    const free = run([start(false), { type: 'joined' }]);
    expect(sends(tapped.effects)).toEqual(sends(free.effects));
    expect(sends(free.effects)).toHaveLength(1);
  });
});
