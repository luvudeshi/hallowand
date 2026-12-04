import fc from 'fast-check';
import { describe, it, expect } from 'vitest';
import { ALLOW_MARKER, formatFindings, scanText } from '../../.kiro/hooks/secret-scan.mjs';

// Credentials are assembled from generated characters, so no credential-shaped string
// is written in this file (the scanner scans the repository, including this file).

const RUNS = { numRuns: 200 };

// No x or y (either case): keeps generated values clear of the placeholder words
// "example", "your", "dummy" and "xxxx", which the scanner deliberately ignores.
const LOWER = 'abcdefghijklmnopqrstuvwz';
const UPPER = 'ABCDEFGHIJKLMNOPQRSTUVWZ';
const DIGITS = '0123456789';
const B62 = LOWER + UPPER + DIGITS;

const chars = (alphabet: string, min: number, max: number): fc.Arbitrary<string> =>
  fc.array(fc.constantFrom(...alphabet.split('')), { minLength: min, maxLength: max }).map((a) => a.join(''));

const PLACEHOLDER = /example|your|changeme|placeholder|dummy|x{4,}/i;

interface Family {
  readonly rule: string;
  readonly make: fc.Arbitrary<string>;
}

const families: Family[] = [
  {
    rule: 'private-key',
    make: fc
      .constantFrom('RSA ', 'EC ', 'OPENSSH ', 'DSA ', 'ENCRYPTED ', '')
      .map((kind) => '-----BEGIN ' + kind + 'PRIVATE KEY' + '-----'),
  },
  {
    rule: 'aws-access-key-id',
    make: fc
      .tuple(fc.constantFrom('AKIA', 'ASIA', 'AGPA', 'AIDA', 'AROA'), chars(UPPER + DIGITS, 16, 16))
      .map(([p, b]) => p + b),
  },
  {
    rule: 'github-token',
    make: fc.oneof(
      fc.tuple(fc.constantFrom('ghp', 'gho', 'ghu', 'ghs', 'ghr'), chars(B62, 36, 60)).map(([p, b]) => p + '_' + b),
      chars(B62 + '_', 22, 60).map((b) => 'github_pat' + '_' + b),
    ),
  },
  {
    rule: 'slack-token',
    make: fc
      .tuple(fc.constantFrom('a', 'b', 'p', 'r', 's'), chars(B62 + '-', 10, 30))
      .map(([k, b]) => 'xox' + k + '-' + b),
  },
  {
    rule: 'stripe-live-key',
    make: fc.tuple(fc.constantFrom('sk', 'rk'), chars(B62, 16, 40)).map(([p, b]) => p + '_live_' + b),
  },
  { rule: 'google-api-key', make: chars(B62 + '_-', 35, 35).map((b) => 'AI' + 'za' + b) },
  { rule: 'context7-key', make: chars(LOWER + DIGITS + '-', 16, 40).map((b) => 'ctx7' + 'sk-' + b) },
  {
    rule: 'jwt',
    make: fc
      .tuple(chars(B62 + '_-', 10, 30), chars(B62 + '_-', 10, 30), chars(B62 + '_-', 10, 30))
      .map(([h, p, s]) => 'ey' + 'J' + h + '.ey' + 'J' + p + '.' + s),
  },
  {
    rule: 'secret-assignment',
    make: fc
      .tuple(
        fc.constantFrom('apiKey', 'client_secret', 'authToken', 'DB_PASSWORD', 'passwd', 'credentials', 'auth.key'),
        fc.constantFrom(' = ', ': ', '=', ' : '),
        fc.constantFrom('"', "'"),
        chars(B62 + '/+=._-~', 19, 63),
        fc.constantFrom(...DIGITS.split('')),
      )
      .map(([name, op, q, body, digit]) => name + op + q + body + digit + q)
      .filter((s) => !PLACEHOLDER.test(s.slice(s.search(/["']/)))),
  },
];

const familyArb = fc.constantFrom(...families);

// Words around a credential. No colons or equals signs, so the surrounding text cannot
// turn into an assignment; the credential stays preceded by a space or the line start.
const words = chars(LOWER + ' ,.', 0, 30);
const before = words.map((w) => (w === '' ? '' : w + ' '));
const after = words.map((w) => (w === '' ? '' : ' ' + w));

describe('secret-scan properties (text level)', () => {
  it('Property 1 (kit-setup 4.1): a seeded credential is found, on the right rule, on line 1', () => {
    fc.assert(
      fc.property(familyArb.chain((f) => fc.tuple(fc.constant(f.rule), f.make, before, after)), ([rule, secret, pre, post]) => {
        const findings = scanText(pre + secret + post);
        expect(findings.some((f) => f.rule === rule && f.line === 1)).toBe(true);
      }),
      { numRuns: 1000 },
    );
  });

  it('Property 2 (kit-setup 4.7): benign text yields no findings', () => {
    fc.assert(
      fc.property(chars(LOWER + UPPER.toLowerCase() + ' ,.\n', 0, 400), (text) => {
        expect(scanText(text)).toEqual([]);
      }),
      RUNS,
    );
  });

  it('Property 2 (kit-setup 4.7): placeholders assigned to secret-looking names yield no findings', () => {
    const value = fc
      .tuple(
        chars(B62, 8, 20),
        fc.constantFrom('example', 'EXAMPLE', 'your', 'changeme', 'placeholder', 'dummy', 'xxxx', 'XXXXX'),
        chars(B62, 8, 20),
        fc.constantFrom(...DIGITS.split('')),
      )
      .map(([a, word, b, d]) => a + word + b + d);
    const reference = chars(UPPER + '_', 20, 40).map((n) => '${' + n + '}');
    const angle = chars(LOWER + '-', 20, 40).map((n) => '<' + n + '>');
    fc.assert(
      fc.property(
        fc.constantFrom('apiKey', 'client_secret', 'authToken', 'DB_PASSWORD', 'passwd'),
        fc.constantFrom(' = ', ': ', '='),
        fc.constantFrom('"', "'"),
        fc.oneof(value, reference, angle),
        (name, op, q, v) => {
          expect(scanText(name + op + q + v + q)).toEqual([]);
        },
      ),
      RUNS,
    );
  });

  it('Property 3 (kit-setup 4.6): output names file and line but never the secret or its line', () => {
    fc.assert(
      fc.property(
        familyArb.chain((f) => f.make),
        fc.array(fc.integer({ min: 0, max: 9 }), { minLength: 3, maxLength: 8 }).map((d) => '#' + d.join('')),
        fc.array(fc.integer({ min: 0, max: 9 }), { minLength: 3, maxLength: 8 }).map((d) => '#' + d.join('')),
        fc.constantFrom('src/a.ts', 'apps/clicker/src/logic/b.ts', '.env.local'),
        (secret, pre, post, file) => {
          // The secret part of an assignment is its quoted value; for the others it is the whole match.
          const quoted = /["']([^"']+)["']$/.exec(secret);
          const secretPart = quoted?.[1] ?? secret;
          if (secretPart.length < 12) return;
          const out = formatFindings(scanText(`${pre} ${secret} ${post}`, file));
          expect(out).toContain(`${file}:1  `);
          expect(out).not.toContain(secretPart);
          expect(out).not.toContain(pre);
          expect(out).not.toContain(post);
        },
      ),
      RUNS,
    );
  });

  it('Property 5 (kit-setup 4.7): the allow marker silences its own line and no other', () => {
    const line = fc.oneof(
      familyArb.chain((f) => f.make),
      chars(LOWER + ' ,.', 0, 40),
    );
    fc.assert(
      fc.property(fc.array(line, { minLength: 1, maxLength: 8 }), fc.nat(), (lines, pick) => {
        const i = pick % lines.length;
        const marked = lines.map((l, idx) => (idx === i ? `${l} ${ALLOW_MARKER}` : l));
        const expected = scanText(lines.join('\n')).filter((f) => f.line !== i + 1);
        expect(scanText(marked.join('\n'))).toEqual(expected);
      }),
      RUNS,
    );
  });

  it('Property 7 (kit-setup 4.9): scanText never throws and every line number is valid', () => {
    const text = fc.oneof(
      fc.string({ unit: 'binary', maxLength: 300 }),
      fc.string({ unit: 'grapheme', maxLength: 300 }),
      fc
        .tuple(
          fc.array(fc.oneof(familyArb.chain((f) => f.make), fc.string({ unit: 'binary', maxLength: 40 })), { maxLength: 8 }),
          fc.constantFrom('\n', '\r\n', '\r', ' '),
        )
        .map(([parts, separator]) => parts.join(separator)),
    );
    fc.assert(
      fc.property(text, (t) => {
        const lineCount = t.split('\n').length;
        for (const f of scanText(t, 'f.txt')) {
          expect(Number.isInteger(f.line)).toBe(true);
          expect(f.line).toBeGreaterThanOrEqual(1);
          expect(f.line).toBeLessThanOrEqual(lineCount);
        }
      }),
      RUNS,
    );
  });

  it('Property 8 (kit-setup 4.9): scanning is line-local', () => {
    const lines = fc
      .array(
        fc.oneof(
          familyArb.chain((f) => f.make),
          fc.string({ unit: 'binary', maxLength: 30 }),
          chars(LOWER + ' ', 0, 30),
        ),
        { maxLength: 6 },
      )
      .chain((ls) => fc.tuple(fc.constant(ls), fc.array(fc.constantFrom('', '\r'), { minLength: ls.length, maxLength: ls.length })))
      .map(([ls, cr]) => ls.map((l, i) => l + cr[i]).join('\n'));
    fc.assert(
      fc.property(lines, lines, (a, b) => {
        const shift = a.split('\n').length;
        const expected = [...scanText(a), ...scanText(b).map((f) => ({ ...f, line: f.line + shift }))];
        expect(scanText(a + '\n' + b)).toEqual(expected);
      }),
      RUNS,
    );
  });
});
