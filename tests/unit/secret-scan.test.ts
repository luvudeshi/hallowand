import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import {
  ALLOW_MARKER,
  RULES,
  collectStrings,
  formatFindings,
  isCommitCommand,
  redact,
  run,
  scanDiff,
  scanHookEvent,
  scanText,
  type RunIo,
} from '../../.kiro/hooks/secret-scan.mjs';

// Fixtures are assembled at run time so that this file never contains a credential-shaped
// string (the scanner runs over the repository, including this file).
const cycle = (alphabet: string, length: number): string =>
  Array.from({ length }, (_, i) => alphabet[(i * 7 + 3) % alphabet.length]).join('');
const B62 = 'abcdefghijklmnopqrstuvwyzABCDEFGHIJKLMNOPQRSTUVWYZ0123456789';

const samples: Record<string, string> = {
  'private-key': '-----BEGIN ' + 'RSA PRIVATE KEY' + '-----',
  'aws-access-key-id': 'AKIA' + 'Q3Z7K9M2P5R8T1V4',
  'github-token': 'gh' + 'p_' + cycle(B62, 36),
  'slack-token': 'xo' + 'xb-' + '1234567890-' + 'abcdefghij',
  'stripe-live-key': 'sk_' + 'live_' + cycle(B62, 24),
  'google-api-key': 'AI' + 'za' + cycle(B62 + '_-', 35),
  'context7-key': 'ctx7' + 'sk-' + 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d',
  jwt: 'ey' + 'J' + 'hbGciOiJIUzI1NiJ9' + '.ey' + 'J' + 'zdWIiOiIxMjM0NTY3ODkwIn0' + '.' + 'abcDEF123_-abcDEF',
  'secret-assignment': 'api' + 'Key = "' + 'k9Gz3Lw8Qp2Vn7Rt5Yb1' + '"',
};

describe('secret-scan: rules', () => {
  it('has a sample for every rule', () => {
    expect(Object.keys(samples).sort()).toEqual(RULES.map((r) => r.id).sort());
  });

  for (const [rule, sample] of Object.entries(samples)) {
    it(`finds ${rule} on the right line and file`, () => {
      const text = `first line\nconst v = ${sample};\nlast line`;
      const findings = scanText(text, 'src/a.ts');
      expect(findings).toHaveLength(1);
      expect(findings[0]).toMatchObject({ rule, line: 2, file: 'src/a.ts' });
    });

    it(`never previews the whole ${rule} value`, () => {
      const [finding] = scanText(sample);
      expect(finding).toBeDefined();
      expect(finding?.preview).toMatch(/…\(\d+ chars\)$/);
      expect(finding?.preview.length).toBeLessThan(sample.length);
    });
  }
});

describe('secret-scan: key edges', () => {
  it('finds a Google key that ends in "-" at the end of a line (regression: no \b after "-")', () => {
    const key = 'AI' + 'za' + 'a'.repeat(34) + '-';
    expect(scanText(key).map((f) => f.rule)).toEqual(['google-api-key']);
    expect(scanText(`k=${key}`).map((f) => f.rule)).toContain('google-api-key');
  });

});

describe('secret-scan: what is not a secret', () => {
  const quiet: Array<[string, string]> = [
    ['an environment reference', 'const k = { apiKey: "${CONTEXT7_API_KEY}" }'],
    ['an angle-bracket placeholder', 'token = "<paste-your-token-here-1234>"'],
    ['a value with "your" in it', `apiKey: "${'your-api-key'}-goes-here-12345"`],
    ['the public AWS documentation key', 'AKIA' + 'IOSFODNN7EXAMPLE'],
    ['a run of x', `secret = "${'x'.repeat(20)}1"`],
    ['a short value', 'const token = "abc123"'],
    ['a long word with no digit', 'const authHeaderName = "authorization-header-name"'],
    ['an unquoted value', 'token = process.env.TOKEN_VALUE_1234567890'],
    ['a name that has no secret word', 'const id = "a1b2c3d4e5f6g7h8i9j0k1l2"'],
    ['ordinary prose', 'Scan to summon your phone. It moves.'],
  ];
  for (const [label, line] of quiet) {
    it(`ignores ${label}`, () => {
      expect(scanText(line)).toEqual([]);
    });
  }

  it('skips a line that carries the allow marker', () => {
    const line = `${samples['aws-access-key-id']} // ${ALLOW_MARKER}`;
    expect(scanText(line)).toEqual([]);
  });

  it('only skips the marked line', () => {
    const text = `${samples['aws-access-key-id']} ${ALLOW_MARKER}\n${samples['aws-access-key-id']}`;
    expect(scanText(text).map((f) => f.line)).toEqual([2]);
  });
});

describe('secret-scan: overlap and ordering', () => {
  it('reports a GitHub token assigned to a token name once, as github-token', () => {
    const findings = scanText(`token = "${samples['github-token']}"`);
    expect(findings.map((f) => f.rule)).toEqual(['github-token']);
  });

  it('orders findings by line then column', () => {
    const a = samples['aws-access-key-id'];
    const j = samples.jwt;
    const findings = scanText(`${j} ${a}\n\n${a}`);
    expect(findings.map((f) => [f.line, f.rule])).toEqual([
      [1, 'jwt'],
      [1, 'aws-access-key-id'],
      [3, 'aws-access-key-id'],
    ]);
  });

  it('counts lines on "\\n" and ignores a trailing "\\r"', () => {
    const findings = scanText(`one\r\ntwo ${samples['aws-access-key-id']}\r\nthree`);
    expect(findings.map((f) => f.line)).toEqual([2]);
  });
});

describe('secret-scan: redact and format', () => {
  it('shows four characters of a long value and none of a short one', () => {
    expect(redact('abcdefghijkl')).toBe('abcd…(12 chars)');
    expect(redact('abcdefgh')).toBe('…(8 chars)');
    expect(redact('')).toBe('…(0 chars)');
  });

  it('formats nothing for no findings', () => {
    expect(formatFindings([])).toBe('');
  });

  it('formats file, line, rule and a hint, without the secret or its line', () => {
    const secret = samples['github-token'] as string;
    const text = `the quick brown fox ${secret} jumps`;
    const out = formatFindings(scanText(text, 'x/y.ts'));
    expect(out).toContain('x/y.ts:1  github-token  ');
    expect(out).toContain('1 possible secret.');
    expect(out).not.toContain(secret);
    expect(out).not.toContain('quick brown fox');
  });

  it('pluralises the summary', () => {
    const a = samples['aws-access-key-id'] as string;
    expect(formatFindings(scanText(`${a}\n${a}`))).toContain('2 possible secrets.');
  });
});

describe('secret-scan: bad input', () => {
  it('stays fast on a very long line of near matches', () => {
    const started = Date.now();
    scanText('key'.repeat(200_000));
    scanText('key' + ' '.repeat(1_000_000));
    scanText('eyJ' + 'a'.repeat(1_000_000));
    expect(Date.now() - started).toBeLessThan(3000);
  });

  it('treats non-string input as text instead of throwing', () => {
    expect(scanText(undefined as unknown as string)).toEqual([]);
    expect(scanText('')).toEqual([]);
  });
});

const AWS = samples['aws-access-key-id'] as string;
const GH = samples['github-token'] as string;

function diffOf(file: string, hunks: string[]): string {
  return [`diff --git a/${file} b/${file}`, 'index 111..222 100644', `--- a/${file}`, `+++ b/${file}`, ...hunks].join('\n');
}

describe('secret-scan: scanDiff', () => {
  it('reports an added line with the new-file path and line number', () => {
    const diff = diffOf('src/a.ts', ['@@ -1,2 +1,3 @@', ' one', `+const k = '${AWS}';`, ' two']);
    expect(scanDiff(diff).map((f) => [f.file, f.line, f.rule])).toEqual([['src/a.ts', 2, 'aws-access-key-id']]);
  });

  it('ignores removed lines and context lines', () => {
    const diff = diffOf('src/a.ts', ['@@ -1,3 +1,2 @@', ` ${AWS}`, `-${GH}`, ' last']);
    expect(scanDiff(diff)).toEqual([]);
  });

  it('numbers lines from each hunk header', () => {
    const diff = diffOf('b.ts', ['@@ -1 +1 @@', `+${AWS}`, '@@ -40,0 +41,2 @@', '+plain', `+${GH}`]);
    expect(scanDiff(diff).map((f) => f.line)).toEqual([1, 42]);
  });

  it('keeps one file per header across several files', () => {
    const diff = [
      diffOf('a.ts', ['@@ -0,0 +1 @@', `+${AWS}`]),
      diffOf('dir/b.ts', ['@@ -0,0 +1 @@', `+${GH}`]),
    ].join('\n');
    expect(scanDiff(diff).map((f) => f.file)).toEqual(['a.ts', 'dir/b.ts']);
  });

  it('reads an added line that starts with "++" as content, not as a file header', () => {
    const diff = diffOf('a.ts', ['@@ -0,0 +1,2 @@', `+++ ${AWS}`, `++ ${GH}`]);
    expect(scanDiff(diff).map((f) => [f.file, f.line])).toEqual([
      ['a.ts', 1],
      ['a.ts', 2],
    ]);
  });

  it('skips the "no newline" marker and handles a new file from /dev/null', () => {
    const diff = ['--- /dev/null', '+++ b/new.txt', '@@ -0,0 +1,2 @@', '+first', `+${AWS}`, '\\ No newline at end of file'].join('\n');
    expect(scanDiff(diff).map((f) => [f.file, f.line])).toEqual([['new.txt', 2]]);
  });

  it('honours the allow marker and returns nothing for an empty or odd diff', () => {
    expect(scanDiff(diffOf('a.ts', ['@@ -0,0 +1 @@', `+${AWS} ${ALLOW_MARKER}`]))).toEqual([]);
    expect(scanDiff('')).toEqual([]);
    expect(scanDiff('Binary files a/x.png and b/x.png differ')).toEqual([]);
  });
});

describe('secret-scan: hook events', () => {
  it('collects string values depth first and skips keys, numbers and null', () => {
    expect(collectStrings({ b: ['x', { c: 'y' }], a: 1, n: null, [AWS]: 'z' })).toEqual(['x', 'y', 'z']);
    expect(collectStrings('s')).toEqual(['s']);
    expect(collectStrings(undefined)).toEqual([]);
  });

  it('finds a credential in the content a write tool is about to save and labels it with the path', () => {
    const event = { tool_name: 'write', tool_input: { command: 'create', path: 'src/k.ts', content: `x\nconst k = '${AWS}'` } };
    expect(scanHookEvent(event).map((f) => [f.file, f.line, f.rule])).toEqual([['src/k.ts', 2, 'aws-access-key-id']]);
  });

  it('finds a credential in a shell command', () => {
    const findings = scanHookEvent({ tool_input: { command: `curl -H "Authorization: Bearer ${GH}" https://example.org` } });
    expect(findings.map((f) => f.rule)).toContain('github-token');
  });

  it('ignores a credential used as a key and events with no tool input', () => {
    expect(scanHookEvent({ tool_input: { [AWS]: 'fine' } })).toEqual([]);
    expect(scanHookEvent({ tool_name: 'read' })).toEqual([]);
    expect(scanHookEvent(null)).toEqual([]);
    expect(scanHookEvent('text')).toEqual([]);
  });

  it('recognises git commit commands and nothing else', () => {
    const cmd = (command: unknown) => isCommitCommand({ tool_input: { command } });
    expect(cmd('git commit -m "Add thing (#11)"')).toBe(true);
    expect(cmd('git -C . commit --amend')).toBe(true);
    expect(cmd('git add -A && git commit -m x')).toBe(true);
    expect(cmd('git status')).toBe(false);
    expect(cmd('npm test')).toBe(false);
    expect(cmd(42)).toBe(false);
    expect(isCommitCommand({ tool_input: { content: 'git commit' } })).toBe(false);
    expect(isCommitCommand(undefined)).toBe(false);
  });
});

interface Recorder {
  io: RunIo;
  errors: string[];
  gitCalls: string[][];
}

function fakeIo(options: { stdin?: string; diff?: string; hasHead?: boolean; untracked?: Array<{ file: string; text: string }>; gitFails?: boolean } = {}): Recorder {
  const errors: string[] = [];
  const gitCalls: string[][] = [];
  const io: RunIo = {
    stdin: async () => options.stdin ?? '',
    git: (args) => {
      gitCalls.push([...args]);
      if (options.gitFails) throw new Error('fatal: not a git repository\nmore detail');
      if (args[0] === 'rev-parse' && options.hasHead === false) throw new Error('no HEAD');
      return args[0] === 'diff' ? (options.diff ?? '') : '';
    },
    readUntracked: () => options.untracked ?? [],
    stderr: (line) => errors.push(line),
  };
  return { io, errors, gitCalls };
}

describe('secret-scan: run() exit codes', () => {
  it('hook: clean event exits 0 and prints nothing', async () => {
    const r = fakeIo({ stdin: JSON.stringify({ tool_input: { command: 'npm test' } }) });
    expect(await run('hook', r.io)).toBe(0);
    expect(r.errors).toEqual([]);
    expect(r.gitCalls).toEqual([]);
  });

  it('hook: a finding exits 2 and the report hides the value', async () => {
    const r = fakeIo({ stdin: JSON.stringify({ tool_input: { path: 'a.ts', content: AWS } }) });
    expect(await run('hook', r.io)).toBe(2);
    expect(r.errors.join('\n')).toContain('a.ts:1  aws-access-key-id');
    expect(r.errors.join('\n')).not.toContain(AWS);
  });

  it('hook: unreadable JSON exits 1, not 2', async () => {
    const r = fakeIo({ stdin: '{not json' });
    expect(await run('hook', r.io)).toBe(1);
    expect(r.errors).toHaveLength(1);
    expect(r.errors[0]).toMatch(/^\[secret-scan\] /);
  });

  it('hook: a git commit command also scans the uncommitted changes', async () => {
    const diff = diffOf('src/a.ts', ['@@ -0,0 +1 @@', `+${GH}`]);
    const r = fakeIo({ stdin: JSON.stringify({ tool_input: { command: 'git commit -m x' } }), diff });
    expect(await run('hook', r.io)).toBe(2);
    expect(r.errors.join('\n')).toContain('src/a.ts:1  github-token');
    expect(r.gitCalls.some((c) => c[0] === 'diff' && c.includes('HEAD'))).toBe(true);
  });

  it('hook: other shell commands do not run git', async () => {
    const r = fakeIo({ stdin: JSON.stringify({ tool_input: { command: 'git status' } }) });
    expect(await run('hook', r.io)).toBe(0);
    expect(r.gitCalls).toEqual([]);
  });

  it('changed: findings in the diff or in untracked files exit 1', async () => {
    const diff = diffOf('a.ts', ['@@ -0,0 +1 @@', `+${AWS}`]);
    expect(await run('changed', fakeIo({ diff }).io)).toBe(1);
    expect(await run('changed', fakeIo({ untracked: [{ file: 'new.env', text: `K=${AWS}` }] }).io)).toBe(1);
    expect(await run('changed', fakeIo().io)).toBe(0);
  });

  it('changed: compares with the empty tree when there is no commit yet', async () => {
    const r = fakeIo({ hasHead: false });
    expect(await run('changed', r.io)).toBe(0);
    const diffCall = r.gitCalls.find((c) => c[0] === 'diff');
    expect(diffCall?.[1]).toBe('4b825dc642cb6eb9a060e54bf8d69288fbee4904');
  });

  it('staged: scans the index', async () => {
    const r = fakeIo({ diff: diffOf('a.ts', ['@@ -0,0 +1 @@', `+${AWS}`]) });
    expect(await run('staged', r.io)).toBe(1);
    expect(r.gitCalls[0]).toEqual(expect.arrayContaining(['diff', '--cached']));
  });

  it('a failing git exits 1 with one [secret-scan] line', async () => {
    for (const mode of ['changed', 'staged'] as const) {
      const r = fakeIo({ gitFails: true });
      expect(await run(mode, r.io)).toBe(1);
      expect(r.errors).toEqual(['[secret-scan] could not run git: fatal: not a git repository']);
    }
  });

  it('an unknown mode exits 1', async () => {
    const r = fakeIo();
    expect(await run('nope' as never, r.io)).toBe(1);
    expect(r.errors[0]).toContain('unknown mode');
  });
});

describe('secret-scan: command line in a real git repository', () => {
  const script = resolve(import.meta.dirname, '../../.kiro/hooks/secret-scan.mjs');
  const dir = mkdtempSync(join(tmpdir(), 'secret-scan-'));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  const git = (...args: string[]) =>
    execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.org', '-c', 'commit.gpgsign=false', ...args], {
      cwd: dir,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
  const scan = (mode: string, input?: string) =>
    spawnSync('node', [script, mode], { cwd: dir, encoding: 'utf8', input });

  git('init', '-q');
  writeFileSync(join(dir, 'old.ts'), `// committed long ago\nconst k = '${AWS}';\n`);
  writeFileSync(join(dir, 'a.txt'), 'one\ntwo\n');
  git('add', '-A');
  git('commit', '-q', '-m', 'init');

  it('does not blame a credential that is already committed and untouched', () => {
    writeFileSync(join(dir, 'a.txt'), 'one\ntwo\nthree\n');
    const result = scan('--changed');
    expect(result.status).toBe(0);
    expect(result.stderr).toBe('');
  });

  it('--changed reports an untracked file, skips symlinks, and never prints the value', () => {
    mkdirSync(join(dir, 'real-dir'));
    symlinkSync(join(dir, 'real-dir'), join(dir, 'linked-dir'));
    writeFileSync(join(dir, 'leak.env'), `FIRST=1\nTOKEN=${GH}\n`);
    const result = scan('--changed');
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('leak.env:2  github-token');
    expect(result.stderr).not.toContain(GH);
  });

  it('--changed reports an edit to a tracked file at its new line number', () => {
    rmSync(join(dir, 'leak.env'));
    writeFileSync(join(dir, 'a.txt'), `one\ntwo\n${AWS}\n`);
    const result = scan('--changed');
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('a.txt:3  aws-access-key-id');
  });

  it('--staged sees only what is in the index', () => {
    expect(scan('--staged').status).toBe(0);
    git('add', 'a.txt');
    const result = scan('--staged');
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('a.txt:3  aws-access-key-id');
  });

  it('--hook blocks a write tool call with exit 2 and passes a clean one', () => {
    const bad = scan('--hook', JSON.stringify({ hook_event_name: 'preToolUse', tool_name: 'write', tool_input: { path: 'x.ts', content: GH } }));
    expect(bad.status).toBe(2);
    const good = scan('--hook', JSON.stringify({ hook_event_name: 'preToolUse', tool_name: 'write', tool_input: { path: 'x.ts', content: 'hello' } }));
    expect(good.status).toBe(0);
    expect(scan('--hook', 'not json').status).toBe(1);
  });

  it('--hook with git commit scans the working tree', () => {
    const result = scan('--hook', JSON.stringify({ tool_name: 'shell', tool_input: { command: 'git commit -m "x"' } }));
    expect(result.status).toBe(2);
    expect(result.stderr).toContain('a.txt:3');
  });

  it('rejects an unknown flag with usage and exit 1', () => {
    const result = scan('--nope');
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('usage:');
  });
});
