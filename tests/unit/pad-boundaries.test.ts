import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

// Reads the pad's own source as text. Spec: .kiro/specs/kit-pad/ (requirement 12.1 to 12.3).

const dir = resolve(process.cwd(), 'kit/src/pad');
const files = readdirSync(dir).filter((name) => name.endsWith('.ts'));
const source = (name: string): string => readFileSync(resolve(dir, name), 'utf8');
/** Code without comments, so a word in a comment is not counted. */
const code = (name: string): string => source(name).replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
const imports = (name: string): string[] => [...code(name).matchAll(/from\s+'([^']+)'|import\s+'([^']+)'/g)].map((m) => m[1] ?? m[2] ?? '');

const PURE = ['copy.ts', 'query.ts', 'geometry.ts', 'plan.ts', 'display.ts', 'reducer.ts', 'sample-layouts.ts', 'dress.ts', 'feel.ts'];
const DOM = ['view.ts', 'main.ts', 'demo.ts'];

describe('pad boundaries (kit-pad 12)', () => {
  it('knows every file in kit/src/pad', () => {
    expect([...files].sort()).toEqual([...PURE, ...DOM, 'kit-adapter.ts'].sort());
  });

  it('keeps the pure modules free of the browser, timers and the network', () => {
    const banned = /\b(document|window|navigator|localStorage|sessionStorage|setTimeout|setInterval|requestAnimationFrame|fetch|performance|Date)\b/;
    for (const name of PURE) {
      expect(code(name).match(banned)?.[0], name).toBeUndefined();
      for (const from of imports(name)) {
        expect(DOM.some((dom) => from === `./${dom.replace('.ts', '')}`), `${name} imports ${from}`).toBe(false);
        expect(from.endsWith('.css'), `${name} imports ${from}`).toBe(false);
      }
    }
  });

  it('reaches transports, sensors and the zone helper only through kit-adapter.ts', () => {
    const theirs = /^\.\.\/(transport|sensors|gestures|filters)(\/|$)/;
    for (const name of files) {
      const used = imports(name).filter((from) => theirs.test(from));
      if (name === 'kit-adapter.ts') expect(used.length).toBeGreaterThan(0);
      else expect(used, name).toEqual([]);
    }
    // The reducer takes the zone helper as an argument; it only needs the adapter's types.
    expect(code('reducer.ts')).toMatch(/import type \{[^}]*\} from '\.\/kit-adapter'/);
    expect(code('reducer.ts')).not.toMatch(/import \{[^}]*\} from '\.\/kit-adapter'/);
  });

  it('has no any, no ts-ignore and no console output other than warnings', () => {
    for (const name of files) {
      const text = source(name);
      expect(text, name).not.toMatch(/@ts-(ignore|expect-error|nocheck)/);
      expect(code(name), name).not.toMatch(/:\s*any\b|\bas any\b|<any>|any\[\]/);
      expect(code(name), name).not.toMatch(/console\.(log|info|debug|error|table|dir)\b/);
      for (const call of code(name).matchAll(/console\.warn\(([^)]*)\)/g)) {
        expect(call[1], name).toMatch(/^`\[planchette\] /);
      }
    }
  });

  it('never sends motion reliably and never sends anything else unreliably', () => {
    const reducer = code('reducer.ts');
    const sends = [...reducer.matchAll(/msg: (\w+|\{ k: '(\w+)'[^}]*\}),? ?reliable: (true|false)/g)];
    expect(sends.length).toBeGreaterThanOrEqual(4);
    for (const send of sends) {
      if (send[2] !== undefined) expect(send[3], send[0]).toBe(send[2] === 'motion' ? 'false' : 'true');
    }
  });
});
