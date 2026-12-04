#!/usr/bin/env node
// Secret scanner for Planchette. Plain Node, no dependencies, so a Kiro hook can run it
// with `node` and a test can import it. Pure functions first; the command line is at the end.
//
// Rules of the road (see .kiro/specs/kiro-setup/design.md):
//  - Findings give file, line and rule id. They never carry the full secret or the full line.
//  - A line containing "secret-scan:allow" is skipped (for deliberate fixtures).
//  - Placeholders (${VAR}, <value>, "your-key", "example", "xxxx") are not secrets.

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

/**
 * Scans every line of `text`. Never throws. Lines are split on "\n" only (a trailing "\r" is
 * dropped), so scanning `a + "\n" + b` is the same as scanning `a` and `b` separately.
 */
export function scanText(text, file = '') {
  const findings = [];
  const lines = String(text).split('\n');
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? '';
    if (line.includes(ALLOW_MARKER)) continue;
    for (const span of scanLine(line)) {
      findings.push({
        rule: span.rule.id,
        description: span.rule.description,
        file,
        line: i + 1,
        preview: redact(span.secret),
      });
    }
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
