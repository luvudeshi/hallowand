import { describe, expect, it } from 'vitest';
import sample from '../../site/sample/build-your-own.ts?raw';
import { tokenise } from '../../site/sample/highlight';

// The sample is also type-checked against kit/src/types.ts by `npm run typecheck`
// (tsconfig.json includes site/**/*.ts). These tests keep its shape honest.
describe('the build-your-own sample', () => {
  const lines = sample.replace(/\r\n/g, '\n').replace(/\n$/, '').split('\n');

  it('is exactly ten lines', () => {
    expect(lines).toHaveLength(10);
  });

  it('has no line over 72 characters', () => {
    for (const line of lines) expect(line.length).toBeLessThanOrEqual(72);
  });

  it('imports from planchette and nowhere else', () => {
    const imports = [...sample.matchAll(/from\s+['"]([^'"]+)['"]/g)].map((m) => m[1]);
    expect(imports).toEqual(['planchette']);
    expect(lines[0]).toBe("import { connect } from 'planchette';");
  });

  it('calls connect() once and listens with pad.on()', () => {
    expect(sample.match(/\bconnect\(/g)).toHaveLength(1);
    expect(sample).toMatch(/\bpad\.on\('tilt'/);
  });

  it('has no console output, any or ts-ignore', () => {
    expect(sample).not.toMatch(/console\.|\bany\b|@ts-/);
  });
});

describe('tokenise', () => {
  const kinds = (source: string): string[] => tokenise(source).map((t) => `${t.kind}:${t.text}`);

  it('marks keywords, calls, strings and numbers', () => {
    expect(kinds("const pad = await connect({ app: 'A', n: 10 });")).toEqual([
      'keyword:const',
      'plain: pad = ',
      'keyword:await',
      'plain: ',
      'call:connect',
      'plain:({ app: ',
      "string:'A'",
      'plain:, n: ',
      'number:10',
      'plain: });',
    ]);
  });

  it('keeps a template string whole', () => {
    expect(kinds('x = `${steer * 10}deg`;')).toEqual(['plain:x = ', 'string:`${steer * 10}deg`', 'plain:;']);
  });

  it('marks line and block comments', () => {
    expect(kinds('a // b\nc /* d */ e')).toEqual(['plain:a ', 'comment:// b', 'plain:\nc ', 'comment:/* d */', 'plain: e']);
  });

  it('copes with a string or comment that never closes', () => {
    expect(kinds("'abc")).toEqual(["string:'abc"]);
    expect(kinds('/* abc')).toEqual(['comment:/* abc']);
    expect(kinds("'ab\\")).toEqual(["string:'ab\\"]);
    expect(tokenise('')).toEqual([]);
  });

  it('gives the sample back, character for character', () => {
    expect(tokenise(sample).map((t) => t.text).join('')).toBe(sample);
  });
});

describe('the copy button (12.5)', () => {
  it('says what it will do, then what it did', async () => {
    const { COPY_ANSWER_MS, copyLabel } = await import('../../site/sample/copy');
    expect(copyLabel('idle')).toBe('Copy');
    expect(copyLabel('done')).toBe('Copied');
    expect(copyLabel('manual')).toBe('Press Ctrl+C to copy');
    expect(COPY_ANSWER_MS).toBe(2000);
  });
});
