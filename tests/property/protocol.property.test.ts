import { describe, it } from 'vitest';
import fc from 'fast-check';
import {
  MESSAGE_KINDS,
  NO_SEQ,
  PROTOCOL_VERSION,
  acceptMotion,
  decode,
  encode,
  type DecodeReason,
  type Message,
} from '../../kit/src/protocol';
import {
  ROOM_ALPHABET,
  ROOM_CODE_LENGTH,
  isRoomCode,
  newRoomCode,
  normaliseRoomCode,
  pairUrl,
  peerId,
} from '../../kit/src/room';
import type { DisplaySpec, MotionFrame, PadLayout, ZoneSpec } from '../../kit/src/types';

const RUNS = { numRuns: 200 };
const REASONS: readonly DecodeReason[] = ['not-json', 'not-object', 'unknown-kind', 'wrong-version', 'malformed'];

// ---------------------------------------------------------------------------
// Generators for valid messages. Numbers are finite and never -0, because JSON
// writes -0 as 0 (design.md, "decode").
// ---------------------------------------------------------------------------

const finite = fc.double({ noNaN: true, noDefaultInfinity: true }).map((n) => n + 0);
const text = fc.string({ unit: 'binary', maxLength: 24 });

const frameArb: fc.Arbitrary<MotionFrame> = fc.record({
  seq: fc.integer({ min: 0, max: Number.MAX_SAFE_INTEGER }),
  t: finite,
  alpha: finite,
  beta: finite,
  gamma: finite,
  ax: finite,
  ay: finite,
  az: finite,
  up: fc.tuple(finite, finite, finite),
});

const zoneSpecArb: fc.Arbitrary<ZoneSpec> = fc.record({
  id: text,
  label: text,
  area: fc.constantFrom('left', 'right', 'top', 'bottom', 'center', 'full'),
  mode: fc.constantFrom('tap', 'hold'),
});

const displaySpecArb: fc.Arbitrary<DisplaySpec> = fc.record(
  {
    id: text,
    kind: fc.constantFrom('text', 'number', 'meter', 'image', 'notes'),
    label: text,
  },
  { requiredKeys: ['id', 'kind'] },
);

const layoutArb: fc.Arbitrary<PadLayout> = fc.record(
  {
    orientation: fc.constantFrom('portrait', 'landscape'),
    gestures: fc.array(fc.constantFrom('tilt', 'point', 'shake'), { maxLength: 3 }),
    title: text,
    theme: fc.constantFrom('ember', 'spectral'),
    zones: fc.array(zoneSpecArb, { maxLength: 6 }),
    display: fc.array(displaySpecArb, { maxLength: 6 }),
  },
  { requiredKeys: ['orientation', 'gestures', 'zones'] },
);

const patchKey = fc.oneof(text, fc.constant('__proto__'), fc.constant('constructor'));
const patchArb = fc.dictionary(patchKey, fc.oneof(text, finite), { maxKeys: 6 });

const messageArb: fc.Arbitrary<Message> = fc.oneof(
  fc.record({
    k: fc.constant('hello' as const),
    v: fc.constant(PROTOCOL_VERSION),
    caps: fc.record({ vibrate: fc.boolean(), motion: fc.boolean() }),
  }),
  fc.record({ k: fc.constant('motion' as const), frame: frameArb }),
  fc.record({
    k: fc.constant('zone' as const),
    id: text,
    phase: fc.constantFrom('down', 'up', 'tap'),
    t: finite,
  }),
  fc.record({ k: fc.constant('pong' as const), t: finite }),
  fc.record({
    k: fc.constant('welcome' as const),
    v: fc.constant(PROTOCOL_VERSION),
    app: text,
    layout: layoutArb,
  }),
  fc.record({ k: fc.constant('layout' as const), layout: layoutArb }),
  fc.record({ k: fc.constant('display' as const), patch: patchArb }),
  fc.record({
    k: fc.constant('vibrate' as const),
    pattern: fc.oneof(finite, fc.array(finite, { maxLength: 8 })),
  }),
  fc.record({ k: fc.constant('ping' as const), t: finite }),
  fc.record({ k: fc.constant('bye' as const) }, { requiredKeys: ['k'] }),
  fc.record({ k: fc.constant('bye' as const), reason: text }),
);

describe('protocol properties', () => {
  // Property 1 (kit-protocol 4.1): encode → decode round-trips every valid message.
  it('Property 1: decode(encode(m)) equals m for every valid message', () => {
    fc.assert(
      fc.property(messageArb, (m) => {
        const r = decode(encode(m));
        if (!r.ok) throw new Error(`rejected a valid message: ${r.reason} ${r.detail ?? ''}`);
        return deepEqual(r.msg, m);
      }),
      RUNS,
    );
  });

  // Property 2 (kit-protocol 3.2): decode never throws, and always classifies.
  it('Property 2: decode never throws on any input', () => {
    const classified = (input: unknown): boolean => {
      const r = decode(input as string);
      return typeof r.ok === 'boolean' && (r.ok || REASONS.includes(r.reason));
    };
    fc.assert(fc.property(fc.string({ unit: 'binary' }), classified), RUNS);
    fc.assert(fc.property(fc.jsonValue(), (v) => classified(JSON.stringify(v))), RUNS);
    fc.assert(fc.property(fc.anything(), classified), RUNS);
    fc.assert(
      fc.property(messageArb, fc.nat(), fc.string({ unit: 'binary', minLength: 1, maxLength: 3 }), (m, at, junk) => {
        const t = encode(m);
        const i = at % (t.length + 1);
        return classified(t.slice(0, i) + junk + t.slice(i));
      }),
      RUNS,
    );
  });
});

function deepEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const ka = Object.keys(a);
  const kb = Object.keys(b);
  if (ka.length !== kb.length) return false;
  return ka.every(
    (k) =>
      Object.hasOwn(b, k) &&
      deepEqual((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]),
  );
}

// Builds an object with own properties only, so a "__proto__" key stays data.
function objectOf(entries: Array<[string, unknown]>): Record<string, unknown> {
  return Object.fromEntries(entries);
}

describe('protocol properties: classification', () => {
  const extras = fc.dictionary(patchKey, fc.jsonValue(), { maxKeys: 4 });

  // Property 3 (kit-protocol 3.5, 3.10): unknown kinds are rejected as such.
  it('Property 3: an unknown or non-string k is always unknown-kind', () => {
    const notAKind = fc.jsonValue().filter((v) => !MESSAGE_KINDS.some((k) => k === v));
    fc.assert(
      fc.property(extras, notAKind, (rest, k) => {
        const o = objectOf([...Object.entries(rest), ['k', k]]);
        const r = decode(JSON.stringify(o));
        return !r.ok && r.reason === 'unknown-kind';
      }),
      RUNS,
    );
  });

  // Property 4 (kit-protocol 3.6, 3.10): a wrong version beats every other fault.
  it('Property 4: hello or welcome with v ≠ 1 is always wrong-version', () => {
    const otherVersion = finite.filter((v) => v !== PROTOCOL_VERSION);
    fc.assert(
      fc.property(extras, fc.constantFrom('hello', 'welcome'), otherVersion, (rest, k, v) => {
        const o = objectOf([...Object.entries(rest), ['k', k], ['v', v]]);
        const r = decode(JSON.stringify(o));
        return !r.ok && r.reason === 'wrong-version';
      }),
      RUNS,
    );
  });

  // Property 5 (kit-protocol 3.3): a cut-off message is never accepted.
  it('Property 5: every strict prefix of an encoded message is not-json', () => {
    fc.assert(
      fc.property(messageArb, (m) => {
        const t = encode(m);
        for (let i = 0; i < t.length; i++) {
          const r = decode(t.slice(0, i));
          if (r.ok || r.reason !== 'not-json') return false;
        }
        return true;
      }),
      RUNS,
    );
  });

  // Property 6 (kit-protocol 3.8): fields a kind does not define are dropped.
  it('Property 6: extra top-level fields do not change the decoded message', () => {
    fc.assert(
      fc.property(messageArb, patchKey, fc.jsonValue(), (m, key, value) => {
        const base = JSON.parse(encode(m)) as Record<string, unknown>;
        fc.pre(!Object.hasOwn(base, key));
        const withExtra = objectOf([...Object.entries(base), [key, value]]);
        const r = decode(JSON.stringify(withExtra));
        return r.ok && deepEqual(r.msg, m);
      }),
      RUNS,
    );
  });

  // Property 7 (kit-protocol 3.7, 4.2): a damaged motion field is malformed, never accepted.
  it('Property 7: a non-finite or wrongly typed frame number is malformed', () => {
    const numeric = ['seq', 't', 'alpha', 'beta', 'gamma', 'ax', 'ay', 'az', 'up.0', 'up.1', 'up.2'] as const;
    const damage = fc.constantFrom('"text"', 'null', 'true', '[]', '{}', '1e999', '-1e999');
    fc.assert(
      fc.property(frameArb, fc.constantFrom(...numeric), damage, (frame, field, bad) => {
        const o: Record<string, unknown> = { ...frame, up: [...frame.up] };
        const marker = '"@@damage@@"';
        if (field.startsWith('up.')) (o.up as unknown[])[Number(field.slice(3))] = '@@damage@@';
        else o[field] = '@@damage@@';
        const body = JSON.stringify({ k: 'motion', frame: o }).replace(marker, bad);
        const r = decode(body);
        return !r.ok && r.reason === 'malformed';
      }),
      RUNS,
    );
  });
});

describe('protocol properties: motion ordering', () => {
  const seqs = fc.integer({ min: -1, max: 1000 });
  const at = (frame: MotionFrame, seq: number): MotionFrame => ({ ...frame, seq });

  // Property 8 (kit-protocol 5.1, 5.2): acceptMotion never accepts a frame whose seq ≤ last.
  it('Property 8: accepts exactly the frames with seq > lastSeq', () => {
    fc.assert(
      fc.property(seqs, frameArb, fc.integer({ min: 0, max: 1000 }), (last, frame, seq) => {
        const r = acceptMotion(last, at(frame, seq));
        return seq > last
          ? r.accept && r.lastSeq === seq
          : !r.accept && r.lastSeq === last;
      }),
      RUNS,
    );
  });

  it('Property 8: over any arrival order, accepted seqs strictly increase and lastSeq is the maximum', () => {
    fc.assert(
      fc.property(frameArb, fc.array(fc.integer({ min: 0, max: 50 }), { maxLength: 60 }), (frame, order) => {
        let last = NO_SEQ;
        const accepted: number[] = [];
        for (const seq of order) {
          const r = acceptMotion(last, at(frame, seq));
          if (r.accept) accepted.push(seq);
          last = r.lastSeq;
        }
        const increasing = accepted.every((s, i) => i === 0 || s > (accepted[i - 1] ?? Infinity));
        const max = order.length === 0 ? NO_SEQ : Math.max(...order);
        return increasing && last === max;
      }),
      RUNS,
    );
  });

  it('Property 8: NaN is never accepted', () => {
    fc.assert(
      fc.property(frameArb, fc.double({ noDefaultInfinity: true }), (frame, last) => {
        return !acceptMotion(last, at(frame, Number.NaN)).accept;
      }),
      RUNS,
    );
  });
});

describe('room properties', () => {
  const ALPHABET_RE = /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{5}$/;
  const roomCode = fc
    .array(fc.constantFrom(...ROOM_ALPHABET), { minLength: ROOM_CODE_LENGTH, maxLength: ROOM_CODE_LENGTH })
    .map((cs) => cs.join(''));
  const notRoomCode = fc.string({ unit: 'binary', maxLength: 8 }).filter((s) => !ALPHABET_RE.test(s));

  // Property 9 (kit-protocol 6.2, 6.4): newRoomCode is well formed whatever random returns.
  it('Property 9: newRoomCode always gives 5 characters from the alphabet', () => {
    const anyDouble = fc.double();
    fc.assert(
      fc.property(fc.array(anyDouble, { minLength: 1, maxLength: 5 }), (values) => {
        let i = 0;
        const code = newRoomCode(() => values[i++ % values.length]!);
        return code.length === 5 && [...code].every((ch) => ROOM_ALPHABET.includes(ch));
      }),
      RUNS,
    );
    fc.assert(
      fc.property(fc.constant(null), () => ALPHABET_RE.test(newRoomCode())),
      RUNS,
    );
  });

  // Property 9 (kit-protocol 6.2): for r in [0, 1) the character is at index floor(r * 32).
  it('Property 9: newRoomCode picks the character at floor(r × 32)', () => {
    fc.assert(
      fc.property(fc.double({ min: 0, max: 1, maxExcluded: true, noNaN: true }), (r) => {
        const code = newRoomCode(() => r);
        return code === ROOM_ALPHABET.charAt(Math.floor(r * 32)).repeat(5);
      }),
      RUNS,
    );
  });

  // Property 10 (kit-protocol 6.1, 6.5): isRoomCode is exactly "5 characters from the alphabet".
  it('Property 10: isRoomCode agrees with the alphabet pattern on any string', () => {
    fc.assert(fc.property(fc.string({ unit: 'binary', maxLength: 8 }), (s) => isRoomCode(s) === ALPHABET_RE.test(s)), RUNS);
    fc.assert(fc.property(roomCode, (c) => isRoomCode(c)), RUNS);
    fc.assert(fc.property(notRoomCode, (s) => !isRoomCode(s)), RUNS);
  });

  // Property 11 (kit-protocol 6.6, 6.7, 6.8): normalising is safe, keeps codes, and fixes case and spacing.
  it('Property 11: normaliseRoomCode returns null or a room code, and keeps real codes', () => {
    fc.assert(
      fc.property(fc.string({ unit: 'binary', maxLength: 10 }), (s) => {
        const n = normaliseRoomCode(s);
        return n === null || isRoomCode(n);
      }),
      RUNS,
    );
    fc.assert(
      fc.property(roomCode, fc.stringMatching(/^[ \t\r\n]{0,3}$/), fc.stringMatching(/^[ \t\r\n]{0,3}$/), (c, pre, post) => {
        return normaliseRoomCode(c) === c && normaliseRoomCode(pre + c.toLowerCase() + post) === c;
      }),
      RUNS,
    );
  });

  // Property 11 (kit-protocol 6.8): case mapping never lets non-ASCII input become a code.
  it('Property 11: a non-null result comes only from ASCII input of the same length', () => {
    const tricky = fc.array(fc.constantFrom(...'abcdeßſıİﬁ23 K'), { maxLength: 7 }).map((cs) => cs.join(''));
    fc.assert(
      fc.property(fc.oneof(tricky, fc.string({ unit: 'binary', maxLength: 8 })), (s) => {
        const n = normaliseRoomCode(s);
        return n === null || /^[A-Za-z2-9]{5}$/.test(s.trim());
      }),
      RUNS,
    );
  });

  it('Property 11: a 0, O, 1 or I anywhere makes the code null', () => {
    fc.assert(
      fc.property(roomCode, fc.integer({ min: 0, max: 4 }), fc.constantFrom('0', 'O', 'o', '1', 'I', 'i'), (c, at, bad) => {
        return normaliseRoomCode(c.slice(0, at) + bad + c.slice(at + 1)) === null;
      }),
      RUNS,
    );
  });

  // Property 12 (kit-protocol 7.1 to 7.3): the pair URL carries the code; non-codes never reach a URL.
  it('Property 12: pairUrl carries the code in ?r= and peerId ends with it', () => {
    const origin = fc
      .tuple(fc.constantFrom('http', 'https'), fc.domain(), fc.option(fc.integer({ min: 1, max: 65535 }), { nil: undefined }))
      .map(([scheme, host, port]) => `${scheme}://${host}${port === undefined ? '' : `:${port}`}`);
    fc.assert(
      fc.property(origin, fc.integer({ min: 0, max: 3 }), roomCode, (o, slashes, c) => {
        const url = new URL(pairUrl(o + '/'.repeat(slashes), c));
        return (
          url.searchParams.get('r') === c &&
          url.pathname === '/kit/pad/' &&
          url.origin === new URL(o).origin &&
          peerId(c) === `planchette-v1-${c}`
        );
      }),
      RUNS,
    );
  });

  it('Property 12: pairUrl and peerId throw RangeError for any non-code', () => {
    fc.assert(
      fc.property(notRoomCode, (s) => {
        for (const f of [() => pairUrl('https://x.test', s), () => peerId(s)]) {
          try {
            f();
            return false;
          } catch (e) {
            if (!(e instanceof RangeError)) return false;
          }
        }
        return true;
      }),
      RUNS,
    );
  });
});
