import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { findHook } from '../helpers/kiro-files';

const matcherOf = (name: string): RegExp => {
  const matcher = findHook(name).matcher;
  if (matcher === undefined) throw new Error(`hook ${name} has no matcher`);
  return new RegExp(matcher);
};

const runRelatedTests = matcherOf('run-related-tests');
const newGesture = matcherOf('new-gesture');
const contractGuard = matcherOf('contract-guard');

// Segments that make up the target paths, plus near misses that must not match.
const structural = ['kit', 'src', 'gestures', 'types.ts', 'logic', 'apps', 'last-ride', 'clicker', 'view', 'tests', 'site', 'styles'];
const nearMiss = ['kits', 'xkit', 'src2', 'gesture', 'types.tsx', 'types.ts.bak', 'logic2', 'app', 'Kit', 'SRC', 'a.js', 'b.tsx', 'c.d.ts', 'tilt.ts', 'index.ts'];
const segment = fc.oneof(
  { arbitrary: fc.constantFrom(...structural), weight: 6 },
  { arbitrary: fc.constantFrom(...nearMiss), weight: 3 },
  { arbitrary: fc.stringMatching(/^[a-z][a-z0-9-]{0,7}(\.ts|\.tsx|\.js|\.md)?$/), weight: 2 },
);
const prefix = fc.constantFrom('', '/', './', '/Users/someone/work/', 'C:/repo/');

// Paths are built from whole segments joined by "/", never with an empty segment.
const pathArb = fc.tuple(prefix, fc.array(segment, { minLength: 1, maxLength: 7 })).map(([p, segs]) => ({ path: p + segs.join('/'), segs }));

// Oracle: written from the requirement, with no regular expressions.
const at = (segs: string[], i: number): string | undefined => segs[i];
const tsFile = (name: string | undefined): boolean => name !== undefined && name.endsWith('.ts') && name !== '.ts';

function expectRunRelatedTests(segs: string[]): boolean {
  const last = segs[segs.length - 1];
  if (!tsFile(last)) return false;
  return segs.some((_, i) => {
    const underKit = at(segs, i) === 'kit' && at(segs, i + 1) === 'src' && i + 2 < segs.length;
    const underLogic =
      at(segs, i) === 'apps' && at(segs, i + 1) !== undefined && at(segs, i + 2) === 'src' && at(segs, i + 3) === 'logic' && i + 4 < segs.length;
    return underKit || underLogic;
  });
}

function expectNewGesture(segs: string[]): boolean {
  const last = segs[segs.length - 1];
  if (!tsFile(last)) return false;
  return segs.some((_, i) => at(segs, i) === 'kit' && at(segs, i + 1) === 'src' && at(segs, i + 2) === 'gestures' && i + 4 === segs.length);
}

function expectContractGuard(segs: string[]): boolean {
  return segs.some((_, i) => at(segs, i) === 'kit' && at(segs, i + 1) === 'src' && at(segs, i + 2) === 'types.ts' && i + 3 === segs.length);
}

// Target-shaped paths: start from a path each hook is meant to match, then damage it a little
// (insert, replace, drop or rename a segment), so that near misses are common.
const skeletons: string[][] = [
  ['kit', 'src', 'gestures', 'tilt.ts'],
  ['kit', 'src', 'gestures', 'index.ts'],
  ['kit', 'src', 'types.ts'],
  ['apps', 'last-ride', 'src', 'types.ts'],
  ['site', 'src', 'types.ts'],
  ['kit', 'src', 'protocol.ts'],
  ['kit', 'src', 'screen', 'overlay.ts'],
  ['apps', 'last-ride', 'src', 'logic', 'road.ts'],
  ['apps', 'clicker', 'src', 'logic', 'deck', 'page.ts'],
];
const skeleton = fc.constantFrom(...skeletons);
interface Damage {
  readonly kind: 'insert' | 'replace' | 'drop' | 'nest' | 'push' | 'prefix' | 'ext';
  readonly at: number;
  readonly seg: string;
}
const damage: fc.Arbitrary<Damage> = fc.oneof(
  fc.record({ kind: fc.constant('insert' as const), at: fc.nat(), seg: segment }),
  fc.record({ kind: fc.constant('replace' as const), at: fc.nat(), seg: segment }),
  fc.record({ kind: fc.constant('drop' as const), at: fc.nat(), seg: fc.constant('') }),
  fc.record({ kind: fc.constant('nest' as const), at: fc.nat(), seg: segment }),
  fc.record({ kind: fc.constant('push' as const), at: fc.nat(), seg: segment }),
  fc.record({ kind: fc.constant('prefix' as const), at: fc.nat(), seg: fc.constantFrom('x', '.', '_') }),
  fc.record({ kind: fc.constant('ext' as const), at: fc.nat(), seg: fc.constantFrom('.tsx', '.js', '.d.ts', '.ts', '') }),
);
function applyDamage(segs: string[], d: Damage): string[] {
  const out = [...segs];
  const i = d.at % out.length;
  if (d.kind === 'insert') out.splice(i, 0, d.seg);
  else if (d.kind === 'replace') out[i] = d.seg;
  else if (d.kind === 'drop' && out.length > 1) out.splice(i, 1);
  else if (d.kind === 'nest') out.splice(out.length - 1, 0, d.seg);
  else if (d.kind === 'push') out.push(d.seg);
  else if (d.kind === 'prefix') out[i] = d.seg + out[i];
  else if (d.kind === 'ext') out[out.length - 1] = (out[out.length - 1] ?? '').replace(/\.[a-z.]*$/, '') + d.seg;
  return out;
}
const targets = fc
  .tuple(prefix, skeleton, fc.array(damage, { maxLength: 3 }))
  .map(([p, base, damages]) => {
    const segs = damages.reduce((acc, d) => applyDamage(acc, d), base);
    return { segs, path: p + segs.join('/') };
  });
const anyPath = fc.oneof(pathArb, targets, targets);

describe('hook matcher properties', () => {
  it('Property 9 (kit-setup 1.1, 1.2): run-related-tests matches exactly .ts files under kit/src or apps/<app>/src/logic', () => {
    fc.assert(
      fc.property(anyPath, ({ path, segs }) => {
        expect(runRelatedTests.test(path), path).toBe(expectRunRelatedTests(segs));
      }),
      { numRuns: 500 },
    );
  });

  it('Property 9 (kit-setup 2.1, 2.4): new-gesture matches exactly .ts files directly inside kit/src/gestures', () => {
    fc.assert(
      fc.property(anyPath, ({ path, segs }) => {
        expect(newGesture.test(path), path).toBe(expectNewGesture(segs));
      }),
      { numRuns: 500 },
    );
  });

  it('Property 9 (kit-setup 3.1, 3.5): contract-guard matches exactly kit/src/types.ts', () => {
    fc.assert(
      fc.property(anyPath, ({ path, segs }) => {
        expect(contractGuard.test(path), path).toBe(expectContractGuard(segs));
      }),
      { numRuns: 500 },
    );
  });

  it('Property 9 (kit-setup 1.2): the oracle sees both outcomes, so the property is not vacuous', () => {
    const outcomes = fc.sample(anyPath, 400).map(({ segs }) => [expectRunRelatedTests(segs), expectNewGesture(segs), expectContractGuard(segs)]);
    for (const column of [0, 1, 2]) {
      expect(outcomes.some((o) => o[column] === true), `column ${column} never true`).toBe(true);
      expect(outcomes.some((o) => o[column] === false), `column ${column} never false`).toBe(true);
    }
  });
});
