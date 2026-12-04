// Keeps kit/README.md honest. Spec: .kiro/specs/kit-docs/.
// The guide's quick start is extracted and checked against the real public API
// (kit/src/index.ts), so the docs cannot drift from the contract.
//
// `typescript` 7 has no JavaScript compiler API, so names are checked statically and
// the quick start is compiled by running the `tsc` binary on a temporary file.

import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import * as kit from 'planchette';
import { DEFAULT_TUNING } from 'planchette';
import { PROTOCOL_VERSION, decode } from '../../kit/src/protocol';

const ROOT = resolve(import.meta.dirname, '../..');
const ENTRY = join(ROOT, 'kit/src/index.ts');

// ---------------------------------------------------------------------------
// Helpers (private to this file; see design.md "Helpers")
// ---------------------------------------------------------------------------

const FENCE = '```';

function isFenceLine(line: string): boolean {
  return line.trimStart().startsWith(FENCE);
}

/** Heading level (1 to 6) of a markdown heading line, or 0. */
function headingLevel(line: string): number {
  const m = /^(#{1,6})\s+\S/.exec(line);
  return m?.[1] ? m[1].length : 0;
}

/** Text of the section under `heading` (heading text without the hashes), up to the next heading of the same or a higher level. Fence-aware. null if absent. */
function section(markdown: string, heading: string): string | null {
  const lines = markdown.split('\n');
  let inFence = false;
  let start = -1;
  let level = 0;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? '';
    if (isFenceLine(line)) {
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;
    const l = headingLevel(line);
    if (l === 0) continue;
    if (start === -1) {
      if (line.replace(/^#{1,6}\s+/, '').trim() === heading) {
        start = i + 1;
        level = l;
      }
    } else if (l <= level) {
      return lines.slice(start, i).join('\n');
    }
  }
  return start === -1 ? null : lines.slice(start).join('\n');
}

/** The code of every fenced block whose info string is exactly `lang`. */
function fencedBlocks(text: string, lang: string): string[] {
  const out: string[] = [];
  let current: string[] | null = null;
  let wanted = false;
  for (const line of text.split('\n')) {
    if (isFenceLine(line)) {
      if (current === null) {
        current = [];
        wanted = line.trim().slice(FENCE.length).trim() === lang;
      } else {
        if (wanted) out.push(current.join('\n'));
        current = null;
      }
    } else if (current !== null) {
      current.push(line);
    }
  }
  return out;
}

/** First ts block under "## Quick start" (any heading level), or null. */
function extractQuickStart(markdown: string): string | null {
  const body = section(markdown, 'Quick start');
  if (body === null) return null;
  return fencedBlocks(body, 'ts')[0] ?? null;
}

/** Lines of code that are neither blank nor comment-only. */
function codeLines(code: string): string[] {
  return code
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l !== '' && !l.startsWith('//'));
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Names imported with braces from module `from`. `a as b` gives `a`. `type` modifiers are dropped. */
function importedNames(code: string, from: string): string[] {
  const re = new RegExp(`import\\s+(?:type\\s+)?\\{([^}]*)\\}\\s*from\\s*['"]${escapeRegExp(from)}['"]`, 'g');
  const names: string[] = [];
  for (const m of code.matchAll(re)) {
    for (const part of (m[1] ?? '').split(',')) {
      const name = part
        .trim()
        .replace(/^type\s+/, '')
        .split(/\s+as\s+/)[0]
        ?.trim();
      if (name) names.push(name);
    }
  }
  return names;
}

/** Every module specifier in an import, export-from, side-effect import or dynamic import. */
function moduleSpecifiers(code: string): string[] {
  const re =
    /\b(?:import|export)\b[^'"`;]*?\bfrom\s*['"]([^'"]+)['"]|\bimport\s*['"]([^'"]+)['"]|\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g;
  return [...code.matchAll(re)].map((m) => m[1] ?? m[2] ?? m[3] ?? '');
}

function stripComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
}

const DECLARATION =
  /export\s+(?:declare\s+)?(?:abstract\s+)?(?:async\s+)?(interface|type|const|let|var|function\*?|class|enum)\s+([A-Za-z_$][\w$]*)/g;

/** Exported interface and type-alias names of one source text. */
function typeNames(source: string): string[] {
  return [...stripComments(source).matchAll(DECLARATION)]
    .filter((m) => m[1] === 'interface' || m[1] === 'type')
    .map((m) => m[2] ?? '');
}

/** Names exported by `file`, following `export * from './x'`. */
function exportedNames(file: string, seen = new Set<string>()): Set<string> {
  const names = new Set<string>();
  if (seen.has(file)) return names;
  seen.add(file);
  const source = stripComments(readFileSync(file, 'utf8'));
  for (const m of source.matchAll(DECLARATION)) names.add(m[2] ?? '');
  for (const m of source.matchAll(/export\s+(?:type\s+)?\{([^}]*)\}/g)) {
    for (const part of (m[1] ?? '').split(',')) {
      const piece = part.trim().replace(/^type\s+/, '');
      const name = piece.split(/\s+as\s+/).pop()?.trim();
      if (name) names.add(name);
    }
  }
  for (const m of source.matchAll(/export\s+\*\s+as\s+([A-Za-z_$][\w$]*)\s+from/g)) names.add(m[1] ?? '');
  for (const m of source.matchAll(/export\s+\*\s+from\s*['"](\.[^'"]*)['"]/g)) {
    const base = resolve(dirname(file), m[1] ?? '');
    const target = [`${base}.ts`, join(base, 'index.ts')].find((p) => existsSync(p));
    if (target) for (const n of exportedNames(target, seen)) names.add(n);
  }
  return names;
}

const NUMBER = '-?\\d+(?:\\.\\d+)?(?:e[+-]?\\d+)?';

/** Rows of a table whose first cell is a backticked key and whose second cell is a number. */
function tuningTable(text: string): Record<string, number> {
  const out: Record<string, number> = {};
  const row = new RegExp(`^\\|\\s*\`(\\w+)\`\\s*\\|\\s*(${NUMBER})\\s*\\|`, 'i');
  for (const line of text.split('\n')) {
    const m = row.exec(line);
    if (m?.[1] && m[2] !== undefined) out[m[1]] = Number(m[2]);
  }
  return out;
}

/** Compile `code` as a module in the repo's strict setup. Returns compiler output; '' means clean. */
function compileSnippet(code: string): string {
  const cache = join(ROOT, 'node_modules/.cache');
  mkdirSync(cache, { recursive: true });
  const dir = mkdtempSync(join(cache, 'kit-readme-'));
  try {
    writeFileSync(join(dir, 'snippet.ts'), code);
    writeFileSync(
      join(dir, 'tsconfig.json'),
      JSON.stringify({
        extends: join(ROOT, 'tsconfig.json'),
        compilerOptions: { noEmit: true },
        include: [],
        files: ['snippet.ts'],
      }),
    );
    const tsc = join(ROOT, 'node_modules/typescript/lib/tsc.js');
    try {
      execFileSync(process.execPath, [tsc, '-p', join(dir, 'tsconfig.json')], { encoding: 'utf8', stdio: 'pipe' });
      return '';
    } catch (err) {
      const e = err as { stdout?: string; stderr?: string; message?: string };
      return `${e.stdout ?? ''}${e.stderr ?? ''}` || (e.message ?? 'tsc failed');
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

// ---------------------------------------------------------------------------
// Helper examples
// ---------------------------------------------------------------------------

describe('kit-readme helpers', () => {
  const doc = [
    '# Title',
    '',
    '## Other',
    FENCE + 'ts',
    'const nope = 1;',
    FENCE,
    '',
    '## Quick start',
    'Some words.',
    FENCE + 'ts',
    '# a comment-looking line inside the fence',
    'const yes = 2;',
    FENCE,
    '',
    '## After',
    FENCE + 'ts',
    'const later = 3;',
    FENCE,
  ].join('\n');

  it('extracts the quick-start block and ignores blocks in other sections', () => {
    expect(extractQuickStart(doc)).toBe('# a comment-looking line inside the fence\nconst yes = 2;');
  });

  it('returns null when there is no Quick start heading or no ts block under it', () => {
    expect(extractQuickStart('# T\n\n## Other\n' + FENCE + 'ts\nx\n' + FENCE)).toBeNull();
    expect(extractQuickStart('## Quick start\njust prose\n## Next\n' + FENCE + 'ts\nx\n' + FENCE)).toBeNull();
    expect(extractQuickStart('## Quick start\n' + FENCE + 'sh\nnpm i\n' + FENCE)).toBeNull();
  });

  it('section stops at a heading of the same or higher level only', () => {
    const md = '## A\nx\n### B\ny\n## C\nz';
    expect(section(md, 'A')).toBe('x\n### B\ny');
    expect(section(md, 'B')).toBe('y');
    expect(section(md, 'C')).toBe('z');
    expect(section(md, 'Missing')).toBeNull();
  });

  it('counts only code lines', () => {
    expect(codeLines('// hi\n\n  const a = 1;  \n   // more\nb();')).toEqual(['const a = 1;', 'b();']);
  });

  it('reads braced imports, aliases, type modifiers and line breaks', () => {
    const code = "import { connect, type PadLayout, DEFAULT_TUNING as T } from 'planchette';\nimport {\n  a,\n  b,\n} from 'other';";
    expect(importedNames(code, 'planchette')).toEqual(['connect', 'PadLayout', 'DEFAULT_TUNING']);
    expect(importedNames(code, 'other')).toEqual(['a', 'b']);
    expect(importedNames("import type { Pad } from 'planchette'", 'planchette')).toEqual(['Pad']);
  });

  it('lists every module specifier', () => {
    const code = "import { a } from 'planchette';\nimport './side';\nexport * from './x';\nconst m = await import('./dyn');";
    expect(moduleSpecifiers(code)).toEqual(['planchette', './side', './x', './dyn']);
  });

  it('collects exported names from the real entry file, types included', () => {
    const names = exportedNames(ENTRY);
    for (const n of ['connect', 'DEFAULT_TUNING', 'Pad', 'PadEvents', 'PadLayout', 'Tuning', 'Transport', 'Channel']) {
      expect(names.has(n), n).toBe(true);
    }
  });

  it('agrees with the runtime exports of planchette', () => {
    const names = exportedNames(ENTRY);
    for (const key of Object.keys(kit)) expect(names.has(key), key).toBe(true);
  });

  it('reads type and interface names but not values', () => {
    const src = 'export interface A {}\nexport type B = 1;\nexport const C = 1;\n// export interface Hidden {}\nexport function d() {}';
    expect(typeNames(src)).toEqual(['A', 'B']);
  });

  it('reads Tuning rows, including decimals', () => {
    const rows = '| Key | Default |\n|---|---|\n| `steerMaxDeg` | 40 | deg |\n| `smoothing` | 0.5 | x |\n| `app` | string | y |';
    expect(tuningTable(rows)).toEqual({ steerMaxDeg: 40, smoothing: 0.5 });
  });

  it('compiles a clean snippet and reports a broken one', { timeout: 60_000 }, () => {
    expect(compileSnippet("import { connect } from 'planchette';\nvoid connect;\n")).toBe('');
    const bad = compileSnippet("import { connect } from 'planchette';\nconst n: number = connect;\nvoid n;\n");
    expect(bad).toContain('snippet.ts');
  });
});

// ---------------------------------------------------------------------------
// Properties (design.md "Correctness properties")
// ---------------------------------------------------------------------------

const RUNS = { numRuns: 200 };

/** A prose line: one line, not a heading, not a fence. */
const proseLine = fc
  .string({ unit: 'grapheme-ascii', maxLength: 40 })
  .filter((l) => !l.trimStart().startsWith('#') && !isFenceLine(l));

/** A line inside a fence: anything single-line except a fence. It may look like a heading. */
const fencedLine = fc.string({ unit: 'grapheme-ascii', maxLength: 40 }).filter((l) => !isFenceLine(l));

const headingText = fc
  .string({ unit: 'grapheme-ascii', minLength: 1, maxLength: 20 })
  .filter((t) => t.trim() !== '' && !t.startsWith('#') && t.trim() !== 'Quick start' && t === t.trim());

/** Another section: a heading (levels 1 to 4), prose, and fenced blocks in assorted languages. */
const otherSection = fc
  .record({
    level: fc.integer({ min: 1, max: 4 }),
    title: headingText,
    prose: fc.array(proseLine, { maxLength: 3 }),
    blocks: fc.array(
      fc.record({ lang: fc.constantFrom('ts', 'sh', 'mermaid', ''), lines: fc.array(fencedLine, { minLength: 1, maxLength: 4 }) }),
      { maxLength: 2 },
    ),
  })
  .map((s) => [
    `${'#'.repeat(s.level)} ${s.title}`,
    ...s.prose,
    ...s.blocks.flatMap((b) => [FENCE + b.lang, ...b.lines, FENCE]),
  ]);

const quickCode = fc.array(fencedLine, { minLength: 1, maxLength: 8 });

function render(before: string[][], quick: { heading: string; prose: string[]; code: string[] }, after: string[][]): string {
  return [...before.flat(), quick.heading, ...quick.prose, FENCE + 'ts', ...quick.code, FENCE, ...after.flat()].join('\n');
}

describe('kit-readme properties', () => {
  it('Property 1 (kit-docs 1.1): extraction returns the quick-start block exactly', () => {
    fc.assert(
      fc.property(
        fc.array(otherSection, { maxLength: 3 }),
        fc.array(proseLine, { maxLength: 3 }),
        quickCode,
        fc.array(otherSection, { maxLength: 3 }),
        (before, prose, code, after) => {
          const md = render(before, { heading: '## Quick start', prose, code }, after);
          expect(extractQuickStart(md)).toBe(code.join('\n'));
        },
      ),
      RUNS,
    );
  });

  it('Property 2 (kit-docs 1.1, 1.7): ts blocks under any other heading are never the quick start', () => {
    fc.assert(
      fc.property(
        fc.array(otherSection, { maxLength: 3 }),
        fc.array(proseLine, { maxLength: 3 }),
        quickCode,
        fc.array(otherSection, { maxLength: 3 }),
        headingText,
        (before, prose, code, after, title) => {
          const md = render(before, { heading: `## ${title}`, prose, code }, after);
          expect(extractQuickStart(md)).toBeNull();
        },
      ),
      RUNS,
    );
  });

  it('Property 3 (kit-docs 1.3): import names are read back and checked against the exports', () => {
    const exported = [...exportedNames(ENTRY)].sort();
    const exportedSet = new Set(exported);
    const made = fc
      .uniqueArray(fc.stringMatching(/^[A-Z][A-Za-z]{3,10}$/), { maxLength: 4 })
      .map((names) => names.filter((n) => !exportedSet.has(n)));
    const spacer = fc.constantFrom(' ', '  ', '\n  ', '\n', '\t');
    fc.assert(
      fc.property(
        fc.subarray(exported, { minLength: 1 }),
        made,
        fc.array(fc.boolean(), { minLength: 16, maxLength: 16 }),
        spacer,
        fc.boolean(),
        (real, fake, flags, space, trailingComma) => {
          const names = [...real, ...fake];
          const body = names
            .map((n, i) => `${flags[i % 16] ? 'type ' : ''}${n}${flags[(i + 5) % 16] ? ' as Local' + i : ''}`)
            .join(`,${space}`);
          const code = `import {${space}${body}${trailingComma ? ',' : ''}${space}} from 'planchette';`;
          const read = importedNames(code, 'planchette');
          expect(read).toEqual(names);
          expect(read.filter((n) => !exportedSet.has(n))).toEqual(fake);
        },
      ),
      RUNS,
    );
  });

  it('Property 4 (kit-docs 1.2): the code line count ignores blank and comment lines', () => {
    const codeLine = fc
      .string({ unit: 'grapheme-ascii', minLength: 1, maxLength: 30 })
      .filter((l) => l.trim() !== '' && !l.trim().startsWith('//') && l === l.trim());
    const filler = fc.oneof(fc.constant(''), fc.constant('   '), fc.string({ maxLength: 20 }).map((t) => `// ${t.replace(/\n/g, ' ')}`));
    fc.assert(
      fc.property(
        fc.array(codeLine, { maxLength: 8 }),
        fc.array(fc.array(filler, { maxLength: 3 }), { minLength: 9, maxLength: 9 }),
        (lines, fillers) => {
          const mixed = lines.flatMap((l, i) => [...(fillers[i] ?? []), l]).concat(fillers[8] ?? []);
          expect(codeLines(mixed.join('\n'))).toEqual(lines);
        },
      ),
      RUNS,
    );
  });

  it('Property 5 (kit-docs 3.3): a Tuning table reads back to the values it was written from', () => {
    const value = fc.double({ noNaN: true, noDefaultInfinity: true }).map((v) => (v === 0 ? 0 : v));
    const keys = Object.keys(DEFAULT_TUNING);
    fc.assert(
      fc.property(fc.array(value, { minLength: keys.length, maxLength: keys.length }), (values) => {
        const expected = Object.fromEntries(keys.map((k, i) => [k, values[i] ?? 0]));
        const rows = keys.map((k) => `| \`${k}\` | ${String(expected[k])} | unit | what it does |`);
        const text = ['| Key | Default | Unit | Effect |', '|---|---|---|---|', ...rows].join('\n');
        expect(tuningTable(text)).toEqual(expected);
      }),
      RUNS,
    );
  });
});

// ---------------------------------------------------------------------------
// The guide itself
// ---------------------------------------------------------------------------

const README_PATH = join(ROOT, 'kit/README.md');
const readme = existsSync(README_PATH) ? readFileSync(README_PATH, 'utf8') : '';

describe('kit/README.md quick start', () => {
  it('exists', () => {
    expect(existsSync(README_PATH), 'kit/README.md is missing').toBe(true);
  });

  const quick = extractQuickStart(readme);

  it('has exactly one ts block under "Quick start" (1.1, 1.7)', () => {
    const body = section(readme, 'Quick start');
    expect(body, 'no "Quick start" heading').not.toBeNull();
    expect(fencedBlocks(body ?? '', 'ts')).toHaveLength(1);
    expect(quick, 'quick-start block not found').not.toBeNull();
  });

  it('is about ten lines: at most 15 lines of code (1.2)', () => {
    expect(codeLines(quick ?? '').length).toBeGreaterThan(0);
    expect(codeLines(quick ?? '').length).toBeLessThanOrEqual(15);
  });

  it('imports only from planchette, and only names planchette exports (1.3)', () => {
    const code = quick ?? '';
    expect(moduleSpecifiers(code).length).toBeGreaterThan(0);
    expect(new Set(moduleSpecifiers(code))).toEqual(new Set(['hallowand']));
    const imported = importedNames(code, 'hallowand');
    expect(imported.length).toBeGreaterThan(0);
    const exported = exportedNames(ENTRY);
    expect(imported.filter((n) => !exported.has(n))).toEqual([]);
  });

  it('shows connect, the four gesture events, display and vibrate (1.4)', () => {
    const code = quick ?? '';
    expect(code).toMatch(/\bconnect\(\{/);
    expect(code).toMatch(/\bapp:/);
    expect(code).toMatch(/\blayout:/);
    for (const event of ['tilt', 'point', 'shake', 'zone']) {
      expect(code, `pad.on('${event}')`).toMatch(new RegExp(`\\.on\\('${event}'`));
    }
    expect(code).toMatch(/\.display\(/);
    expect(code).toMatch(/\.vibrate\(/);
  });

  it('has no console call, no any and no ts-ignore (1.5)', () => {
    const code = quick ?? '';
    expect(code).not.toMatch(/\bconsole\b/);
    expect(code).not.toMatch(/\bany\b/);
    expect(code).not.toMatch(/@ts-(ignore|expect-error|nocheck)/);
  });

  it('compiles under strict TypeScript against the kit (1.6)', { timeout: 60_000 }, () => {
    expect(quick).not.toBeNull();
    expect(compileSnippet(quick ?? '')).toBe('');
  });

  it('the checks can fail: a wrong event name does not compile, an unknown import is reported', { timeout: 60_000 }, () => {
    const code = quick ?? '';
    expect(code).toContain("pad.on('tilt'");
    expect(compileSnippet(code.replace("pad.on('tilt'", "pad.on('tlit'"))).not.toBe('');
    expect(compileSnippet(code.replace('({ steer })', '({ steerX })'))).not.toBe('');
    const exported = exportedNames(ENTRY);
    const bad = importedNames("import { connect, connectAll } from 'planchette';", 'planchette');
    expect(bad.filter((n) => !exported.has(n))).toEqual(['connectAll']);
  });
});

describe('kit/README.md pitch and diagram', () => {
  const afterTitle = readme.split('\n').slice(1).join('\n');
  const pitch = afterTitle.split(/\n\s*\n/).map((p) => p.trim()).find((p) => p !== '') ?? '';

  it('opens with one pitch paragraph that says what it is and what it does not need (2.1)', () => {
    expect(pitch.startsWith('#')).toBe(false);
    expect(pitch).not.toContain('\n');
    expect(pitch).toMatch(/phone/i);
    expect(pitch).toMatch(/motion controller/i);
    expect(pitch).toMatch(/no app/i);
    expect(pitch).toMatch(/no account/i);
    expect(pitch).toMatch(/no server/i);
  });

  const diagrams = fencedBlocks(readme, 'mermaid');

  it('has one mermaid diagram (2.2)', () => {
    expect(diagrams).toHaveLength(1);
  });

  it('names the screen, phone, QR pairing, WebRTC data channel and screen-side recognisers (2.2)', () => {
    const d = diagrams[0] ?? '';
    for (const word of ['screen', 'phone', 'QR', 'WebRTC', 'data channel', 'Recognisers']) {
      expect(d, word).toContain(word);
    }
  });

  it('shows both directions of traffic (2.3)', () => {
    const d = diagrams[0] ?? '';
    for (const word of ['motion frames', 'zone events', 'layout', 'display', 'vibrate']) {
      expect(d, word).toContain(word);
    }
  });
});

describe('kit/README.md reference', () => {
  const typesSource = readFileSync(join(ROOT, 'kit/src/types.ts'), 'utf8');
  const stripped = stripComments(typesSource);

  /** Member names of an exported interface, read from the source text. */
  function members(iface: string): string[] {
    const m = new RegExp(`export interface ${iface}(?:<[^>]*>)?\\s*\\{([\\s\\S]*?)\\n\\}`).exec(stripped);
    expect(m, `interface ${iface} not found in types.ts`).not.toBeNull();
    const found = [...(m?.[1] ?? '').matchAll(/^\s{2}(?:readonly\s+)?(\w+)\s*[?(<:]/gm)].map((x) => x[1] ?? '');
    expect(found.length, `no members read from ${iface}`).toBeGreaterThan(0);
    return found;
  }

  it('reads the member lists it checks (guards the reader itself)', () => {
    expect(members('PadEvents')).toEqual(['tilt', 'point', 'shake', 'zone', 'status', 'raw']);
    expect(members('Pad')).toEqual(['kind', 'status', 'on', 'layout', 'display', 'vibrate', 'recenter', 'close']);
    expect(members('ZoneSpec')).toEqual(['id', 'label', 'area', 'mode']);
    expect(members('PadLayout')).toEqual(['orientation', 'gestures', 'title', 'theme', 'zones', 'display']);
  });

  const mentioned = (name: string): boolean => new RegExp(`\\b${name}\\b`).test(readme);

  it('mentions every interface and type alias exported by types.ts (3.1, 3.6)', () => {
    const names = typeNames(typesSource);
    expect(names.length).toBeGreaterThan(10);
    expect(names.filter((n) => !mentioned(n))).toEqual([]);
  });

  it('mentions DEFAULT_TUNING and connect (3.1)', () => {
    expect(mentioned('DEFAULT_TUNING')).toBe(true);
    expect(readme).toMatch(/`connect\(options: ConnectOptions\): Promise<Pad>`/);
  });

  it('lists every key of PadEvents, with its payload fields (3.2)', () => {
    const rows = readme.split('\n');
    for (const key of members('PadEvents')) {
      expect(rows.some((r) => r.startsWith(`| \`${key}\` |`)), `PadEvents.${key}`).toBe(true);
    }
    for (const field of ['steer', 'pitch', 'x', 'y', 'onScreen', 'strength', 'id', 'phase']) {
      expect(readme, field).toMatch(new RegExp(`\\b${field}\\b`));
    }
  });

  it('lists every Pad member (3.2)', () => {
    const rows = readme.split('\n');
    for (const key of members('Pad')) {
      expect(rows.some((r) => r.startsWith(`| \`${key}`)), `Pad.${key}`).toBe(true);
    }
  });

  it('lists every field of ConnectOptions, PadLayout, ZoneSpec and DisplaySpec (3.2)', () => {
    const rows = readme.split('\n');
    for (const iface of ['ConnectOptions', 'PadLayout', 'ZoneSpec', 'DisplaySpec']) {
      for (const key of members(iface)) {
        expect(rows.some((r) => r.startsWith(`| \`${key}\` |`)), `${iface}.${key}`).toBe(true);
      }
    }
  });

  it('has a Tuning table whose defaults equal DEFAULT_TUNING (3.3)', () => {
    const body = section(readme, 'Tuning');
    expect(body, 'no Tuning section').not.toBeNull();
    expect(tuningTable(body ?? '')).toEqual({ ...DEFAULT_TUNING });
  });

  it('says in words what each Tuning value does and its unit (3.4, 3.5)', () => {
    const rows = (section(readme, 'Tuning') ?? '').split('\n');
    const affects: Record<string, string> = {
      steerMaxDeg: 'tilt',
      steerDeadDeg: 'tilt',
      pointYawDeg: 'point',
      pointPitchDeg: 'point',
      smoothing: 'point',
      shakeThreshold: 'shake',
    };
    const units: Record<string, RegExp> = {
      steerMaxDeg: /\| degrees \|/,
      steerDeadDeg: /\| degrees \|/,
      pointYawDeg: /\| degrees \|/,
      pointPitchDeg: /\| degrees \|/,
      smoothing: /\| 0 to 1 \|/,
      shakeThreshold: /\| m\/s² \|/,
    };
    expect(Object.keys(affects).sort()).toEqual(Object.keys(DEFAULT_TUNING).sort());
    for (const [key, gesture] of Object.entries(affects)) {
      const row = rows.find((r) => r.startsWith(`| \`${key}\` |`)) ?? '';
      expect(row, key).toMatch(units[key] ?? /$^/);
      expect(row, key).toContain(`Affects \`${gesture}\`.`);
      expect(row.split('|')[4]?.trim().length ?? 0, key).toBeGreaterThan(30);
    }
  });
});

describe('kit/README.md "How the phone reads motion"', () => {
  const body = section(readme, 'How the phone reads motion') ?? '';
  const sensors = readFileSync(join(ROOT, '.kiro/steering/sensors.md'), 'utf8');
  const squash = (t: string): string => t.replace(/\s+/g, ' ').trim();

  /** Formula lines of sensors.md: `name = ...` lines inside code fences, without trailing comments. */
  function formulaLines(): Map<string, string> {
    const out = new Map<string, string>();
    for (const block of fencedBlocks(sensors, '')) {
      for (const raw of block.split('\n')) {
        const line = raw.replace(/\s*\/\/.*$/, '').trimEnd();
        const m = /^(\w+(?:\[\d\])?)\s*=\s*\S/.exec(line);
        if (m?.[1]) out.set(m[1], line);
      }
    }
    return out;
  }

  it('exists and links to sensors.md (4.1)', () => {
    expect(body.length).toBeGreaterThan(0);
    expect(body).toContain('](../.kiro/steering/sensors.md)');
  });

  it('says iPhone needs a tap, Android does not, and that the kit feature-detects (4.2)', () => {
    expect(body).toMatch(/iPhone needs one tap/);
    expect(body).toMatch(/requestPermission\(\)/);
    expect(body).toMatch(/Android has no such call/);
    expect(body).toMatch(/never looks at the user agent/);
  });

  it('says acceleration signs differ and orientation comes from beta and gamma (4.3)', () => {
    expect(body).toMatch(/opposite sign to Android/);
    expect(body).toMatch(/never works out orientation from acceleration/);
    expect(body).toMatch(/`beta` and `gamma`/);
  });

  it('says alpha is relative and everything is measured from a calibrated zero (4.4)', () => {
    expect(body).toMatch(/`alpha` is not north/);
    expect(body).toMatch(/calibrated zero/);
    expect(body).toContain('pad.recenter()');
  });

  it('shows the up formula exactly as sensors.md writes it (4.5, 4.7)', () => {
    const upLine = formulaLines().get('up');
    expect(upLine, 'sensors.md has no `up = (...)` line').toBeDefined();
    expect(body.split('\n')).toContain(upLine);
  });

  it('shows the tilt and point formulas in the same terms as sensors.md (4.6)', () => {
    const lines = formulaLines();
    for (const name of ['steerAngle', 'pitchAngle', 'dYaw', 'dPitch', 'x', 'y']) {
      const line = lines.get(name);
      expect(line, `sensors.md line for ${name}`).toBeDefined();
      expect(squash(body), name).toContain(squash(line ?? ''));
    }
  });

  it('gives the shake rule as sensors.md writes it, and the 400 ms limit (4.6)', () => {
    const m = /`(strength = clamp\([^`]*\))`/.exec(sensors);
    expect(m, 'shake rule not found in sensors.md').not.toBeNull();
    expect(squash(body)).toContain(squash(m?.[1] ?? ''));
    expect(body).toMatch(/at most once every 400 ms/);
  });

  it('uses the same numbers as sensors.md and the code (4.6)', () => {
    expect(sensors).toContain('70°');
    expect(body).toContain('70°');
    expect(sensors).toContain('400 ms');
  });
});

describe('kit/README.md "Testing your app"', () => {
  const body = section(readme, 'Testing your app') ?? '';
  const example = fencedBlocks(body, 'ts')[0] ?? '';
  const transportIndex = join(ROOT, 'kit/src/transport/index.ts');

  /** The example's import path as written, resolved from tests/unit (where such a test lives). */
  function relativeImports(): string[] {
    return moduleSpecifiers(example).filter((m) => m.startsWith('.'));
  }

  it('describes the virtual phone, loopbackTransport(), broadcastTransport() and ?dev=tabs (5.1, 5.2, 5.3)', () => {
    expect(body.length).toBeGreaterThan(0);
    expect(body).toContain('No phone? Borrow a ghost one.');
    expect(body).toMatch(/keyboard-and-mouse path for both example apps/);
    expect(body).toContain('`loopbackTransport()`');
    expect(body).toContain('`broadcastTransport()`');
    expect(body).toContain('?dev=tabs');
    expect(body).toMatch(/opens the pad page for this room in a second tab/);
  });

  it('shows loopbackTransport passed to connect through options.transport (5.4)', () => {
    expect(example).not.toBe('');
    expect(example).toMatch(/connect\(\{[^}]*\btransport\b[^}]*\}\)/);
    expect(example).toMatch(/\bloopbackTransport\(\)/);
  });

  it('imports the transports from a kit/src/transport path that exists, and that exports the names used (5.4)', () => {
    const rel = relativeImports();
    expect(rel).toHaveLength(1);
    const target = resolve(ROOT, 'tests/unit', rel[0] ?? '');
    expect(target).toBe(join(ROOT, 'kit/src/transport'));
    expect(existsSync(transportIndex)).toBe(true);
    const names = importedNames(example, rel[0] ?? '');
    expect(names.length).toBeGreaterThan(0);
    const exported = exportedNames(transportIndex);
    expect(names.filter((n) => !exported.has(n))).toEqual([]);
    expect(importedNames(example, 'hallowand').filter((n) => !exportedNames(ENTRY).has(n))).toEqual([]);
  });

  it('compiles under strict TypeScript, with the relative import pointed at this repo (5.4)', { timeout: 60_000 }, () => {
    const code = example.replace("'../../kit/src/transport'", JSON.stringify(join(ROOT, 'kit/src/transport')));
    expect(code).not.toBe(example);
    expect(compileSnippet(code)).toBe('');
  });

  it('sends a hello that the protocol decoder accepts (5.4)', () => {
    const m = /JSON\.stringify\((\{ k: 'hello'[^;]*\})\)\)/.exec(example);
    expect(m, 'no hello message in the example').not.toBeNull();
    const json = (m?.[1] ?? '').replace(/(\w+):/g, '"$1":').replace(/'/g, '"');
    const msg = JSON.parse(json) as { v: number };
    expect(msg.v).toBe(PROTOCOL_VERSION);
    expect(decode(JSON.stringify(msg)).ok).toBe(true);
  });

  it('sends a zone message that the protocol decoder accepts (5.4)', () => {
    const m = /JSON\.stringify\((\{ k: 'zone'[^;]*\})\)\)/.exec(example);
    expect(m, 'no zone message in the example').not.toBeNull();
    const json = (m?.[1] ?? '').replace(/(\w+):/g, '"$1":').replace(/'/g, '"');
    expect(decode(json).ok).toBe(true);
  });

  it('says plainly that the transports are not exported from planchette (5.5)', () => {
    expect(body).toMatch(/`loopbackTransport` and `broadcastTransport` are not exported from `(hallowand|planchette)`/);
    const exported = exportedNames(ENTRY);
    expect(exported.has('loopbackTransport')).toBe(false);
    expect(exported.has('broadcastTransport')).toBe(false);
  });
});

describe('kit/README.md "Limits"', () => {
  const body = section(readme, 'Limits') ?? '';
  const items = body.split('\n').filter((l) => l.startsWith('- '));

  it('lists the four limits, each with a bold name (6.1)', () => {
    expect(items).toHaveLength(4);
    expect(body).toMatch(/\*\*One phone per screen\.\*\*/);
    expect(body).toMatch(/\*\*iOS has no vibration\.\*\*/);
    expect(body).toMatch(/\*\*Motion needs HTTPS\.\*\*/);
    expect(body).toMatch(/\*\*Strict Wi-Fi can block WebRTC\.\*\*/);
  });

  it('says what to do about each (6.2)', () => {
    const advice: Array<[string, RegExp]> = [
      ['One phone', /open the app on two screens/],
      ['iOS has no vibration', /Do not make vibration the only feedback/],
      ['HTTPS', /npm run dev:lan/],
      ['Strict Wi-Fi', /hotspot/],
    ];
    for (const [name, re] of advice) {
      const item = items.find((l) => l.includes(name)) ?? '';
      expect(item, name).toMatch(re);
    }
  });
});

describe('kit/README.md "Worked examples"', () => {
  const body = section(readme, 'Worked examples') ?? '';

  it('links to both apps and says which gestures each shows (7.1)', () => {
    expect(body).toContain('](../apps/last-ride/)');
    expect(body).toContain('](../apps/clicker/)');
    const lastRide = body.split('\n').find((l) => l.includes('apps/last-ride')) ?? '';
    const clicker = body.split('\n').find((l) => l.includes('apps/clicker')) ?? '';
    for (const g of ['`tilt`', '`shake`', 'hold zones']) expect(lastRide, g).toContain(g);
    for (const g of ['`point`', 'tap zones', 'hold zones', 'notes']) expect(clicker, g).toContain(g);
  });

  it('every relative link in the guide points at something that exists (7.2)', () => {
    const links = [...readme.matchAll(/\]\((?!https?:|#|mailto:)([^)\s]+)\)/g)].map((m) => (m[1] ?? '').split('#')[0] ?? '');
    expect(links.length).toBeGreaterThanOrEqual(3);
    for (const link of links) expect(existsSync(resolve(ROOT, 'kit', link)), link).toBe(true);
  });
});

describe('kit/README.md style and rules', () => {
  const lines = readme.split('\n');
  const prose = lines.filter((_, i) => {
    // Everything outside fenced blocks.
    let fenced = false;
    for (let j = 0; j <= i; j++) if (isFenceLine(lines[j] ?? '')) fenced = !fenced;
    return !fenced && !isFenceLine(lines[i] ?? '');
  });
  const exported = exportedNames(ENTRY);
  const ALLOWED = new Set(['Hallowand', 'WebRTC', 'HTTPS', 'Wi-Fi', 'QR', 'Pad', 'PadEvents', 'ConnectOptions']);

  it('has no emoji (8.1)', () => {
    expect(readme).not.toMatch(/\p{Extended_Pictographic}/u);
  });

  it('has no exclamation marks outside code (8.1)', () => {
    expect(prose.filter((l) => l.includes('!'))).toEqual([]);
  });

  it('is English: prose uses Latin letters, plus the Greek angle names from sensors.md (8.1)', () => {
    const letters = prose.join('\n').match(/\p{L}/gu) ?? [];
    const nonLatin = letters.filter((c) => !/[A-Za-z]/.test(c) && !/^[αβγ]$/.test(c));
    expect(nonLatin).toEqual([]);
  });

  it('uses sentence-case headings (8.1)', () => {
    const headings = lines.filter((l, i) => headingLevel(l) > 0 && prose.includes(l) && i >= 0);
    expect(headings.length).toBeGreaterThanOrEqual(10);
    for (const h of headings) {
      const words = h.replace(/^#+\s+/, '').replace(/`[^`]*`/g, '').split(/[\s,()]+/).filter(Boolean);
      for (const w of words.slice(1)) {
        const ok = !/^[A-Z]/.test(w) || exported.has(w) || ALLOWED.has(w);
        expect(ok, `"${w}" in heading "${h}"`).toBe(true);
      }
    }
  });

  it('contains no secret or key (8.1)', () => {
    expect(readme).not.toMatch(/AKIA[0-9A-Z]{16}|gh[pousr]_[A-Za-z0-9]{20,}|sk-[A-Za-z0-9]{20,}|-----BEGIN [A-Z ]*PRIVATE KEY-----|xox[abp]-[A-Za-z0-9-]{10,}/);
  });

  it('points at kit/src only through the transport folder and the entry (8.2)', () => {
    const mentioned = [...readme.matchAll(/kit\/src\/[\w./-]*/g)].map((m) => m[0].replace(/\/$/, ''));
    expect(mentioned.length).toBeGreaterThan(0);
    for (const m of mentioned) expect(['kit/src', 'kit/src/transport'], m).toContain(m);
  });

  it('is the guide the issue asks for: every required section is present (2 to 7)', () => {
    for (const h of [
      'Quick start',
      'Reference',
      'Tuning',
      'How the phone reads motion',
      'Testing your app',
      'Limits',
      'Worked examples',
    ]) {
      expect(section(readme, h), h).not.toBeNull();
    }
  });
});
