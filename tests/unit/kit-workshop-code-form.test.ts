import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { KIT_IMPORT, codeForm, readLayoutLiteral, writeCode } from '../../kit/src/workshop/codegen';
import { COPY } from '../../kit/src/workshop/copy';
import { MOTIONS, presetDesign, reduceDesign, toLayout, type DesignAction, type PresetId } from '../../kit/src/workshop/model';
import { kitModuleUrl, starterScript } from '../../kit/src/workshop/starter';

// The code tab's two forms: "Any page" and "This repo".
// Spec: .kiro/specs/kit-workshop/ (requirement 11; property 7).

const KIT = 'https://hallowand.vercel.app/kit/hallowand.js';

/** Build the code as an async module body, without running it. Throws on a syntax error. */
function parse(code: string): void {
  const body = code.replace(/^import \{ connect \} from .*;$/m, 'const connect = null;');
  const AsyncFunction = Object.getPrototypeOf(async () => {}).constructor as new (body: string) => unknown;
  new AsyncFunction(body);
}

describe('kitModuleUrl', () => {
  it('is the built module on a site, and the source entry in development', () => {
    expect(kitModuleUrl('https://hallowand.vercel.app', false)).toBe(KIT);
    expect(kitModuleUrl('http://127.0.0.1:5176/', false)).toBe('http://127.0.0.1:5176/kit/hallowand.js');
    expect(kitModuleUrl('http://localhost:5173', true)).toBe('http://localhost:5173/kit/src/standalone.ts');
  });

  it('is the one address the starter page imports from', () => {
    const url = kitModuleUrl('https://hallowand.vercel.app', false);
    expect(starterScript(presetDesign('wheel'), url)).toContain(`import { connect } from '${url}';`);
  });
});

describe('Any page (requirement 11.2, 11.3)', () => {
  it('imports the hosted kit, runs as plain JavaScript, and says where it goes', () => {
    for (const preset of ['wheel', 'remote', 'blank'] as const) {
      const shown = codeForm('any', presetDesign(preset), KIT);
      expect(shown.code.split('\n')[0]).toBe(`import { connect } from '${KIT}';`);
      expect(() => parse(shown.code)).not.toThrow();
      expect(new Function(`return (${readLayoutLiteral(shown.code) ?? ''});`)()).toEqual(toLayout(presetDesign(preset)));
      expect(shown.file).toBe('your-page.html');
      expect(shown.where).toEqual(COPY.whereAny);
    }
  });

  it('has no TypeScript-only syntax', () => {
    const code = codeForm('any', presetDesign('wheel'), KIT).code;
    expect(code).not.toMatch(/\bas const\b|: (string|number|boolean)\b|\binterface\b|\btype \w+ =|<[A-Z]\w*>/);
  });

  it('steps say to paste it in a module script on any page, then open and scan', () => {
    expect(COPY.whereAny[0]).toContain('<script type="module">');
    expect(COPY.whereAny.join(' ')).toMatch(/Open the page/);
    expect(COPY.whereAny.join(' ')).toMatch(/Scan/);
  });
});

describe('This repo (requirement 11.4)', () => {
  it('is the code, label and steps from before', () => {
    const design = presetDesign('remote');
    const shown = codeForm('repo', design, KIT);
    expect(shown.code).toBe(writeCode(design));
    expect(shown.code.split('\n')[0]).toBe(`import { connect } from '${KIT_IMPORT}';`);
    expect(shown.file).toBe('main.ts');
    expect(shown.where).toEqual(COPY.where);
  });
});

describe('Property 7: both forms carry the same design', () => {
  const preset = fc.constantFrom<PresetId>('wheel', 'remote', 'blank');
  const action: fc.Arbitrary<DesignAction> = fc.oneof(
    fc.string({ maxLength: 30 }).map((name) => ({ type: 'app', name }) as const),
    fc.constantFrom('portrait', 'landscape').map((value) => ({ type: 'orientation', value }) as const),
    fc.record({ motion: fc.constantFrom(...MOTIONS), on: fc.boolean() }).map((r) => ({ type: 'motion', ...r }) as const),
    fc.constant({ type: 'add-zone' } as const),
    fc.record({ index: fc.integer({ min: 0, max: 6 }), label: fc.string({ maxLength: 20 }) }).map((r) => ({ type: 'zone-label', ...r }) as const),
    fc.constant({ type: 'add-readout' } as const),
    fc.integer({ min: 0, max: 6 }).map((index) => ({ type: 'remove-zone', index }) as const),
  );
  const design = fc.tuple(preset, fc.array(action, { maxLength: 30 })).map(([p, a]) => a.reduce(reduceDesign, presetDesign(p)));
  const url = fc.constantFrom(KIT, 'http://127.0.0.1:5176/kit/hallowand.js', "https://it's.example/kit/hallowand.js");

  it('parses, imports from the address, and differs only in the import line', () => {
    fc.assert(
      fc.property(design, url, (d, kitUrl) => {
        const any = codeForm('any', d, kitUrl).code;
        const repo = codeForm('repo', d, kitUrl).code;
        parse(any);
        expect(new Function(`return (${readLayoutLiteral(any) ?? ''});`)()).toEqual(toLayout(d));
        expect(new Function(`return ${any.split('\n')[0]?.replace(/^import \{ connect \} from (.*);$/, '$1')};`)()).toBe(kitUrl);
        expect(any.split('\n').slice(1)).toEqual(repo.split('\n').slice(1));
      }),
      { numRuns: 300 },
    );
  });
});
