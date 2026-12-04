import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { writeCode } from '../../kit/src/workshop/codegen';
import { presetDesign, reduceDesign, type DesignAction } from '../../kit/src/workshop/model';

// The code the Workshop shows must compile against the kit, with the repo's own settings.
// `typescript` 7 has no JavaScript compiler API, so the files are compiled by running the
// `tsc` binary on a temporary folder, as tests/unit/kit-readme.test.ts does.
// Spec: .kiro/specs/kit-workshop/ (requirement 6.4).

const ROOT = process.cwd();

/** Compile each file as a module in the repo's strict setup. Returns compiler output; '' means clean. */
function compile(files: Record<string, string>): string {
  const cache = join(ROOT, 'node_modules/.cache');
  mkdirSync(cache, { recursive: true });
  const dir = mkdtempSync(join(cache, 'kit-workshop-'));
  try {
    for (const [name, code] of Object.entries(files)) writeFileSync(join(dir, name), code);
    writeFileSync(
      join(dir, 'tsconfig.json'),
      JSON.stringify({
        extends: join(ROOT, 'tsconfig.json'),
        compilerOptions: { noEmit: true },
        include: [],
        files: Object.keys(files),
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

const EDITS: DesignAction[] = [
  { type: 'add-zone' },
  { type: 'zone-mode', index: 1, mode: 'hold' },
  { type: 'zone-label', index: 1, label: "Don't 'quote' me" },
  { type: 'add-readout' },
  { type: 'readout-kind', index: 0, kind: 'meter' },
  { type: 'add-readout' },
  { type: 'readout-label', index: 1, label: '2nd place' },
  { type: 'motion', motion: 'point', on: true },
  { type: 'motion', motion: 'tilt', on: true },
  { type: 'motion', motion: 'shake', on: true },
];

describe('the written code type-checks', () => {
  it('for every preset and an edited design', () => {
    const edited = EDITS.reduce(reduceDesign, presetDesign('blank'));
    const out = compile({
      'wheel.ts': writeCode(presetDesign('wheel')),
      'remote.ts': writeCode(presetDesign('remote')),
      'blank.ts': writeCode(presetDesign('blank')),
      'edited.ts': writeCode(edited),
    });
    expect(out).toBe('');
  }, 120000);

  it('a broken file is caught, so the check above means something', () => {
    const out = compile({ 'broken.ts': "import { connect } from 'planchette';\nawait connect({ app: 1 });\n" });
    expect(out).toMatch(/error TS/);
  }, 120000);
});
