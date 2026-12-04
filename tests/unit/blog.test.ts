// The blog post page. Spec: .kiro/specs/site/blog.md.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = resolve(__dirname, '../..');
const read = (path: string): string => readFileSync(resolve(root, path), 'utf8');
const html = read('blog/index.html');
const css = read('blog/blog.css');
const tokens = read('kit/styles/tokens.css');

/** The stylesheet without comments and without the grain picture's data URL. */
const rules = css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/url\("data:[^"]*"\)/g, 'url()');

describe('blog page: the document', () => {
  it('has one h1, a title and a description (1.1)', () => {
    expect(html.match(/<h1[\s>]/g)).toHaveLength(1);
    expect(html).toMatch(/<title>[^<]{10,}<\/title>/);
    expect(html).toMatch(/<meta\s+name="description"\s+content="[^"]{50,}"/);
  });

  it('loads no script (1.2)', () => {
    expect(html).not.toMatch(/<script/i);
  });

  it('is in the build (1.3)', () => {
    expect(read('vite.config.ts')).toContain("resolve(root, 'blog/index.html')");
  });

  it('has no draft marks, em dashes or exclamation marks in its text (3.1)', () => {
    const text = html.replace(/<!--[\s\S]*?-->/g, '').replace(/<!doctype html>/i, '').replace(/<[^>]+>/g, ' ');
    expect(text).not.toContain('[CONFIRM');
    expect(text).not.toMatch(/[\u2013\u2014]/);
    expect(text).not.toContain('!');
  });

  it('every link in the section list points at a heading on the page', () => {
    const targets = [...html.matchAll(/<li><a href="#([a-z-]+)">/g)].map((m) => m[1]);
    expect(targets.length).toBeGreaterThan(3);
    for (const id of targets) expect(html).toContain(`<h2 id="${id}">`);
  });
});

describe('blog.css: colours and fonts come from the tokens', () => {
  it('holds no colour value of its own (property 2)', () => {
    expect(rules).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(rules).not.toMatch(/\b(?:rgb|rgba|hsl|hsla|oklch)\(/);
  });

  it('uses only custom properties that exist (property 1)', () => {
    const known = new Set([...tokens.matchAll(/(--[a-z0-9-]+)\s*:/g)].map((m) => m[1]));
    for (const m of rules.matchAll(/(--[a-z0-9-]+)\s*:/g)) known.add(m[1] as string);
    const used = [...rules.matchAll(/var\((--[a-z0-9-]+)/g)].map((m) => m[1]);
    expect(used.length).toBeGreaterThan(10);
    for (const name of used) expect(known, name).toContain(name);
  });

  it('names font families only through the tokens', () => {
    const families = [...rules.matchAll(/font-family:\s*([^;]+);/g)].map((m) => (m[1] as string).trim());
    expect(families.length).toBeGreaterThan(0);
    for (const family of families) expect(family).toMatch(/^var\(--font-(display|ui|mono)\)$/);
  });

  it('moves only when the reader allows it (property 3)', () => {
    const start = rules.indexOf('@media (prefers-reduced-motion: no-preference)');
    expect(start).toBeGreaterThan(0);
    expect(rules.slice(0, start)).not.toMatch(/\banimation|\btransition/);
  });

  it('keeps the focus ring from design.md (2.5)', () => {
    expect(rules).toMatch(/:focus-visible\s*\{[^}]*outline:\s*3px solid var\(--spectral\)/);
  });
});
