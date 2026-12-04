import { describe, expect, it } from 'vitest';
import {
  MESSAGE_KINDS,
  NO_SEQ,
  PROTOCOL_VERSION,
  acceptMotion,
  decode,
  encode,
  type Message,
} from '../../kit/src/protocol';
import type { MotionFrame, PadLayout } from '../../kit/src/types';

const frame: MotionFrame = {
  seq: 7,
  t: 1234.5,
  alpha: 10,
  beta: -20.5,
  gamma: 30,
  ax: 0.1,
  ay: -0.2,
  az: 0.3,
  up: [0, 1, 0],
};

const layout: PadLayout = {
  orientation: 'landscape',
  gestures: ['tilt', 'shake'],
  title: 'Last Ride',
  theme: 'ember',
  zones: [
    { id: 'gas', label: 'GAS', area: 'right', mode: 'hold' },
    { id: 'brake', label: 'BRAKE', area: 'left', mode: 'hold' },
  ],
  display: [{ id: 'speed', kind: 'number', label: 'km/h' }, { id: 'note', kind: 'notes' }],
};

const examples: Message[] = [
  { k: 'hello', v: 1, caps: { vibrate: false, motion: true } },
  { k: 'motion', frame },
  { k: 'zone', id: 'gas', phase: 'down', t: 5 },
  { k: 'pong', t: 99 },
  { k: 'welcome', v: 1, app: 'Last Ride', layout },
  { k: 'layout', layout },
  { k: 'display', patch: { speed: 88, note: 'hello', img: 'data:image/png;base64,AAAA' } },
  { k: 'vibrate', pattern: [50, 30, 50] },
  { k: 'vibrate', pattern: 200 },
  { k: 'ping', t: 1 },
  { k: 'bye' },
  { k: 'bye', reason: 'screen closed' },
];

function rejected(text: unknown) {
  const r = decode(text as string);
  if (r.ok) throw new Error(`expected rejection, got ${JSON.stringify(r.msg)}`);
  return r;
}

describe('protocol constants', () => {
  it('is version 1 with ten kinds', () => {
    expect(PROTOCOL_VERSION).toBe(1);
    expect(MESSAGE_KINDS).toHaveLength(10);
    expect(new Set(MESSAGE_KINDS).size).toBe(10);
  });

  it('has an example for every kind', () => {
    expect(new Set(examples.map((m) => m.k))).toEqual(new Set(MESSAGE_KINDS));
  });
});

describe('encode', () => {
  it('writes the kind first, as plain JSON', () => {
    expect(encode({ k: 'pong', t: 3 })).toBe('{"k":"pong","t":3}');
    expect(encode({ k: 'hello', v: 1, caps: { vibrate: true, motion: false } })).toBe(
      '{"k":"hello","v":1,"caps":{"vibrate":true,"motion":false}}',
    );
    expect(encode({ k: 'zone', id: 'a', phase: 'tap', t: 1 })).toBe('{"k":"zone","id":"a","phase":"tap","t":1}');
  });
});

describe('decode: valid messages', () => {
  it.each(examples.map((m, i) => [`${m.k} #${i}`, m] as const))('round-trips %s', (_name, msg) => {
    expect(decode(encode(msg))).toEqual({ ok: true, msg });
  });

  it('keeps the frame up vector as a three-element array', () => {
    const r = decode(encode({ k: 'motion', frame }));
    expect(r.ok && r.msg.k === 'motion' && r.msg.frame.up).toEqual([0, 1, 0]);
  });

  it('omits optional fields that were not sent', () => {
    const r = decode('{"k":"layout","layout":{"orientation":"portrait","gestures":[],"zones":[]}}');
    expect(r).toEqual({ ok: true, msg: { k: 'layout', layout: { orientation: 'portrait', gestures: [], zones: [] } } });
    expect(r.ok && r.msg.k === 'layout' && 'title' in r.msg.layout).toBe(false);
  });

  it('ignores fields the kind does not define', () => {
    expect(decode('{"k":"pong","t":1,"extra":{"a":1}}')).toEqual({ ok: true, msg: { k: 'pong', t: 1 } });
  });

  it('keeps a __proto__ key in a display patch as plain data', () => {
    const r = decode('{"k":"display","patch":{"__proto__":"x","speed":1}}');
    expect(r.ok).toBe(true);
    if (!r.ok || r.msg.k !== 'display') throw new Error('unreachable');
    expect(Object.getPrototypeOf(r.msg.patch)).toBe(Object.prototype);
    expect(Object.keys(r.msg.patch)).toEqual(['__proto__', 'speed']);
    expect(({} as Record<string, unknown>).x).toBeUndefined();
  });
});

describe('decode: rejections', () => {
  it('not-json', () => {
    expect(rejected('').reason).toBe('not-json');
    expect(rejected('{"k":').reason).toBe('not-json');
    expect(rejected('hello').reason).toBe('not-json');
    expect(rejected(undefined).reason).toBe('not-json');
    expect(rejected(42).reason).toBe('not-json');
    expect(rejected(null).reason).toBe('not-json');
  });

  it('not-object', () => {
    for (const text of ['null', '[]', '[{"k":"pong","t":1}]', '"pong"', '12', 'true']) {
      expect(rejected(text).reason).toBe('not-object');
    }
  });

  it('unknown-kind', () => {
    for (const text of ['{}', '{"k":1}', '{"k":"nope"}', '{"k":"PONG","t":1}', '{"k":"toString"}', '{"k":null}']) {
      expect(rejected(text).reason).toBe('unknown-kind');
    }
  });

  it('wrong-version for hello and welcome', () => {
    expect(rejected('{"k":"hello","v":2,"caps":{"vibrate":true,"motion":true}}').reason).toBe('wrong-version');
    expect(rejected('{"k":"hello","v":0}').reason).toBe('wrong-version');
    expect(rejected('{"k":"welcome","v":99,"app":"x"}').reason).toBe('wrong-version');
    expect(rejected('{"k":"hello","v":1e999}').reason).toBe('wrong-version');
  });

  it('does not look at v on other kinds', () => {
    expect(decode('{"k":"pong","t":1,"v":5}')).toEqual({ ok: true, msg: { k: 'pong', t: 1 } });
  });

  it('malformed names the field', () => {
    const cases: Array<[string, string]> = [
      ['{"k":"hello","caps":{"vibrate":true,"motion":true}}', 'v'],
      ['{"k":"hello","v":"1","caps":{"vibrate":true,"motion":true}}', 'v'],
      ['{"k":"hello","v":1}', 'caps'],
      ['{"k":"hello","v":1,"caps":{"vibrate":1,"motion":true}}', 'caps.vibrate'],
      ['{"k":"pong"}', 't'],
      ['{"k":"pong","t":"1"}', 't'],
      ['{"k":"pong","t":1e999}', 't'],
      ['{"k":"pong","t":null}', 't'],
      ['{"k":"zone","id":"a","phase":"press","t":1}', 'phase'],
      ['{"k":"zone","id":3,"phase":"up","t":1}', 'id'],
      ['{"k":"vibrate","pattern":"long"}', 'pattern'],
      ['{"k":"vibrate","pattern":[1,"2"]}', 'pattern[1]'],
      ['{"k":"display","patch":{"a":true}}', 'patch.a'],
      ['{"k":"display","patch":[]}', 'patch'],
      ['{"k":"bye","reason":5}', 'reason'],
      ['{"k":"layout","layout":{"orientation":"diagonal","gestures":[],"zones":[]}}', 'layout.orientation'],
      ['{"k":"layout","layout":{"orientation":"portrait","gestures":["spin"],"zones":[]}}', 'layout.gestures[0]'],
      ['{"k":"layout","layout":{"orientation":"portrait","gestures":[],"zones":[{"id":"a"}]}}', 'layout.zones[0].label'],
      ['{"k":"layout","layout":{"orientation":"portrait","gestures":[],"zones":[],"theme":"neon"}}', 'layout.theme'],
      ['{"k":"layout","layout":{"orientation":"portrait","gestures":[],"zones":[],"display":[{"id":"a","kind":"gauge"}]}}', 'layout.display[0].kind'],
      ['{"k":"motion"}', 'frame'],
    ];
    for (const [text, field] of cases) {
      const r = rejected(text);
      expect(r.reason, text).toBe('malformed');
      expect(r.detail, text).toContain(field);
    }
  });

  it('malformed frames: seq and up', () => {
    const base = { ...frame };
    const bad = (patch: object) => rejected(JSON.stringify({ k: 'motion', frame: { ...base, ...patch } }));
    expect(bad({ seq: -1 }).detail).toContain('frame.seq');
    expect(bad({ seq: 1.5 }).detail).toContain('frame.seq');
    expect(bad({ seq: 2 ** 53 }).detail).toContain('frame.seq');
    expect(bad({ up: [0, 1] }).detail).toContain('frame.up');
    expect(bad({ up: [0, 1, 0, 0] }).detail).toContain('frame.up');
    expect(bad({ up: [0, 1, 'x'] }).detail).toContain('frame.up[2]');
    expect(bad({ beta: null }).detail).toContain('frame.beta');
    expect(rejected(JSON.stringify({ k: 'motion', frame: { ...base, ax: undefined } })).reason).toBe('malformed');
  });

  it('checks kind before version, and version before fields', () => {
    expect(rejected('{"k":"nope","v":2}').reason).toBe('unknown-kind');
    expect(rejected('{"k":"hello","v":2,"caps":"broken"}').reason).toBe('wrong-version');
  });

  it('survives deeply nested input', () => {
    const deep = '['.repeat(100_000);
    expect(decode(deep).ok).toBe(false);
    const nested = `{"k":"pong","t":1,"x":${'['.repeat(5000)}${']'.repeat(5000)}}`;
    expect(decode(nested)).toEqual({ ok: true, msg: { k: 'pong', t: 1 } });
  });
});

describe('acceptMotion', () => {
  const at = (seq: number): MotionFrame => ({ ...frame, seq });

  it('accepts the first frame, including seq 0', () => {
    expect(NO_SEQ).toBe(-1);
    expect(acceptMotion(NO_SEQ, at(0))).toEqual({ accept: true, lastSeq: 0 });
  });

  it('accepts gaps, drops repeats and late frames', () => {
    expect(acceptMotion(5, at(9))).toEqual({ accept: true, lastSeq: 9 });
    expect(acceptMotion(9, at(9))).toEqual({ accept: false, lastSeq: 9 });
    expect(acceptMotion(9, at(4))).toEqual({ accept: false, lastSeq: 9 });
  });

  it('drops NaN', () => {
    expect(acceptMotion(3, at(Number.NaN))).toEqual({ accept: false, lastSeq: 3 });
  });

  it('needs a reset to NO_SEQ after the phone restarts at 0', () => {
    expect(acceptMotion(400, at(0)).accept).toBe(false);
    expect(acceptMotion(NO_SEQ, at(0)).accept).toBe(true);
  });
});
