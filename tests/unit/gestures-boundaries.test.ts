import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

// kit-gestures requirement 9: module boundaries and quality rules, checked on the source text.

const KIT = resolve(import.meta.dirname, '../../kit/src');
const FOLDERS = ['filters', 'sensors', 'gestures'];
/** The only files that may touch the browser. */
const DOM_FILES = new Set(['sensors/read-motion.ts', 'sensors/permission.ts']);

function sources(): Array<{ file: string; text: string }> {
  return FOLDERS.flatMap((dir) =>
    readdirSync(join(KIT, dir))
      .filter((f) => f.endsWith('.ts'))
      .map((f) => ({ file: `${dir}/${f}`, text: readFileSync(join(KIT, dir, f), 'utf8') })),
  );
}

/** Drop comments so that prose such as "no console output" is not flagged. */
const code = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');

describe('kit-gestures module boundaries', () => {
  it('finds the source files', () => {
    expect(sources().length).toBeGreaterThanOrEqual(15);
  });

  it('imports only from types.ts and the three folders (9.3)', () => {
    for (const { file, text } of sources()) {
      for (const m of code(text).matchAll(/from\s+['"]([^'"]+)['"]/g)) {
        const spec = m[1] as string;
        expect(spec.startsWith('.'), `${file} imports a package: ${spec}`).toBe(true);
        const target = relative(KIT, resolve(KIT, file, '..', spec));
        const ok = target === 'types' || FOLDERS.some((d) => target === d || target.startsWith(`${d}/`));
        expect(ok, `${file} imports ${spec}`).toBe(true);
      }
    }
  });

  it('uses no any, ts-ignore or console (9.4)', () => {
    for (const { file, text } of sources()) {
      const c = code(text);
      expect(/:\s*any\b|<any>|\bas any\b|any\[\]/.test(c), `${file} uses any`).toBe(false);
      expect(text.includes('@ts-ignore'), `${file} has @ts-ignore`).toBe(false);
      expect(/\bconsole\./.test(c), `${file} writes to the console`).toBe(false);
    }
  });

  it('keeps DOM globals and timers out of everything but read-motion and permission (9.1, 9.2)', () => {
    for (const { file, text } of sources()) {
      if (DOM_FILES.has(file)) continue;
      expect(/\b(window|document|navigator|setTimeout|setInterval|requestAnimationFrame|performance)\b/.test(code(text)), `${file} touches the browser`).toBe(false);
    }
  });
});
