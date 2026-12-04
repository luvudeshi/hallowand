#!/usr/bin/env node
// Secret scanner for Planchette. Plain Node, no dependencies, so a Kiro hook can run it
// with `node` and a test can import it. Pure functions first; the command line is at the end.
//
// Rules of the road (see .kiro/specs/kiro-setup/design.md):
//  - Findings give file, line and rule id. They never carry the full secret or the full line.
//  - A line containing "secret-scan:allow" is skipped (for deliberate fixtures).
//  - Placeholders (${VAR}, <value>, "your-key", "example", "xxxx") are not secrets.

import { execFileSync } from 'node:child_process';
import { lstatSync, readFileSync, realpathSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export const ALLOW_MARKER = 'secret-scan:allow';

const PLACEHOLDER = /example|your|changeme|placeholder|dummy|x{4,}/i;

/**
 * Specific rules come first, the generic assignment rule last. When a pattern has a capture
 * group, group 1 is the secret part (used for the preview and for `accept`); otherwise the
 * whole match is.
 */
export const RULES = Object.freeze([
  {
    id: 'private-key',
    description: 'PEM private key header',
    pattern: /-----BEGIN [A-Z ]*PRIVATE KEY(?: BLOCK)?-----/g,
  },
  {
    id: 'aws-access-key-id',
    description: 'AWS access key id',
    pattern: /\b(?:AKIA|ASIA|AGPA|AIDA|AROA|ANPA|ANVA)[A-Z0-9]{16}\b/g,
  },
  {
    id: 'github-token',
    description: 'GitHub token',
    pattern: /\bgh[pousr]_[A-Za-z0-9]{36,}\b|\bgithub_pat_[A-Za-z0-9_]{22,}\b/g,
  },
  {
    id: 'slack-token',
    description: 'Slack token',
    pattern: /\bxox[abprs]-[A-Za-z0-9-]{10,}/g,
  },
  {
    id: 'stripe-live-key',
    description: 'Stripe live key',
    pattern: /\b[sr]k_live_[A-Za-z0-9]{16,}\b/g,
  },
  {
    id: 'google-api-key',
    description: 'Google API key',
    // A key may end in "-", which has no \b after it, so end the match with a lookahead instead.
    pattern: /\bAIza[0-9A-Za-z_-]{35}(?![0-9A-Za-z_-])/g,
  },
  {
    id: 'context7-key',
    description: 'Context7 API key',
    pattern: /\bctx7sk-[A-Za-z0-9-]{16,}/g,
  },
  {
    id: 'jwt',
    description: 'JSON Web Token',
    pattern: /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g,
  },
  {
    id: 'secret-assignment',
    description: 'quoted value assigned to a secret-looking name',
    pattern:
      /(?:key|secret|token|passw(?:or)?d|credential|auth)[\w.-]{0,64}["']?\s*[:=]\s*["']([A-Za-z0-9/+_=.~-]{20,})["']/gi,
    accept: (value) => /\d/.test(value),
  },
]);

/** First 4 characters, an ellipsis and the length, e.g. `AKIA…(20 chars)`. Short values show no characters. */
export function redact(value) {
  const shown = value.length > 8 ? value.slice(0, 4) : '';
  return `${shown}…(${value.length} chars)`;
}

function overlaps(a, b) {
  return a.start < b.end && b.start < a.end;
}

function scanLine(line) {
  /** @type {Array<{rule: (typeof RULES)[number], start: number, end: number, secret: string}>} */
  const accepted = [];
  for (const rule of RULES) {
    for (const m of line.matchAll(rule.pattern)) {
      const start = m.index ?? 0;
      const span = { rule, start, end: start + m[0].length, secret: m[1] ?? m[0] };
      if (rule.id !== 'private-key' && PLACEHOLDER.test(span.secret)) continue;
      if (rule.accept && !rule.accept(span.secret)) continue;
      if (accepted.some((other) => overlaps(other, span))) continue;
      accepted.push(span);
    }
  }
  return accepted.sort((a, b) => a.start - b.start);
}

function scanLineAt(line, file, lineNumber) {
  if (line.includes(ALLOW_MARKER)) return [];
  return scanLine(line).map((span) => ({
    rule: span.rule.id,
    description: span.rule.description,
    file,
    line: lineNumber,
    preview: redact(span.secret),
  }));
}

/**
 * Scans every line of `text`. Never throws. Lines are split on "\n" only (a trailing "\r" is
 * dropped), so scanning `a + "\n" + b` is the same as scanning `a` and `b` separately.
 */
export function scanText(text, file = '') {
  const findings = [];
  const lines = String(text).split('\n');
  for (let i = 0; i < lines.length; i++) {
    findings.push(...scanLineAt(lines[i] ?? '', file, i + 1));
  }
  return findings;
}

/** One line per finding, `path:line  rule-id  preview`, then a hint. Empty string when there is nothing. */
export function formatFindings(findings) {
  if (findings.length === 0) return '';
  const rows = findings.map((f) => `${f.file || '<text>'}:${f.line}  ${f.rule}  ${f.preview}`);
  rows.push(
    `[secret-scan] ${findings.length} possible secret${findings.length === 1 ? '' : 's'}. ` +
      `Remove the value or load it from an environment variable. ` +
      `A deliberate fixture can carry "${ALLOW_MARKER}" on its line.`,
  );
  return rows.join('\n');
}

const HUNK_HEADER = /^@@ -\d+(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/;

function newFilePath(headerRest) {
  // `+++ b/path<TAB>timestamp`, `+++ "b/path"` or `+++ /dev/null`
  let path = headerRest.split('\t')[0] ?? '';
  if (path.startsWith('"') && path.endsWith('"')) path = path.slice(1, -1);
  if (path === '/dev/null') return '';
  return path.replace(/^[a-z]\//, '');
}

/**
 * Scans only the added lines of a unified diff and reports new-file line numbers. Inside a hunk
 * the header's line counts decide what is content, so an added line that starts with "++" is
 * still content and not a `+++` file header.
 */
export function scanDiff(diff) {
  const findings = [];
  let file = '';
  let oldLeft = 0;
  let newLeft = 0;
  let newLine = 0;
  for (const line of String(diff).split('\n')) {
    if (oldLeft > 0 || newLeft > 0) {
      const mark = line[0] ?? ' ';
      if (mark === '+') {
        findings.push(...scanLineAt(line.slice(1), file, newLine));
        newLine++;
        newLeft--;
        continue;
      }
      if (mark === '-') {
        oldLeft--;
        continue;
      }
      if (mark === ' ') {
        oldLeft--;
        newLeft--;
        newLine++;
        continue;
      }
      if (mark === '\\') continue; // "\ No newline at end of file"
      oldLeft = 0; // malformed hunk: fall through and read the line as a header
      newLeft = 0;
    }
    if (line.startsWith('+++ ')) {
      file = newFilePath(line.slice(4));
      continue;
    }
    const hunk = HUNK_HEADER.exec(line);
    if (hunk) {
      oldLeft = hunk[1] === undefined ? 1 : Number(hunk[1]);
      newLine = Number(hunk[2]);
      newLeft = hunk[3] === undefined ? 1 : Number(hunk[3]);
    }
  }
  return findings;
}

/** All string values (not keys) anywhere inside a JSON value, depth first, in order. */
export function collectStrings(value) {
  const out = [];
  const stack = [value];
  while (stack.length > 0) {
    const item = stack.pop();
    if (typeof item === 'string') {
      out.push(item);
    } else if (Array.isArray(item)) {
      for (let i = item.length - 1; i >= 0; i--) stack.push(item[i]);
    } else if (item !== null && typeof item === 'object') {
      const values = Object.values(item);
      for (let i = values.length - 1; i >= 0; i--) stack.push(values[i]);
    }
  }
  return out;
}

function toolInput(event) {
  return event !== null && typeof event === 'object' ? event.tool_input : undefined;
}

/** Scans every string in `event.tool_input`. Never throws. */
export function scanHookEvent(event) {
  const input = toolInput(event);
  const label =
    ['path', 'file_path', 'filePath'].map((k) => input?.[k]).find((v) => typeof v === 'string') ?? 'tool_input';
  return collectStrings(input).flatMap((text) => scanText(text, label));
}

const GIT_COMMIT = /\bgit\b[^;&|\n]*?\bcommit\b/;

/** True when the tool input is a shell command that runs `git commit` (flags before `commit` allowed). */
export function isCommitCommand(event) {
  const input = toolInput(event);
  return ['command', 'cmd'].some((k) => typeof input?.[k] === 'string' && GIT_COMMIT.test(input[k]));
}

const GIT_FLAGS = ['-c', 'core.quotepath=false'];
const DIFF_FLAGS = ['--unified=0', '--no-color', '--no-ext-diff'];
const EMPTY_TREE = '4b825dc642cb6eb9a060e54bf8d69288fbee4904';

function changedFindings(io) {
  let base = 'HEAD';
  try {
    io.git(['rev-parse', '--verify', '--quiet', 'HEAD']);
  } catch {
    base = EMPTY_TREE; // a repository with no commits yet
  }
  const findings = scanDiff(io.git(['diff', base, ...DIFF_FLAGS]));
  for (const { file, text } of io.readUntracked()) findings.push(...scanText(text, file));
  return findings;
}

/**
 * Runs one mode and returns the process exit code.
 *   hook     reads a hook event from stdin; exit 2 on findings (blocks a PreToolUse)
 *   changed  working tree against HEAD plus untracked files; exit 1 on findings
 *   staged   the index; exit 1 on findings
 * An unreadable event or a failing git command prints one `[secret-scan]` line and exits 1.
 */
export async function run(mode, io) {
  let findings;
  let onFindings = 1;
  try {
    if (mode === 'hook') {
      onFindings = 2;
      let event;
      try {
        event = JSON.parse(await io.stdin());
      } catch {
        io.stderr('[secret-scan] could not read the hook event on stdin as JSON; nothing was scanned.');
        return 1;
      }
      findings = scanHookEvent(event);
      if (isCommitCommand(event)) findings.push(...changedFindings(io));
    } else if (mode === 'changed') {
      findings = changedFindings(io);
    } else if (mode === 'staged') {
      findings = scanDiff(io.git(['diff', '--cached', ...DIFF_FLAGS]));
    } else {
      io.stderr(`[secret-scan] unknown mode "${String(mode)}". Use --hook, --changed or --staged.`);
      return 1;
    }
  } catch (error) {
    const reason = error instanceof Error ? (error.message.split('\n')[0] ?? '') : String(error);
    io.stderr(`[secret-scan] could not run git: ${reason}`);
    return 1;
  }
  if (findings.length === 0) return 0;
  io.stderr(formatFindings(findings));
  return onFindings;
}

function realIo() {
  const git = (args) =>
    execFileSync('git', [...GIT_FLAGS, ...args], {
      encoding: 'utf8',
      maxBuffer: 256 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
  return {
    git,
    stderr: (line) => process.stderr.write(`${line}\n`),
    stdin: async () => {
      if (process.stdin.isTTY) throw new Error('stdin is a terminal');
      const chunks = [];
      for await (const chunk of process.stdin) chunks.push(chunk);
      return Buffer.concat(chunks).toString('utf8');
    },
    readUntracked: () => {
      const names = git(['ls-files', '--others', '--exclude-standard', '-z']).split('\0').filter(Boolean);
      const files = [];
      for (const name of names) {
        try {
          const stat = lstatSync(name);
          if (!stat.isFile() || stat.size > 1024 * 1024) continue; // skips symlinks such as a linked node_modules
          const buffer = readFileSync(name);
          if (buffer.includes(0)) continue; // binary
          files.push({ file: name, text: buffer.toString('utf8') });
        } catch {
          // vanished between listing and reading: nothing to scan
        }
      }
      return files;
    },
  };
}

function main(argv) {
  const modes = { '--hook': 'hook', '--changed': 'changed', '--staged': 'staged' };
  const flag = argv[0] ?? '--changed';
  const mode = modes[flag];
  if (!mode || argv.length > 1) {
    process.stderr.write('usage: node .kiro/hooks/secret-scan.mjs [--changed | --staged | --hook]\n');
    return Promise.resolve(1);
  }
  return run(mode, realIo());
}

const invokedDirectly = (() => {
  try {
    return process.argv[1] !== undefined && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href;
  } catch {
    return false;
  }
})();

if (invokedDirectly) {
  main(process.argv.slice(2)).then(
    (code) => process.exit(code),
    (error) => {
      process.stderr.write(`[secret-scan] ${error instanceof Error ? error.message : String(error)}\n`);
      process.exit(1);
    },
  );
}
