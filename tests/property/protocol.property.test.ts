import { describe, it } from 'vitest';
import fc from 'fast-check';
import {
  MESSAGE_KINDS,
  PROTOCOL_VERSION,
  decode,
  encode,
  type DecodeReason,
  type Message,
} from '../../kit/src/protocol';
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
