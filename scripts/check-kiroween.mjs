#!/usr/bin/env node
// Checks the repository against the Kiroween 2026 Official Rules that can be
// checked by a machine. Runs in CI on every push and pull request.
//
//   node scripts/check-kiroween.mjs           # errors fail, "final" checks only warn
//   node scripts/check-kiroween.mjs --final   # submission day: every check must pass
//
// Rules: https://kiroween.devpost.com/rules — see also AGENTS.md §8.

import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, statSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const FINAL = process.argv.includes('--final');
const root = new URL('..', import.meta.url).pathname;
const at = (...p) => join(root, ...p);

let failures = 0;
let warnings = 0;
const pass = (msg) => console.log(`  ok    ${msg}`);
const fail = (msg) => { failures++; console.log(`  FAIL  ${msg}`); };
const later = (msg) => {
  if (FINAL) return fail(msg);
  warnings++;
  console.log(`  todo  ${msg}`);
};
const check = (cond, msg, { final = false } = {}) => (cond ? pass(msg) : final ? later(msg) : fail(msg));

const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' });
const tracked = git('ls-files').split('\n').filter(Boolean);
const isDir = (p) => existsSync(at(p)) && statSync(at(p)).isDirectory();

console.log('Kiroween 2026 rules check' + (FINAL ? ' (final)' : ''));

// --- Repository and licence -------------------------------------------------
console.log('\nRepository');
const licence = existsSync(at('LICENSE')) ? readFileSync(at('LICENSE'), 'utf8') : '';
check(/MIT License/.test(licence), 'LICENSE at the root is an OSI-approved licence (MIT) so GitHub shows it in About');
const pkg = JSON.parse(readFileSync(at('package.json'), 'utf8'));
check(pkg.license === 'MIT', 'package.json declares the same licence');

// --- /.kiro ------------------------------------------------------------------
console.log('\n/.kiro directory');
check(isDir('.kiro'), '/.kiro exists at the repository root');
const kiroTracked = tracked.filter((f) => f.startsWith('.kiro/'));
check(kiroTracked.length > 0, `/.kiro is committed (${kiroTracked.length} files)`);
let ignored = '';
try {
  ignored = git('check-ignore', '--no-index', '.kiro', '.kiro/steering/product.md', '.kiro/specs/x/requirements.md', '.kiro/hooks/x.json').trim();
} catch { /* exit 1 = nothing ignored */ }
check(ignored === '', '/.kiro and its subfolders are not ignored by any .gitignore');
check(tracked.some((f) => f.startsWith('.kiro/steering/')), 'steering docs present');
const specs = isDir('.kiro/specs') ? readdirSync(at('.kiro/specs')).filter((d) => isDir(`.kiro/specs/${d}`)) : [];
check(specs.length >= 1, `specs present (${specs.length}: ${specs.join(', ') || 'none'})`);
check(tracked.some((f) => f.startsWith('.kiro/hooks/')), 'agent hooks present', { final: true });

// --- Skeleton Crew: two separate application folders ------------------------
console.log('\nSkeleton Crew — two separate app folders');
for (const app of ['apps/last-ride', 'apps/clicker']) {
  check(isDir(app) && existsSync(at(app, 'index.html')) && isDir(`${app}/src`), `${app}/ has its own index.html and src/`);
  check(existsSync(at(app, 'README.md')), `${app}/README.md explains the app and how to run it`, { final: true });
}
check(isDir('kit/src'), 'the skeleton lives in kit/');
const crossImports = tracked
  .filter((f) => /^apps\/[^/]+\/.*\.ts$/.test(f))
  .filter((f) => {
    const own = f.split('/')[1];
    const src = readFileSync(at(f), 'utf8');
    return [...src.matchAll(/from\s+['"]([^'"]+)['"]/g)].some(([, spec]) =>
      /apps\//.test(spec) ? !spec.includes(`apps/${own}`) : /\.\.\/\.\.\/(last-ride|clicker)\//.test(spec));
  });
check(crossImports.length === 0, 'the two apps never import each other' + (crossImports.length ? `: ${crossImports.join(', ')}` : ''));

// --- No secrets in a public repo --------------------------------------------
console.log('\nSecrets');
const secretPatterns = [
  /AKIA[0-9A-Z]{16}/, /ASIA[0-9A-Z]{16}/, /gh[pousr]_[A-Za-z0-9]{30,}/, /sk-[A-Za-z0-9_-]{24,}/,
  /xox[baprs]-[A-Za-z0-9-]{10,}/, /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  /(api[_-]?key|secret|token|password)\s*[:=]\s*['"][A-Za-z0-9_\-]{16,}['"]/i,
];
const textFiles = tracked.filter((f) => !/\.(pdf|png|jpe?g|gif|webp|woff2?|ico|mp4)$/i.test(f) && f !== 'package-lock.json' && f !== 'scripts/check-kiroween.mjs');
const leaks = textFiles.filter((f) => existsSync(at(f)) && secretPatterns.some((re) => re.test(readFileSync(at(f), 'utf8'))));
check(leaks.length === 0, 'no API keys or tokens in tracked files' + (leaks.length ? `: ${leaks.join(', ')}` : ''));
check(!tracked.some((f) => /(^|\/)\.env(\.|$)/.test(f) && !f.endsWith('.env.example')), 'no .env files committed');
check(!tracked.some((f) => f.split('/')[0] === 'node_modules'), 'node_modules not committed');

// --- Submission material -----------------------------------------------------
console.log('\nSubmission material');
const readme = existsSync(at('README.md')) ? readFileSync(at('README.md'), 'utf8') : '';
check(/kiro/i.test(readme), 'README names Kiro');
check(/https:\/\/[^\s)]+\.vercel\.app/.test(readme), 'README links the working app URL', { final: true });
check(/youtu\.?be/.test(readme), 'README links the demo video on YouTube', { final: true });
check(existsSync(at('docs/kiro.md')), 'docs/kiro.md: how Kiro was used', { final: true });
const kiroDoc = existsSync(at('docs/kiro.md')) ? readFileSync(at('docs/kiro.md'), 'utf8') : '';
check(!/To be completed by each builder/.test(kiroDoc), 'docs/kiro.md: tools used besides Kiro disclosed (FAQ)', { final: true });
check(existsSync(at('docs/devpost.md')), 'docs/devpost.md: submission text', { final: true });
check(existsSync(at('docs/video.md')), 'docs/video.md: video script (under 3 minutes)', { final: true });
const media = tracked.filter((f) => /\.(mp3|wav|ogg|m4a|aac|flac)$/i.test(f));
check(media.length === 0, 'no recorded audio files (sound is synthesised, so no music licensing questions)');

console.log(`\n${failures} failing, ${warnings} to do before submitting`);
process.exit(failures ? 1 : 0);
