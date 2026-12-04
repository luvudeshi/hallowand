import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import viteConfig from '../../vite.config';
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

  it('imports from hallowand and nowhere else', () => {
    const imports = [...sample.matchAll(/from\s+['"]([^'"]+)['"]/g)].map((m) => m[1]);
    expect(imports).toEqual(['hallowand']);
    expect(lines[0]).toBe("import { connect } from 'hallowand';");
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

describe('the hallowand and planchette aliases (Requirements 1, 2, 5.3)', () => {
  const root = resolve(import.meta.dirname, '../..');
  const entry = resolve(root, 'kit/src/index.ts');

  const viteAlias = async (): Promise<Record<string, string>> => {
    const config =
      typeof viteConfig === 'function'
        ? await viteConfig({ command: 'serve', mode: 'development' })
        : await viteConfig;
    return (config.resolve?.alias ?? {}) as Record<string, string>;
  };

  const tsPaths = (): Record<string, string[]> => {
    // TypeScript 7 ships no JS API (`ts.readConfigFile` is gone), so read the
    // JSONC by hand: drop comments outside strings and trailing commas.
    const text = readFileSync(resolve(root, 'tsconfig.json'), 'utf8');
    const json = text
      .replace(/("(?:[^"\\]|\\.)*")|\/\/[^\n]*|\/\*[\s\S]*?\*\//g, (_m, str?: string) => str ?? '')
      .replace(/,(\s*[}\]])/g, '$1');
    const config = JSON.parse(json) as { compilerOptions: { paths: Record<string, string[]> } };
    return config.compilerOptions.paths;
  };

  it('vite.config.ts maps both names', async () => {
    const alias = await viteAlias();
    expect(alias).toHaveProperty('hallowand');
    expect(alias).toHaveProperty('planchette');
  });

  it('tsconfig.json paths map both names', () => {
    const paths = tsPaths();
    expect(paths).toHaveProperty('hallowand');
    expect(paths).toHaveProperty('planchette');
  });

  it('vite resolves both names to the same absolute path, kit/src/index.ts', async () => {
    const alias = await viteAlias();
    expect(alias['hallowand']).toBe(alias['planchette']);
    expect(alias['hallowand']).toBe(entry);
  });

  it('tsconfig resolves both names to the same absolute path, kit/src/index.ts', () => {
    const paths = tsPaths();
    expect(paths['hallowand']).toHaveLength(1);
    expect(paths['planchette']).toHaveLength(1);
    const abs = (name: string): string => resolve(root, (paths[name] ?? [])[0] ?? '');
    expect(abs('hallowand')).toBe(abs('planchette'));
    expect(abs('hallowand')).toBe(entry);
  });
});

// Properties 3 and 4. One `tsc` run compiles the real sample plus four probe
// files with the repo's tsconfig.json (through `extends`, so `paths` and
// `strict` are the repo's own). No network, DOM or timers are involved.
describe('compiling against the kit (Properties 3 and 4)', () => {
  const root = resolve(import.meta.dirname, '../..');
  const samplePath = resolve(root, 'site/sample/build-your-own.ts');
  const snippet = (name: string, from: string): string =>
    `import { ${name} } from '${from}';\nexport const used = ${name};\n`;
  const probes: Record<string, string> = {
    'same-hallowand.ts': snippet('connect', 'hallowand'),
    'same-planchette.ts': snippet('connect', 'planchette'),
    'bad-hallowand.ts': snippet('notExported', 'hallowand'),
    'bad-planchette.ts': snippet('notExported', 'planchette'),
  };
  let dir = '';
  let errors: string[] = [];

  beforeAll(() => {
    // Inside node_modules so `types: ["vite/client"]` resolves as in the repo.
    mkdirSync(resolve(root, 'node_modules/.cache'), { recursive: true });
    dir = mkdtempSync(resolve(root, 'node_modules/.cache/hallowand-tsc-'));
    for (const [file, text] of Object.entries(probes)) writeFileSync(resolve(dir, file), text);
    writeFileSync(
      resolve(dir, 'tsconfig.json'),
      JSON.stringify({
        extends: resolve(root, 'tsconfig.json'),
        compilerOptions: { noEmit: true },
        include: [],
        files: [samplePath, ...Object.keys(probes).map((f) => resolve(dir, f))],
      }),
    );
    const run = spawnSync(resolve(root, 'node_modules/.bin/tsc'), ['-p', resolve(dir, 'tsconfig.json'), '--pretty', 'false'], {
      cwd: root,
      encoding: 'utf8',
    });
    expect(run.error).toBeUndefined();
    errors = `${run.stdout}${run.stderr}`.split('\n').filter((l) => /error TS\d+/.test(l));
  }, 120_000);

  afterAll(() => {
    if (dir) rmSync(dir, { recursive: true, force: true });
  });

  const errorsIn = (file: string): string[] => errors.filter((l) => l.includes(file));

  it('Property 3: the page sample compiles with no errors', () => {
    expect(errorsIn('build-your-own.ts')).toEqual([]);
  });

  it('Property 4: the same snippet compiles from hallowand and from planchette', () => {
    expect(errorsIn('same-hallowand.ts')).toEqual([]);
    expect(errorsIn('same-planchette.ts')).toEqual([]);
  });

  it('Property 4: a name the kit does not export fails under both names', () => {
    expect(errorsIn('bad-hallowand.ts').join('\n')).toMatch(/notExported/);
    expect(errorsIn('bad-planchette.ts').join('\n')).toMatch(/notExported/);
  });
});
