import fc from 'fast-check';
import { describe, it, expect } from 'vitest';
import { ALLOW_MARKER, formatFindings, scanDiff, scanHookEvent, scanText } from '../../.kiro/hooks/secret-scan.mjs';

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

// ---------------------------------------------------------------------------
// Structured inputs: diffs and hook events
// ---------------------------------------------------------------------------

type Mark = ' ' | '-' | '+';
interface Op {
  readonly mark: Mark;
  readonly text: string;
}
interface Hunk {
  readonly gap: number;
  readonly ops: Op[];
}
interface DiffFile {
  readonly path: string;
  readonly hunks: Hunk[];
}

// Text that looks like diff syntax but is plain content when it sits inside a hunk.
const lookalike = fc.constantFrom('++', '--', '++ b/evil.ts', '-- a/old.ts', '@@ -1 +1 @@', '+++ b/other.ts', '--- a/other.ts');
const content = fc.oneof(chars(LOWER + ' ', 0, 20), lookalike);
const opArb: fc.Arbitrary<Op> = fc.record({ mark: fc.constantFrom<Mark>(' ', '-', '+'), text: content });
const hunkArb: fc.Arbitrary<Hunk> = fc.record({ gap: fc.nat({ max: 20 }), ops: fc.array(opArb, { minLength: 1, maxLength: 8 }) });
const fileArb: fc.Arbitrary<DiffFile> = fc.record({
  path: fc.constantFrom('a.ts', 'src/b.ts', 'apps/clicker/src/logic/c.ts', 'docs/d.md'),
  hunks: fc.array(hunkArb, { minLength: 1, maxLength: 3 }),
});

/**
 * Renders files as a unified diff. The op at (file, hunk, op) (indices taken modulo the lengths)
 * carries `secretLine` as its text. Returns the diff and where a scan must find the secret:
 * only when that op is an added line, at its new-file line number.
 */
function render(files: DiffFile[], pick: [number, number, number], secretLine: string) {
  const targetFile = pick[0] % files.length;
  const targetHunk = pick[1] % (files[targetFile]?.hunks.length ?? 1);
  const targetOp = pick[2] % (files[targetFile]?.hunks[targetHunk]?.ops.length ?? 1);
  const out: string[] = [];
  const placed: Array<{ file: string; line: number }> = [];
  files.forEach((file, f) => {
    out.push(`diff --git a/${file.path} b/${file.path}`, 'index 1111111..2222222 100644', `--- a/${file.path}`, `+++ b/${file.path}`);
    let oldCursor = 0;
    let newCursor = 0;
    file.hunks.forEach((hunk, h) => {
      const oldStart = oldCursor + hunk.gap + 1;
      const newStart = newCursor + hunk.gap + 1;
      const oldCount = hunk.ops.filter((o) => o.mark !== '+').length;
      const newCount = hunk.ops.filter((o) => o.mark !== '-').length;
      out.push(`@@ -${oldStart},${oldCount} +${newStart},${newCount} @@`);
      let newLine = newStart;
      hunk.ops.forEach((o, i) => {
        const here = f === targetFile && h === targetHunk && i === targetOp;
        out.push(o.mark + (here ? secretLine : o.text));
        if (here && o.mark === '+') placed.push({ file: file.path, line: newLine });
        if (o.mark !== '-') newLine++;
      });
      oldCursor = oldStart - 1 + oldCount;
      newCursor = newStart - 1 + newCount;
    });
  });
  return { diff: out.join('\n'), expected: placed[0] ?? null };
}

describe('secret-scan properties (diffs and hook events)', () => {
  it('Property 4 (kit-setup 4.8): a diff is scanned on added lines only, at new-file line numbers', () => {
    fc.assert(
      fc.property(
        fc.array(fileArb, { minLength: 1, maxLength: 3 }),
        fc.tuple(fc.nat(), fc.nat(), fc.nat()),
        familyArb.chain((f) => fc.tuple(fc.constant(f.rule), f.make)),
        fc.constantFrom('', '++ ', '-- ', '@@ '),
        fc.boolean(),
        (files, pick, [rule, secret], lead, trailingNewline) => {
          const { diff, expected } = render(files, pick, lead + secret);
          const findings = scanDiff(diff + (trailingNewline ? '\n' : ''));
          if (expected === null) {
            expect(findings).toEqual([]);
          } else {
            expect(findings.map((f) => [f.file, f.line, f.rule])).toEqual([[expected.file, expected.line, rule]]);
          }
        },
      ),
      RUNS,
    );
  });

  // A tree of arrays and objects with one leaf at the bottom, built from the inside out.
  interface Level {
    readonly kind: 'array' | 'object';
    readonly key: string;
    readonly before: unknown[];
    readonly after: unknown[];
  }
  const sibling = fc.oneof(fc.integer(), fc.boolean(), fc.constant(null), chars(LOWER + ' ', 0, 20));
  const levelArb: fc.Arbitrary<Level> = fc.record({
    kind: fc.constantFrom<'array' | 'object'>('array', 'object'),
    key: chars(LOWER, 1, 8),
    before: fc.array(sibling, { maxLength: 3 }),
    after: fc.array(sibling, { maxLength: 3 }),
  });
  const wrap = (levels: Level[], leaf: unknown): unknown =>
    levels.reduceRight<unknown>((inner, l) => {
      const items = [...l.before, inner, ...l.after];
      return l.kind === 'array' ? items : { [l.key]: items };
    }, leaf);

  it('Property 6 (kit-setup 4.2): a credential is found at any depth of a hook event, and only as a value', () => {
    fc.assert(
      fc.property(
        fc.array(levelArb, { maxLength: 12 }),
        familyArb.chain((f) => fc.tuple(fc.constant(f.rule), f.make)),
        before,
        after,
        (levels, [rule, secret], pre, post) => {
          const hit = scanHookEvent({ tool_name: 'write', tool_input: wrap(levels, pre + secret + post) });
          expect(hit.some((f) => f.rule === rule)).toBe(true);

          const clean = scanHookEvent({ tool_name: 'write', tool_input: wrap(levels, pre + 'plain words' + post) });
          expect(clean).toEqual([]);

          const asKey = scanHookEvent({ tool_input: wrap(levels, { [secret]: 'plain words' }) });
          expect(asKey).toEqual([]);
        },
      ),
      RUNS,
    );
  });

  it('Property 7 (kit-setup 4.9): scanHookEvent never throws, on any value or at great depth', () => {
    fc.assert(
      fc.property(fc.anything(), (value) => {
        expect(Array.isArray(scanHookEvent(value))).toBe(true);
        expect(Array.isArray(scanHookEvent({ tool_input: value }))).toBe(true);
      }),
      RUNS,
    );
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 20_000 }), familyArb.chain((f) => f.make), (depth, secret) => {
        let nested: unknown = secret;
        for (let i = 0; i < depth; i++) nested = [nested];
        expect(scanHookEvent({ tool_input: nested }).length).toBeGreaterThan(0);
      }),
      { numRuns: 200 },
    );
  });
});
