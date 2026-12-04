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

// The two-way switches (Held, Accent). Spec: .kiro/specs/kit-workshop/ (requirement 15.3, 15.5).
describe('workshop.css: an option that cannot be picked, and the focus ring of a switch', () => {
  const rule = (selector: string): Rule | undefined => rules.find((r) => r.selector === selector && r.inside.length === 0);

  it('dims an option marked aria-disabled and takes its pointer away (15.3)', () => {
    const off = rule(".ws-seg__opt[aria-disabled='true']");
    expect(off?.decls).toContainEqual(['cursor', 'default']);
    expect(off?.decls.find(([p]) => p === 'color')?.[1]).toMatch(/^color-mix\(in srgb, var\(--bone-dim\) \d+%, var\(--ink\)\)$/);
  });

  it('does not hide it or take it out of the Tab order (15.5)', () => {
    const off = rule(".ws-seg__opt[aria-disabled='true']");
    const props = off?.decls.map(([p]) => p) ?? [];
    expect(props).not.toContain('display');
    expect(props).not.toContain('visibility');
    expect(props).not.toContain('pointer-events');
    expect(props).not.toContain('opacity'); // opacity would dim the focus ring too
  });

  it('draws the focus ring inside the option, where the box cannot cut it (15.5)', () => {
    expect(rule('.ws-seg')?.decls).toContainEqual(['overflow', 'hidden']);
    expect(rule('.ws-seg__opt:focus-visible')?.decls).toContainEqual(['outline-offset', '-3px']);
  });
});

// Focus rings need 5 px of room (3 px wide, 2 px away). Spec: .kiro/specs/kit-workshop/ (requirement 16).
describe('workshop.css: every focus ring shows whole', () => {
  const decl = (selector: string, prop: string): string | undefined => rules.find((r) => r.selector === selector && r.inside.length === 0)?.decls.find(([p]) => p === prop)?.[1];
  const ROOM = 3 + 2;

  it('the ring is 3 px wide and 2 px away, which the rules below rely on', () => {
    expect(decl('.ws :focus-visible', 'outline')).toBe('3px solid var(--spectral)');
    expect(decl('.ws :focus-visible', 'outline-offset')).toBe('2px');
  });

  it('draws the ring of a tab inside the tab (16.1)', () => {
    expect(decl('.ws-tab:focus-visible', 'outline-offset')).toBe('-3px');
  });

  it('leaves room for the ring when Tab scrolls the Design column or a panel (16.2)', () => {
    for (const selector of ['.ws-col--design', '.ws-panel']) {
      expect(decl(selector, 'overflow-y')).toBe('auto');
      expect(Number.parseFloat(decl(selector, 'scroll-padding') ?? '0')).toBeGreaterThanOrEqual(ROOM);
    }
  });

  it('leaves the same room when the page itself scrolls, in a narrow window (16.2)', () => {
    expect(Number.parseFloat(decl('html', 'scroll-padding') ?? '0')).toBeGreaterThanOrEqual(ROOM);
  });
});

// The Design column's rows put a name left of its control. Spec: .kiro/specs/kit-workshop/
// (requirement 17.1).
describe('workshop.css: the widest switch fits beside its name', () => {
  const decl = (selector: string, prop: string): string | undefined => rules.find((r) => r.selector === selector && r.inside.length === 0)?.decls.find(([p]) => p === prop)?.[1];
  const px = (value: string | undefined): number => Number.parseFloat(value ?? 'NaN');
  // The Accent switch (Ember, Spectral) without its options' side padding and the space after
  // each dot: two dots, two words, the box's border and the line between the options. Measured
  // in Chrome with the page's own fonts (203 px with 10 px padding and a 7 px space).
  const ACCENT_INK = 203 - 4 * 10 - 2 * 7;

  it('the Design column leaves the Accent switch its whole width (17.1)', () => {
    const column = px(decl('.ws', '--ws-design-w'));
    // padding: top, sides, bottom.
    const side = px(decl('.ws-col--design', 'padding')?.split(' ')[1]);
    const border = px(decl('.ws-col--design, .ws-col--gets', 'border'));
    const row = decl('.ws-group--basics .ws-field, .ws-pair__part', 'grid-template-columns') ?? '';
    const name = px(row);
    const gap = px(decl('.ws-group--basics .ws-field, .ws-pair__part', 'gap'));
    expect(row).toBe(`${name}px minmax(0, 1fr)`);
    for (const n of [column, side, border, name, gap]) expect(Number.isFinite(n)).toBe(true);
    const optionSide = px(decl('.ws-seg__opt', 'padding')?.split(' ')[1]);
    const afterDot = px(decl('.ws-seg__opt', 'gap'));
    for (const n of [optionSide, afterDot]) expect(Number.isFinite(n)).toBe(true);
    const room = column - 2 * border - 2 * side - name - gap;
    const widestSwitch = ACCENT_INK + 4 * optionSide + 2 * afterDot;
    expect(room).toBeGreaterThanOrEqual(widestSwitch);
  });
});

// The controls under the preview phone. Spec: .kiro/specs/kit-workshop/ (requirement 13.1, 13.2).
describe('workshop.css: the controls row with three motions', () => {
  const decl = (selector: string, prop: string): string | undefined => rules.find((r) => r.selector === selector && r.inside.length === 0)?.decls.find(([p]) => p === prop)?.[1];
  const THREE = ".ws-hand[data-parts='3']";

  it('lets the three cards share the column and shrink (13.1)', () => {
    expect(decl(`${THREE} .ws-hand__part`, 'flex')).toBe('1 1 0');
    expect(decl(`${THREE} .ws-hand__part`, 'min-width')).toBe('0');
    expect(decl(`${THREE} .ws-hand__part`, 'max-width')).toBe('max-content');
  });

  it('lets the track and the pad shrink with their card (13.1)', () => {
    expect(decl('.ws-hand__part', 'grid-template-columns')).toBe('minmax(0, 1fr)');
    expect(decl('.ws-tilt__track', 'max-width')).toBe('100%');
    expect(decl('.ws-aim__pad', 'max-width')).toBe('100%');
  });

  it('fits three cards into the narrowest column, 318 px wide (13.1)', () => {
    const px = (value: string | undefined): number => Number(/^(\d+)px$/.exec(value ?? '')?.[1]);
    const gap = px(decl(THREE, 'gap'));
    const side = px(decl(`${THREE} .ws-hand__part`, 'padding'));
    const shakeSide = px(decl(`${THREE} .ws-shake__btn`, 'padding')?.split(' ')[1]);
    // A third of the column, less the card's padding and 1 px borders, is the room inside a card.
    const inner = (318 - 2 * gap) / 3 - 2 * side - 2;
    expect(inner).toBeGreaterThanOrEqual(80);
    // "Shake" is 5 letters at 18 px, about 52 px, plus the button's padding and borders.
    expect(52 + 2 * shakeSide + 2).toBeLessThanOrEqual(inner);
  });

  it('leaves one and two motions as they were (13.2)', () => {
    expect(decl('.ws-hand', 'gap')).toBe('10px');
    expect(decl('.ws-hand__part', 'padding')).toBe('8px 12px');
    expect(decl('.ws-tilt__track', 'width')).toBe('170px');
    expect(decl('.ws-aim__pad', 'width')).toBe('96px');
    expect(decl('.ws-shake__btn', 'padding')).toBe('4px 18px');
    const narrow = rules.filter((r) => r.selector.includes('.ws-hand') && r.selector.includes('data-parts'));
    for (const rule of narrow) expect(rule.selector).toContain("[data-parts='3']");
  });
});
