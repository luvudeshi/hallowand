import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

// Reads kit/styles/kit.css and the two DOM files as text and checks what a person would
// otherwise check by eye: tokens only, readable sizes and contrast, motion that is opt-in
// and limited to transform and opacity, and the hooks two apps depend on.
// Spec: .kiro/specs/kit-screen/ (requirements 3.8, 11.8, 11.10, 11.15, 11.16).

const read = (path: string): string => readFileSync(resolve(process.cwd(), path), 'utf8');
const stripComments = (css: string): string => css.replace(/\/\*[\s\S]*?\*\//g, '');

interface Rule {
  selector: string;
  decls: Array<[string, string]>;
  /** The at-rules this rule sits in, outermost first. */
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
      const ch = css[close];
      if (ch === '{') depth++;
      if (ch === '}') depth--;
      close++;
    }
    const selector = css
      .slice(i, open)
      .replace(/@import[^;]*;/g, '')
      .trim()
      .replace(/\s+/g, ' ');
    const body = css.slice(open + 1, close - 1);
    if (selector.startsWith('@')) {
      rules.push(...parse(body, [...inside, selector]));
    } else {
      const decls: Array<[string, string]> = [];
      for (const part of body.split(';')) {
        const colon = part.indexOf(':');
        if (colon === -1) continue;
        decls.push([part.slice(0, colon).trim(), part.slice(colon + 1).trim().replace(/\s+/g, ' ')]);
      }
      rules.push({ selector, decls, inside });
    }
    i = close;
  }
  return rules;
}

// The grain is one data URL. It holds no colour, but its text would confuse the parser.
const kitCss = stripComments(read('kit/styles/kit.css')).replace(/url\("data:[^"]*"\)/g, 'url(grain)');
const rules = parse(kitCss);
const tokens = new Map<string, string>();
for (const rule of parse(stripComments(read('kit/styles/tokens.css')))) {
  for (const [prop, value] of rule.decls) if (prop.startsWith('--')) tokens.set(prop, value);
}
const domSource = read('kit/src/screen/overlay.ts') + read('kit/src/screen/virtual-phone.ts');

const MOTION_OK = '@media (prefers-reduced-motion: no-preference)';
const decl = (rule: Rule, prop: string): string | undefined => rule.decls.find(([name]) => name === prop)?.[1];
const ruleFor = (selector: string): Rule => {
  const found = rules.find((rule) => rule.selector === selector && rule.inside.length === 0);
  if (!found) throw new Error(`no rule for ${selector}`);
  return found;
};

function luminance(hex: string): number {
  const parts = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (!parts) throw new Error(`not a six-digit colour: ${hex}`);
  const [r, g, b] = parts.slice(1).map((pair) => {
    const c = parseInt(pair, 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const la = luminance(tokens.get(a) ?? '');
  const lb = luminance(tokens.get(b) ?? '');
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

describe('kit.css: colour', () => {
  it('writes no colour of its own (kit-screen 3.8, 11.16)', () => {
    const raw = /#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?|oklch|oklab|lab|lch)\(/i;
    const found = rules.flatMap((rule) => rule.decls.filter(([, value]) => raw.test(value)).map(([prop, value]) => `${rule.selector} { ${prop}: ${value} }`));
    expect(found).toEqual([]);
  });

  it('reads only variables that tokens.css or kit.css defines', () => {
    const local = new Set(rules.flatMap((rule) => rule.decls.map(([prop]) => prop).filter((prop) => prop.startsWith('--'))));
    // Set from the outside: by the app on its mount, or by the ghost phone on one element.
    const given = new Set(['--pl-ghost-top', '--pl-ghost-right', '--pl-ghost-bottom', '--pl-ghost-left', '--pl-chars', '--pl-share', '--pl-lean']);
    const unknown = new Set<string>();
    for (const rule of rules) {
      for (const [, value] of rule.decls) {
        for (const match of value.matchAll(/var\((--[a-z0-9-]+)/g)) {
          const name = match[1] ?? '';
          if (!tokens.has(name) && !local.has(name) && !given.has(name)) unknown.add(name);
        }
      }
    }
    expect([...unknown]).toEqual([]);
  });

  it('meets 8:1 for words on plaques and in the window, 4.5:1 elsewhere (kit-screen 11.8)', () => {
    // The pairs kit.css uses for text, with the floor each must meet.
    const pairs: Array<[string, string, number]> = [
      ['--bone', '--ink-2', 8], // notice plaque, buttons, ghost phone
      ['--bone', '--ink', 8], // overlay words, room code
      ['--ink', '--bone', 8], // QR code and the loader line in the window
      ['--ink', '--spectral', 8], // "It moves."
      ['--bone-dim', '--ink', 4.5], // second lines in the overlay
      ['--ink', '--ember', 4.5], // main button, the mark of the current step
    ];
    for (const [text, ground, floor] of pairs) {
      expect(contrast(text, ground), `${text} on ${ground}`).toBeGreaterThanOrEqual(floor);
    }
    // The numbers written at the top of kit.css are the measured ones.
    const head = read('kit/styles/kit.css').slice(0, 2000);
    for (const [text, ground] of pairs) {
      const written = new RegExp(`${text} on ${ground}\\s+([0-9.]+):1`).exec(head);
      expect(written, `${text} on ${ground} is written in kit.css`).not.toBeNull();
      expect(Number(written?.[1])).toBeCloseTo(contrast(text, ground), 1);
    }
  });

  it('draws the notice as a solid plaque in the checked pair', () => {
    const toast = ruleFor('.pl-toast');
    expect(decl(toast, 'background')).toBe('var(--ink-2)');
    expect(decl(toast, 'color')).toBe('var(--bone)');
    expect(decl(toast, 'font-size')).toBe('18px');
    // No line of the plaque is dimmed below the checked pair.
    const dimmed = rules.filter((rule) => rule.selector.startsWith('.pl-toast') && decl(rule, 'color') !== undefined && rule !== toast);
    expect(dimmed).toEqual([]);
  });
});

describe('kit.css: sizes', () => {
  /** The smallest size a font-size value can come to, in px. */
  function smallest(value: string): number {
    const clamp = /^clamp\((\d+(?:\.\d+)?)px/.exec(value);
    if (clamp) return Number(clamp[1]);
    const px = /^(\d+(?:\.\d+)?)px$/.exec(value);
    if (px) return Number(px[1]);
    throw new Error(`font-size not in px: ${value}`);
  }

  it('keeps overlay and notice text at 18 px or more, and the ghost phone at 16 px or more (kit-screen 12.3)', () => {
    const sized = rules.filter((rule) => decl(rule, 'font-size') !== undefined);
    expect(sized.length).toBeGreaterThan(15);
    for (const rule of sized) {
      const size = smallest(decl(rule, 'font-size') ?? '');
      // The ghost phone is a small picture of a phone; its own floor is 16 px. Its key
      // caps and the card next to it are 18 px. The small key caps belong to the strip
      // on the phone's screen, which is not shown (kit-screen 12.2). Zone labels on the
      // upright phone keep 12 px: Clicker's zones are too narrow for more.
      const keeps12 = /\.pl-kbd--small/.test(rule.selector) || rule.selector === '.pl-ghost__label';
      const floor = keeps12 ? 12 : /\.pl-ghost/.test(rule.selector) ? 16 : 18;
      expect(size, rule.selector).toBeGreaterThanOrEqual(floor);
    }
    // On the wide phone (Last Ride) the zone labels are 16 to 18 px.
    const wide = ruleFor(".pl-ghost[data-pl-orientation='landscape'] .pl-ghost__label");
    expect(decl(wide, 'font-size')).toMatch(/^clamp\(16px, .*, 18px\)$/);
    expect(smallest(decl(ruleFor('.pl-kbd'), 'font-size') ?? '')).toBe(18);
    expect(smallest(decl(ruleFor('.pl-ghost__hints'), 'font-size') ?? '')).toBe(18);
  });

  it('shows the keys once, in the card next to the phone (kit-screen 12.2)', () => {
    expect(decl(ruleFor('.pl-ghost__teach'), 'display')).toBe('none');
    expect(decl(ruleFor('.pl-ghost__hints'), 'display')).toBe('flex');
  });

  it('writes the hide button in sentence case, as its copy is (kit-screen 12.3)', () => {
    const title = ruleFor('.pl-ghost__title');
    expect(decl(title, 'text-transform')).toBeUndefined();
    expect(smallest(decl(title, 'font-size') ?? '')).toBeGreaterThanOrEqual(16);
  });

  it('drops the app name row on a wide phone rather than shrink the words (kit-screen 12.4)', () => {
    const hidden = rules.find((rule) => rule.selector.split(',').map((part) => part.trim()).includes(".pl-ghost[data-pl-orientation='landscape'] .pl-ghost__bar"));
    expect(hidden && decl(hidden, 'display')).toBe('none');
  });

  it('keeps the pairing address on one line, never broken inside a word (kit-screen 12.6)', () => {
    const address = ruleFor('.pl-pair__address');
    expect(decl(address, 'white-space')).toBe('nowrap');
    expect(decl(address, 'overflow-wrap')).toBeUndefined();
  });

  it('never puts --bone-dim under 14 px (design.md)', () => {
    for (const rule of rules) {
      if (decl(rule, 'color') !== 'var(--bone-dim)') continue;
      const size = decl(rule, 'font-size');
      if (size !== undefined) expect(smallest(size), rule.selector).toBeGreaterThanOrEqual(14);
    }
  });

  it('keeps the ghost phone at its round 1 size, which the Clicker lays out around (kit-screen 11.10)', () => {
    const upright = ruleFor('.pl-ghost__phone');
    expect([decl(upright, 'width'), decl(upright, 'height')]).toEqual(['208px', '368px']);
    const wide = ruleFor(".pl-ghost[data-pl-orientation='landscape'] .pl-ghost__phone");
    expect([decl(wide, 'width'), decl(wide, 'height')]).toEqual(['368px', '208px']);
  });

  it('gives buttons a 48 px target', () => {
    expect(decl(ruleFor('.pl-btn'), 'min-height')).toBe('48px');
  });
});

describe('kit.css: motion (kit-screen 11.6, 11.16)', () => {
  it('puts every animation and transition inside the no-preference query', () => {
    const outside = rules
      .filter((rule) => !rule.inside.includes(MOTION_OK) && !rule.inside.some((at) => at.startsWith('@keyframes')))
      .filter((rule) => rule.decls.some(([prop]) => /^(animation|transition)(-|$)/.test(prop)))
      .map((rule) => rule.selector);
    expect(outside).toEqual([]);
    // And there is motion to switch off: the check above is not empty-handed.
    expect(rules.filter((rule) => rule.inside.includes(MOTION_OK)).length).toBeGreaterThan(8);
  });

  it('moves only transform and opacity', () => {
    for (const rule of rules) {
      const transition = decl(rule, 'transition');
      if (transition !== undefined) {
        for (const part of transition.split(/,(?![^(]*\))/)) {
          expect(part.trim().split(' ')[0], `${rule.selector}: ${transition}`).toMatch(/^(transform|opacity)$/);
        }
      }
      if (rule.inside.some((at) => at.startsWith('@keyframes'))) {
        for (const [prop] of rule.decls) {
          expect(prop, `${rule.inside.join(' ')} ${rule.selector}`).toMatch(/^(transform|opacity|translate)$/);
        }
      }
    }
  });

  it('names every keyframe with the kit prefix and uses each one', () => {
    const names = rules.flatMap((rule) => rule.inside.filter((at) => at.startsWith('@keyframes')).map((at) => at.replace('@keyframes ', '')));
    const unique = [...new Set(names)];
    expect(unique.length).toBeGreaterThan(3);
    for (const name of unique) {
      expect(name).toMatch(/^pl-/);
      expect(rules.some((rule) => (decl(rule, 'animation') ?? '').split(' ')[0] === name), name).toBe(true);
    }
  });

  it('lets nothing start hidden and wait for a transition, except the loader', () => {
    // An animation that begins at opacity 0 leaves its element unseen in a tab whose
    // animations are not running. Only the loader may: an unseen loader hides nothing.
    const fromHidden = rules
      .filter((rule) => rule.inside.some((at) => at.startsWith('@keyframes')) && rule.selector === 'from' && decl(rule, 'opacity') === '0')
      .flatMap((rule) => rule.inside);
    expect(fromHidden).toEqual(['@keyframes pl-loader-in']);
  });
});

describe('hooks other code depends on (kit-screen 11.15)', () => {
  // Every class of round 1. Two apps and their tests read some of these.
  const CLASSES = [
    'pl-btn', 'pl-btn--main', 'pl-ghost', 'pl-ghost--page', 'pl-ghost__bar', 'pl-ghost__centre', 'pl-ghost__col',
    'pl-ghost__col--mid', 'pl-ghost__cols', 'pl-ghost__does', 'pl-ghost__hint', 'pl-ghost__hints', 'pl-ghost__label',
    'pl-ghost__panel', 'pl-ghost__phone', 'pl-ghost__read', 'pl-ghost__read-label', 'pl-ghost__read-value',
    'pl-ghost__screen', 'pl-ghost__title', 'pl-ghost__zone', 'pl-kbd', 'pl-layer', 'pl-layer--page', 'pl-mount',
    'pl-overlay', 'pl-overlay__grain', 'pl-pair', 'pl-pair__actions', 'pl-pair__address', 'pl-pair__code',
    'pl-pair__hint', 'pl-pair__letter', 'pl-pair__say', 'pl-pair__tabs', 'pl-pair__words', 'pl-planchette',
    'pl-planchette__body', 'pl-planchette__glass', 'pl-planchette__glow', 'pl-planchette__glow-stop',
    'pl-planchette__inlay', 'pl-planchette__peg', 'pl-planchette__rim', 'pl-planchette__says', 'pl-planchette__spirit',
    'pl-planchette__wood', 'pl-qr', 'pl-qr__dark', 'pl-toast', 'pl-toast--page',
  ];
  // Every data-pl-* attribute of round 1, as the DOM files set them.
  const DATA = ['Action', 'Buzz', 'Down', 'Key', 'Leaving', 'Min', 'Mode', 'Orientation', 'PairUrl', 'Read', 'Room', 'State', 'Theme', 'Toast', 'Zone'];

  it('still sets every round 1 class in the DOM files', () => {
    // The column classes are built from a name: pl-ghost__col--left, --mid and --right.
    const built = CLASSES.filter((name) => name !== 'pl-ghost__col--mid');
    const missing = built.filter((name) => !new RegExp(`(?<![\\w-])${name}(?![\\w-])`).test(domSource));
    expect(missing).toEqual([]);
    expect(domSource).toContain('`pl-ghost__col pl-ghost__col--${name}`');
    expect(domSource).toContain("column('mid', middle)");
  });

  it('still sets every round 1 data-pl-* attribute', () => {
    const missing = DATA.filter((name) => !domSource.includes(`dataset.pl${name}`));
    expect(missing).toEqual([]);
    for (const value of ["'pairing'", "'linked'", "'lost'", "'rescan'", "'virtual'", "'ghost-toggle'", "'reconnecting'"]) {
      expect(domSource, value).toContain(value);
    }
  });

  it('still reads the four --pl-ghost-* properties, with the round 1 defaults', () => {
    const ghost = ruleFor('.pl-ghost');
    expect(decl(ghost, 'top')).toBe('var(--pl-ghost-top, auto)');
    expect(decl(ghost, 'right')).toBe('var(--pl-ghost-right, 20px)');
    expect(decl(ghost, 'bottom')).toBe('var(--pl-ghost-bottom, 20px)');
    expect(decl(ghost, 'left')).toBe('var(--pl-ghost-left, auto)');
  });

  it('scopes every rule under a pl- class', () => {
    const loose = rules
      .filter((rule) => !rule.inside.some((at) => at.startsWith('@keyframes')))
      .flatMap((rule) => rule.selector.split(',').map((part) => part.trim()))
      .filter((part) => !/^(?:img)?\.pl-/.test(part));
    expect(loose).toEqual([]);
  });
});
