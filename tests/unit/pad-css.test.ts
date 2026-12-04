import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

// Reads kit/styles/pad.css as text and checks the rules a person would otherwise have to
// check by eye: tokens only, readable sizes and contrast, motion limited to opacity and
// transform. Spec: .kiro/specs/kit-pad/ (requirements 5.8, 6.5, 11.1, 11.4, 11.5, and 14 to 16
// for the look and feel pass).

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
    const selector = css.slice(i, open).trim().replace(/\s+/g, ' ');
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

const padCss = stripComments(read('kit/styles/pad.css'));
const tokensCss = stripComments(read('kit/styles/tokens.css'));
const rules = parse(padCss);
const tokenRules = parse(tokensCss);

const tokens = new Map<string, string>();
for (const rule of tokenRules) for (const [prop, value] of rule.decls) if (prop.startsWith('--')) tokens.set(prop, value);

/** Custom properties pad.css defines itself (the theme's accent pair). */
const locals = new Map<string, string[]>();
for (const rule of rules) {
  for (const [prop, value] of rule.decls) {
    if (prop.startsWith('--')) locals.set(prop, [...(locals.get(prop) ?? []), value]);
  }
}

/** Custom properties the view sets inline on an element. */
const VIEW_SET = ['--tx', '--ty', '--zw', '--zh', '--fill', '--hc', '--feel-x', '--feel-w', '--aim-x', '--aim-y', '--wisp-rx', '--wisp-ry'];

const varsIn = (value: string): string[] => [...value.matchAll(/var\(\s*(--[\w-]+)/g)].map((m) => m[1] ?? '');
/** The last value wins, as in the cascade. */
const decl = (rule: Rule, prop: string): string | undefined => rule.decls.filter(([p]) => p === prop).at(-1)?.[1];
const find = (selector: string): Rule[] => rules.filter((r) => r.selector.split(',').some((s) => s.trim() === selector));
/** Everything pad.css says for one selector outside any at-rule, in file order. */
const first = (selector: string): Rule => {
  const matches = find(selector).filter((r) => r.inside.length === 0);
  if (matches.length === 0) throw new Error(`no rule for ${selector}`);
  return { selector, decls: matches.flatMap((r) => r.decls), inside: [] };
};

function luminance(hex: string): number {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  if (m === null || m[1] === undefined) throw new Error(`not a six-digit hex colour: ${hex}`);
  const n = parseInt(m[1], 16);
  const channel = (c: number): number => {
    const s = c / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel((n >> 16) & 255) + 0.7152 * channel((n >> 8) & 255) + 0.0722 * channel(n & 255);
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

/** The token colours a `var(--x)` value can stand for (a local such as --accent has one per theme). */
function coloursOf(value: string): string[] {
  const out: string[] = [];
  for (const name of varsIn(value)) {
    const token = tokens.get(name);
    if (token !== undefined) out.push(token);
    else for (const local of locals.get(name) ?? []) out.push(...coloursOf(local));
  }
  return out;
}

describe('pad.css uses tokens only (kit-pad 11.1)', () => {
  it('parses into rules', () => {
    expect(rules.length).toBeGreaterThan(40);
    expect(tokens.get('--ink')).toBe('#0d0a12');
  });

  it('has no colour literal', () => {
    const named =
      /\b(black|white|red|green|blue|yellow|orange|purple|pink|gr[ae]y|silver|gold|brown|cyan|magenta|teal|navy|maroon|olive|lime|aqua|fuchsia|indigo|violet|crimson|ivory|beige|tan|coral|salmon)\b/i;
    const functions = /\b(rgba?|hsla?|hwb|lab|lch|oklab|oklch|color|color-mix)\(/i;
    const bad: string[] = [];
    for (const rule of rules) {
      for (const [prop, value] of rule.decls) {
        if (/#[0-9a-f]{3,8}\b/i.test(value) || functions.test(value) || named.test(value)) {
          bad.push(`${rule.selector} { ${prop}: ${value} }`);
        }
      }
    }
    expect(bad).toEqual([]);
  });

  it('only uses custom properties that exist', () => {
    const view = read('kit/src/pad/view.ts');
    for (const name of VIEW_SET) expect(view, `view.ts sets ${name}`).toContain(`'${name}'`);
    const unknown: string[] = [];
    for (const rule of rules) {
      for (const [, value] of rule.decls) {
        for (const name of varsIn(value)) {
          if (!tokens.has(name) && !locals.has(name) && !VIEW_SET.includes(name)) unknown.push(`${rule.selector}: ${name}`);
        }
      }
    }
    expect(unknown).toEqual([]);
    // The theme's own properties point straight at tokens.
    for (const [name, values] of locals) {
      for (const value of values) {
        const used = varsIn(value);
        expect(used, `${name}: ${value}`).toHaveLength(1);
        expect(tokens.has(used[0] ?? ''), `${name}: ${value}`).toBe(true);
      }
    }
  });

  it('takes every font from a token', () => {
    const fonts = rules.flatMap((r) => r.decls.filter(([p]) => p === 'font-family' || p === 'font').map(([, v]) => v));
    expect(fonts.length).toBeGreaterThan(5);
    for (const value of fonts) expect(value).toMatch(/^var\(--font-(display|ui|mono)\)$/);
  });

  it('gives each theme its accent', () => {
    expect(decl(first('.pad'), '--accent')).toBe('var(--ember)');
    expect(decl(first(".pad[data-theme='spectral']"), '--accent')).toBe('var(--spectral)');
  });
});

describe('pad.css is readable (kit-pad 11.2, 11.4)', () => {
  it('has no text under 16 px, zone labels from 18 px, notes from 20 px', () => {
    const sizes = rules.flatMap((r) => r.decls.filter(([p]) => p === 'font-size').map(([, v]) => [r.selector, v] as const));
    expect(sizes.length).toBeGreaterThan(10);
    for (const [selector, value] of sizes) {
      const px = [...value.matchAll(/(\d+(?:\.\d+)?)px/g)].map((m) => Number(m[1]));
      expect(px.length, `${selector}: ${value}`).toBeGreaterThan(0);
      // The smallest px figure is the floor: a plain size, or the first argument of clamp().
      const floor = value.startsWith('clamp(') ? px[0] ?? 0 : Math.min(...px);
      expect(floor, `${selector}: ${value}`).toBeGreaterThanOrEqual(16);
      expect(value, selector).not.toMatch(/\d(em|rem|vw|vh|%)/);
    }
    expect(decl(first('.pad-zone__name'), 'font-size')).toMatch(/^clamp\(18px,/);
    expect(decl(first('.pad-zone__name'), 'font-family')).toBe('var(--font-mono)');
    expect(decl(first('.pad-zone__name'), 'text-transform')).toBe('uppercase');
    expect(Number.parseFloat(decl(first('.pad-notes'), 'font-size') ?? '0')).toBeGreaterThanOrEqual(20);
    // Small labels and the no-motion line are 16 px.
    for (const selector of ['.pad-readout__label', '.pad-zone__mode', '.pad-note__text', '.pad-start__note', '.pad-form__label']) {
      expect(Number.parseFloat(decl(first(selector), 'font-size') ?? '0'), selector).toBeGreaterThanOrEqual(16);
    }
  });

  it('keeps every text colour at 4.5:1 or better on what it sits on', () => {
    const surfaces = ['--ink', '--ink-2'].map((name) => tokens.get(name) ?? '');
    let checked = 0;
    for (const rule of rules) {
      const colour = decl(rule, 'color');
      if (colour === undefined || colour === 'currentColor') continue;
      const fronts = coloursOf(colour);
      expect(fronts.length, `${rule.selector}: ${colour}`).toBeGreaterThan(0);
      const own = decl(rule, 'background') ?? decl(rule, 'background-color');
      const backs = own !== undefined && coloursOf(own).length > 0 ? coloursOf(own) : surfaces;
      for (const front of fronts) {
        for (const back of backs) {
          expect(contrast(front, back), `${rule.selector}: ${front} on ${back}`).toBeGreaterThanOrEqual(4.5);
          checked++;
        }
      }
    }
    expect(checked).toBeGreaterThan(15);
  });

  it('puts the zone label on a solid plaque', () => {
    const label = first('.pad-zone__label');
    expect(decl(label, 'background')).toBe('var(--ink)');
    expect(decl(label, 'color')).toBe('var(--bone)');
    expect(decl(label, 'opacity')).toBeUndefined();
  });
});

describe('pad.css is phone-first (kit-pad 5.8, 6.5, 11.5)', () => {
  it('stops the page from scrolling or bouncing', () => {
    const page = first('html');
    expect(decl(page, 'overflow')).toBe('hidden');
    expect(decl(page, 'overscroll-behavior')).toBe('none');
    expect(decl(page, 'position')).toBe('fixed');
  });

  it('keeps the browser out of the way on zones', () => {
    for (const selector of ['.pad-zone', '.pad-stage']) {
      const rule = first(selector);
      expect(decl(rule, 'touch-action'), selector).toBe('none');
      expect(decl(rule, 'user-select'), selector).toBe('none');
      expect(decl(rule, '-webkit-user-select'), selector).toBe('none');
      expect(decl(rule, '-webkit-touch-callout'), selector).toBe('none');
    }
    expect(decl(first('.pad-zone'), '-webkit-tap-highlight-color')).toBe('transparent');
  });

  it('lets only the notes scroll', () => {
    const notes = first('.pad-notes');
    expect(decl(notes, 'touch-action')).toBe('pan-y');
    expect(decl(notes, 'overflow-y')).toBe('auto');
    expect(decl(notes, 'overscroll-behavior')).toBe('contain');
    const scrollers = rules.filter((r) => r.decls.some(([p, v]) => /^overflow(-y)?$/.test(p) && /auto|scroll/.test(v)));
    expect(scrollers.map((r) => r.selector)).toEqual(['.pad-notes']);
  });

  it('reads the safe-area insets and pads the full-screen cards with them', () => {
    for (const selector of ['.pad-probe', '.pad-card', '.pad-start']) {
      const rule = first(selector);
      for (const side of ['top', 'right', 'bottom', 'left']) {
        expect(decl(rule, `padding-${side}`), `${selector} ${side}`).toContain(`env(safe-area-inset-${side}, 0px)`);
      }
    }
  });

  it('turns the stage for landscape layouts', () => {
    expect(decl(first(".pad-stage[data-rotation='90']"), 'transform')).toBe('translate(-50%, -50%) rotate(90deg)');
    expect(decl(first(".pad-stage[data-rotation='-90']"), 'transform')).toBe('translate(-50%, -50%) rotate(-90deg)');
  });

  it('starts the glow at the touch point', () => {
    const glow = first('.pad-zone::after');
    expect(decl(glow, 'background')).toContain('circle at var(--tx, 50%) var(--ty, 50%)');
    expect(decl(glow, 'transform-origin')).toBe('var(--tx, 50%) var(--ty, 50%)');
    expect(decl(glow, 'opacity')).toBe('0');
  });
});

describe('pad.css details from the polish round (kit-pad 1.2, 2.5, 6.3)', () => {
  it('gives the code input a clear edge, big spaced mono letters and a focus ring', () => {
    const input = first('.pad-form__input');
    expect(decl(input, 'border')).toBe('2px solid var(--bone-dim)');
    expect(decl(input, 'font-family')).toBe('var(--font-mono)');
    expect(decl(input, 'text-transform')).toBe('uppercase');
    expect(Number.parseFloat(decl(input, 'font-size') ?? '0')).toBeGreaterThanOrEqual(32);
    expect(Number.parseFloat(decl(input, 'letter-spacing') ?? '0')).toBeGreaterThanOrEqual(0.3);
    const focus = first('.pad-form__input:focus');
    expect(decl(focus, 'outline')).toBe('3px solid var(--spectral)');
    expect(decl(focus, 'border-color')).toBe('var(--spectral)');
    // The edge itself can be seen: at least 3:1 against the field and the page.
    const edge = tokens.get('--bone-dim') ?? '';
    expect(contrast(edge, tokens.get('--ink-2') ?? '')).toBeGreaterThanOrEqual(3);
    expect(contrast(edge, tokens.get('--ink') ?? '')).toBeGreaterThanOrEqual(3);
  });

  it('fills the meter with the accent and marks a full one with more than colour', () => {
    expect(decl(first('.pad-meter__fill'), 'background')).toBe('var(--accent)');
    // The meter is a vial since the look and feel pass: it fills upward from the bottom.
    expect(decl(first('.pad-meter__fill'), 'transform')).toBe('scaleY(var(--fill, 0))');
    expect(decl(first('.pad-meter__fill'), 'transform-origin')).toBe('center bottom');
    const glow = first(".pad-readout[data-kind='meter']::after");
    expect(decl(glow, 'opacity')).toBe('0');
    expect(decl(glow, 'border')).toBe('2px solid var(--accent)');
    expect(decl(glow, 'box-shadow')).toContain('var(--accent)');
    expect(decl(first(".pad-readout[data-full='true']::after"), 'opacity')).toBe('1');
  });

  it('keeps the no-motion line and the decorations out of the way of touches', () => {
    for (const selector of ['.pad-note', '.pad-web', '.pad-panel > .pad-mark', '.pad-zone__label', '.pad-strip']) {
      expect(decl(first(selector), 'pointer-events'), selector).toBe('none');
    }
    expect(Number(decl(first('.pad-web'), 'opacity'))).toBeLessThanOrEqual(0.25);
    expect(Number(decl(first('.pad-panel > .pad-mark'), 'opacity'))).toBeLessThanOrEqual(0.12);
  });
});

describe('pad.css look and feel (kit-pad 14, 15, 16)', () => {
  it('moves the horizon and the wisp with the hand, by transform only', () => {
    const rider = decl(first('.pad-feel__rider'), 'transform') ?? '';
    expect(rider).toContain('translate(calc(var(--feel-x, 0) * var(--feel-w, 120px))');
    expect(rider).toContain('rotate(calc(var(--feel-x, 0) *');
    const wisp = decl(first('.pad-wisp'), 'transform') ?? '';
    expect(wisp).toBe('translate(calc(var(--aim-x, 0) * var(--wisp-rx, 60px)), calc(var(--aim-y, 0) * var(--wisp-ry, 60px)))');
    // Nothing else reads the hand: no layout property depends on it.
    for (const rule of rules) {
      for (const [prop, value] of rule.decls) {
        if (/var\(--(feel-x|aim-x|aim-y)\b/.test(value)) expect(prop, `${rule.selector} { ${prop}: ${value} }`).toBe('transform');
      }
    }
  });

  it('keeps the new decorations out of the way of touches', () => {
    for (const selector of ['.pad-glow', '.pad-sky', '.pad-wisp', '.pad-feel', '.pad-start__ring', '.pad-zone__face', '.pad-pips']) {
      expect(decl(first(selector), 'pointer-events'), selector).toBe('none');
    }
  });

  it('sets the notes as a cue card: dark ink on bone paper, ruled to the line height', () => {
    const notes = first('.pad-notes');
    expect(decl(notes, 'color')).toBe('var(--ink)');
    expect(decl(notes, 'font-family')).toBe('var(--font-display)');
    expect(decl(notes, 'background')).toContain('var(--bone)');
    const size = Number.parseFloat(decl(notes, 'font-size') ?? '0');
    const line = Number.parseFloat(decl(notes, 'line-height') ?? '0');
    expect(decl(notes, 'line-height')).toMatch(/^\d+px$/);
    expect(line / size).toBeGreaterThanOrEqual(1.5);
    // The ruled lines repeat once per line of text.
    expect(decl(notes, 'background')).toContain(`${line}px)`);
    expect(contrast(tokens.get('--ink') ?? '', tokens.get('--bone') ?? '')).toBeGreaterThanOrEqual(8);
  });

  it('sizes the hero from its own length, never under 34 px', () => {
    const hero = first('.pad-hero__head');
    expect(decl(hero, 'font-size')).toMatch(/^clamp\(34px, .*var\(--hc, 3\)/);
    expect(decl(hero, 'font-family')).toBe('var(--font-display)');
    expect(decl(hero, 'white-space')).toBe('nowrap');
  });

  it('gives known zones their own face and leaves the rest a plain slab', () => {
    for (const selector of [
      ".pad-zone[data-glyph='flame']::before",
      ".pad-zone[data-glyph='tomb']::before",
      ".pad-zone[data-glyph='next']::before",
      ".pad-zone[data-weight='lead'] .pad-zone__glyph",
      ".pad-zone[data-weight='quiet']::before",
      ".pad-zone[data-shape='seal'] .pad-zone__glyph",
      ".pad-zone[data-shape='charm'] .pad-zone__glyph",
    ]) {
      expect(find(selector).length, selector).toBeGreaterThan(0);
    }
    // The plain slab needs no attribute at all.
    expect(decl(first('.pad-zone::before'), 'background')).toBeDefined();
  });

  it('shows a press within 100 ms, and has a still pressed state', () => {
    const quick = ['.pad-zone.is-down::after', '.pad-zone::before', '.pad-zone__face', '.pad-zone__glyph'];
    for (const selector of quick) {
      const transition = find(selector)
        .map((r) => decl(r, 'transition'))
        .find((t) => t !== undefined);
      expect(transition, selector).toBeDefined();
      const firstMs = Number(/(\d+)ms/.exec(transition ?? '')?.[1]);
      expect(firstMs, `${selector}: ${transition}`).toBeLessThanOrEqual(100);
    }
    // With motion off the pressed look is still there: it is not inside the motion block.
    const pressed = rules.filter((r) => r.inside.length === 0 && r.selector.includes('.is-down'));
    expect(pressed.length).toBeGreaterThan(2);
  });

  it('has one entrance, tied to the first appearance of the pad', () => {
    const entering = rules.filter((r) => decl(r, 'animation')?.startsWith('pad-rise'));
    expect(entering.length).toBeGreaterThan(0);
    for (const rule of entering) {
      for (const selector of rule.selector.split(',')) expect(selector.trim()).toMatch(/^\.pad-stage\.is-entering /);
    }
  });
});

describe('pad.css round 2: loader, arrival, fire in the vial (kit-pad 17, 18, 19)', () => {
  const MOTION = '@media (prefers-reduced-motion: no-preference)';
  const inMotion = (selector: string): Rule[] => find(selector).filter((r) => r.inside[0] === MOTION);

  it('draws the loader ring still, and turns it only where motion is allowed', () => {
    expect(decl(first('.pad-ring__arc'), 'stroke')).toBe('var(--accent)');
    expect(decl(first('.pad-ring__arc'), 'stroke-dasharray')).toBe('30 100');
    expect(decl(first(".pad-loader[data-step='heard'] .pad-ring__arc"), 'stroke-dasharray')).toBe('66 100');
    expect(decl(first('.pad-ring'), 'animation')).toBeUndefined();
    expect(inMotion('.pad-ring').map((r) => decl(r, 'animation'))).toEqual(['pad-turn 1500ms linear infinite']);
    expect(Number.parseFloat(decl(first('.pad-card__step'), 'font-size') ?? '0')).toBeGreaterThanOrEqual(18);
  });

  it('brings each full-screen card in once, in 200 to 400 ms', () => {
    const cards = rules.filter((r) => decl(r, 'animation')?.startsWith('pad-settle'));
    expect(cards.map((r) => r.selector)).toEqual(['.pad-card, .pad-start']);
    const ms = Number(/(\d+)ms/.exec(decl(cards[0] as Rule, 'animation') ?? '')?.[1]);
    expect(ms).toBeGreaterThanOrEqual(200);
    expect(ms).toBeLessThanOrEqual(400);
    expect(cards[0]?.inside[0]).toBe(MOTION);
  });

  it('puts "It moves." on a solid plaque that takes no touches', () => {
    expect(decl(first('.pad-arrive'), 'pointer-events')).toBe('none');
    const plaque = first('.pad-arrive__plaque');
    expect(decl(plaque, 'background')).toBe('var(--ink)');
    expect(decl(plaque, 'color')).toBe('var(--bone)');
    expect(decl(plaque, 'font-family')).toBe('var(--font-display)');
    expect(decl(plaque, 'opacity')).toBeUndefined();
    expect(contrast(tokens.get('--bone') ?? '', tokens.get('--ink') ?? '')).toBeGreaterThanOrEqual(8);
    // Still by default: the swell is only in the motion block.
    expect(decl(plaque, 'animation')).toBeUndefined();
    expect(inMotion('.pad-arrive__plaque').length).toBe(1);
  });

  it('rides a flame on the surface of the fill, and shows none when the vial is empty', () => {
    const lick = first('.pad-meter__lick');
    expect(decl(lick, 'transform')).toBe('translateY(calc((1 - var(--fill, 0)) * 100%))');
    expect(decl(lick, 'opacity')).toBe('calc(var(--fill, 0) * 20)');
    expect(decl(lick, 'pointer-events')).toBe('none');
    expect(decl(first('.pad-meter__tongue .pad-flame__body'), 'fill')).toBe('var(--accent)');
  });

  it('sizes glyphs from the zone, so a small zone keeps its label clear', () => {
    expect(decl(first('.pad-glyph'), 'width')).toContain('var(--zw, 200px)');
    expect(decl(first('.pad-glyph'), 'width')).toContain('var(--zh, 300px)');
    expect(decl(first(".pad-zone[data-shape='seal'] .pad-zone__glyph"), 'width')).toContain('var(--zh, 200px)');
    expect(decl(first('.pad-zone__label'), 'max-width')).toBe('100%');
  });
});

describe('pad.css moves only opacity and transform (kit-pad 11.5)', () => {
  const REDUCED = '@media (prefers-reduced-motion: no-preference)';
  const moving = rules.filter((r) => r.decls.some(([p]) => /^(transition|animation)/.test(p)));
  const frames = rules.filter((r) => r.inside.some((at) => at.startsWith('@keyframes')));

  it('moves nothing unless the person allows motion', () => {
    expect(moving.length).toBeGreaterThan(2);
    for (const rule of [...moving, ...frames]) expect(rule.inside[0], rule.selector).toBe(REDUCED);
  });

  it('transitions only opacity and transform', () => {
    for (const rule of moving) {
      const transition = decl(rule, 'transition');
      if (transition === undefined) continue;
      for (const part of transition.split(/,(?![^(]*\))/)) {
        expect(part.trim().split(' ')[0], `${rule.selector}: ${transition}`).toMatch(/^(opacity|transform)$/);
      }
    }
  });

  it('animates only opacity and transform', () => {
    expect(frames.length).toBeGreaterThan(0);
    for (const rule of frames) {
      for (const [prop] of rule.decls) expect(prop, rule.inside.join(' ')).toMatch(/^(opacity|transform)$/);
    }
    const names = new Set(frames.flatMap((r) => r.inside.filter((at) => at.startsWith('@keyframes')).map((at) => at.split(' ')[1])));
    for (const rule of moving) {
      const animation = decl(rule, 'animation');
      if (animation !== undefined) expect(names.has(animation.split(' ')[0]), animation).toBe(true);
    }
  });
});
