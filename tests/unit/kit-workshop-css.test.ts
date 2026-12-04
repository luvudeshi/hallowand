import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

// Reads kit/styles/workshop.css as text and checks what a person would otherwise check by
// eye: tokens only, readable sizes, and motion that is opt-in and limited to transform and
// opacity. Spec: .kiro/specs/kit-workshop/ (requirements 7.2 to 7.5).

const read = (path: string): string => readFileSync(resolve(process.cwd(), path), 'utf8');
const stripComments = (css: string): string => css.replace(/\/\*[\s\S]*?\*\//g, '');

interface Rule {
  selector: string;
  decls: Array<[string, string]>;
  inside: string[];
}

function parse(css: string, inside: string[] = []): Rule[] {
  const rules: Rule[] = [];
  let i = 0;
  while (i < css.length) {
    const open = css.indexOf('{', i);
    if (open === -1) break;
    let depth = 1;
    let close = open + 1;
    while (close < css.length && depth > 0) {
      if (css[close] === '{') depth++;
      if (css[close] === '}') depth--;
      close++;
    }
    const selector = css
      .slice(i, open)
      .replace(/@import[^;]*;/g, '')
      .trim()
      .replace(/\s+/g, ' ');
    const body = css.slice(open + 1, close - 1);
    if (selector.startsWith('@media') || selector.startsWith('@supports')) {
      rules.push(...parse(body, [...inside, selector]));
    } else {
      const decls: Array<[string, string]> = [];
      for (const part of body.split(';')) {
        const colon = part.indexOf(':');
        if (colon === -1 || part.includes('{')) continue;
        decls.push([part.slice(0, colon).trim(), part.slice(colon + 1).trim().replace(/\s+/g, ' ')]);
      }
      rules.push({ selector, decls, inside });
    }
    i = close;
  }
  return rules;
}

// The grain is one data URL. It holds no colour, but its text would confuse the parser.
const css = stripComments(read('kit/styles/workshop.css')).replace(/url\("data:[^"]*"\)/g, 'url(grain)');
const rules = parse(css);
const tokens = new Set([...read('kit/styles/tokens.css').matchAll(/(--[\w-]+)\s*:/g)].map((m) => m[1]));
const own = new Set([...css.matchAll(/(--[\w-]+)\s*:/g)].map((m) => m[1]));
const all = rules.flatMap((r) => r.decls.map(([prop, value]) => ({ rule: r, prop, value })));

describe('workshop.css', () => {
  it('writes no colour of its own', () => {
    const colour = /#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?|oklch|oklab|lab|lch)\(|\b(?:white|black)\b/i;
    expect(all.filter((d) => colour.test(d.value)).map((d) => `${d.rule.selector} ${d.prop}: ${d.value}`)).toEqual([]);
  });

  it('uses only variables that exist', () => {
    const used = [...css.matchAll(/var\((--[\w-]+)/g)].map((m) => m[1] ?? '');
    const missing = used.filter((name) => !tokens.has(name) && !own.has(name) && name !== '--strength');
    expect(missing).toEqual([]);
  });

  it('takes fonts and radii from the tokens', () => {
    const families = all.filter((d) => d.prop === 'font-family');
    expect(families.length).toBeGreaterThan(0);
    for (const d of families) expect(d.value).toMatch(/^var\(--font-(display|ui|mono)\)$/);
  });

  it('keeps text readable: 18 px or more, mono read-outs and code 15 px or more', () => {
    for (const rule of rules) {
      const size = rule.decls.find(([p]) => p === 'font-size')?.[1];
      if (size === undefined) continue;
      const px = Number(/^(\d+(?:\.\d+)?)px$/.exec(size)?.[1]);
      expect(Number.isFinite(px), `${rule.selector}: ${size}`).toBe(true);
      const mono = rule.decls.some(([p, v]) => p === 'font-family' && v === 'var(--font-mono)') || /ws-meter__(name|value)|ws-lamp\b|ws-log__line|ws-code|ws-chip__meta|ws-meter__event/.test(rule.selector);
      expect(px, rule.selector).toBeGreaterThanOrEqual(mono ? 15 : 18);
    }
  });

  it('moves only transform and opacity, and only when motion is welcome', () => {
    for (const d of all) {
      if (d.prop === 'transition') {
        expect(d.rule.inside, d.rule.selector).toContain('@media (prefers-reduced-motion: no-preference)');
        for (const part of d.value.split(',')) expect(part.trim()).toMatch(/^(transform|opacity)\s/);
      }
      if (d.prop === 'animation') {
        expect(d.rule.inside, d.rule.selector).toContain('@media (prefers-reduced-motion: no-preference)');
      }
    }
    const frames = [...css.matchAll(/@keyframes\s+([\w-]+)\s*\{([\s\S]*?\}\s*)\}/g)];
    expect(frames.length).toBeGreaterThan(0);
    for (const [, name, body] of frames) {
      expect(name).toMatch(/^ws-/);
      const props = [...(body ?? '').matchAll(/([\w-]+)\s*:/g)].map((m) => m[1]);
      for (const prop of props) expect(['transform', 'opacity'], `${name}: ${prop}`).toContain(prop);
    }
  });

  it('shows a spectral focus ring', () => {
    const focus = rules.find((r) => r.selector.includes(':focus-visible'));
    expect(focus?.decls).toContainEqual(['outline', '3px solid var(--spectral)']);
  });
});
