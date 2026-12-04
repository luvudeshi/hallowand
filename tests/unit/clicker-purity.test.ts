import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// Requirement 10 (clicker-logic): the logic folder is pure, and both folders obey the import rules in structure.md.

const root = join(import.meta.dirname, '../../apps/clicker/src');

function sources(folder: string): Array<{ name: string; code: string }> {
  const dir = join(root, folder);
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => f.endsWith('.ts'))
    .map((f) => ({ name: `${folder}/${f}`, code: stripComments(readFileSync(join(dir, f), 'utf8')) }));
}

function stripComments(code: string): string {
  return code.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\s\/\/.*$/gm, '');
}

function importSpecifiers(code: string): string[] {
  const found: string[] = [];
  for (const m of code.matchAll(/(?:import|export)\s[^;]*?from\s+['"]([^'"]+)['"]/g)) found.push(m[1] ?? '');
  for (const m of code.matchAll(/import\s*\(\s*['"]([^'"]+)['"]\s*\)/g)) found.push(m[1] ?? '');
  for (const m of code.matchAll(/import\s+['"]([^'"]+)['"]/g)) found.push(m[1] ?? '');
  return found;
}

describe('clicker folder rules', () => {
  const logic = sources('logic');
  const pdf = sources('pdf');

  it('finds the files it is meant to check', () => {
    expect(logic.length).toBeGreaterThanOrEqual(7);
    expect(pdf.map((f) => f.name)).toContain('pdf/load-pdf.ts');
  });

  it('logic imports only its own siblings', () => {
    for (const { name, code } of logic) {
      for (const spec of importSpecifiers(code)) {
        expect(spec, `${name} imports ${spec}`).toMatch(/^\.\/[a-z-]+$/);
      }
    }
  });

  it('logic does not touch the DOM, storage globals or a clock', () => {
    const forbidden = /\b(document|window|navigator|localStorage|sessionStorage|fetch|XMLHttpRequest|setTimeout|setInterval|requestAnimationFrame)\b|\bDate\.now\b|\bperformance\.now\b|\bnew Date\b|\bMath\.random\b/;
    for (const { name, code } of logic) {
      expect(forbidden.test(code), `${name} uses a platform API`).toBe(false);
    }
  });

  it('only the pdf loader imports pdfjs-dist', () => {
    for (const { name, code } of [...logic, ...pdf]) {
      const usesPdfjs = importSpecifiers(code).some((s) => s.startsWith('pdfjs-dist'));
      expect(usesPdfjs, name).toBe(name === 'pdf/load-pdf.ts');
    }
  });

  it('neither folder reaches into kit internals, the other app, or the network', () => {
    for (const { name, code } of [...logic, ...pdf]) {
      for (const spec of importSpecifiers(code)) {
        expect(spec, `${name} imports ${spec}`).not.toMatch(/kit\/src|last-ride|^https?:/);
      }
      // The one same-origin fetch is the bundled sample deck.
      const fetches = /\bfetch\s*\(/.test(code);
      expect(fetches, `${name} uses fetch`).toBe(name === 'pdf/sample-deck.ts');
      expect(/XMLHttpRequest|WebSocket|sendBeacon/.test(code), `${name} uses the network`).toBe(false);
    }
  });

  it('has no any, ts-ignore or console output', () => {
    for (const { name, code } of [...logic, ...pdf]) {
      expect(/:\s*any\b|\bas any\b|<any>|@ts-ignore|console\./.test(code), name).toBe(false);
    }
  });

  it('logic index re-exports every logic module', () => {
    const index = logic.find((f) => f.name === 'logic/index.ts');
    expect(index).toBeDefined();
    const exported = importSpecifiers(index?.code ?? '');
    const others = logic.map((f) => f.name.replace('logic/', '').replace('.ts', '')).filter((n) => n !== 'index');
    expect(exported.sort()).toEqual(others.map((n) => `./${n}`).sort());
  });
});
