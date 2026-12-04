import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { PRINT } from '../../site/hero/board';
import { SCENE } from '../../site/hero/seance';

// The landing page read as text: no DOM, no browser. These tests hold the
// page to design.md (tokens, contrast, motion, voice) and to the site spec.

const read = (path: string): string => readFileSync(path, 'utf8');

const filesUnder = (dir: string, ext: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name).replaceAll('\\', '/');
    if (entry.isDirectory()) return filesUnder(path, ext);
    return path.endsWith(ext) ? [path] : [];
  });

const stripCssComments = (css: string): string => css.replace(/\/\*[\s\S]*?\*\//g, '');

const tokensCss = read('kit/styles/tokens.css');
const siteCss = stripCssComments(read('site/site.css'));
const html = read('index.html');
const siteTs = filesUnder('site', '.ts');

const MOTION_QUERY = '@media (prefers-reduced-motion: no-preference)';

describe('site: colours come from tokens (6.1)', () => {
  const colourValue = /#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?|oklch|oklab|lab|lch|color)\(/i;
  const namedColour = /:\s*[^;{}]*\b(white|black|red|green|blue|orange|yellow|purple|pink|gr[ae]y|gold|silver|ivory|beige|crimson|teal|cyan|magenta)\b/i;

  const sources: Array<[string, string]> = [
    ['index.html', html],
    ['site/site.css', siteCss],
    ...siteTs.map((path): [string, string] => [path, read(path)]),
  ];

  it.each(sources)('%s writes no colour value', (path, text) => {
    const found = text.split('\n').flatMap((line, i) => (colourValue.test(line) ? [`${path}:${i + 1}: ${line.trim()}`] : []));
    expect(found).toEqual([]);
  });

  it('site.css uses no named colour', () => {
    const found = siteCss.split('\n').filter((line) => namedColour.test(line));
    expect(found).toEqual([]);
  });

  it('every var() names a token, or a variable site.css defines itself', () => {
    const defined = new Set([...`${tokensCss}\n${siteCss}`.matchAll(/(--[\w-]+)\s*:/g)].map((m) => m[1]));
    const used = sources.flatMap(([path, text]) => [...text.matchAll(/var\((--[\w-]+)/g)].map((m) => `${path} ${m[1]}`));
    expect(used.length).toBeGreaterThan(20);
    expect(used.filter((entry) => !defined.has(entry.split(' ')[1]))).toEqual([]);
  });

  it('font families are only the three token stacks', () => {
    const families = [...siteCss.matchAll(/font-family:\s*([^;]+);/g)].map((m) => m[1]?.trim());
    expect(families.length).toBeGreaterThan(5);
    for (const family of families) expect(family).toMatch(/^var\(--font-(display|ui|mono)\)$/);
    expect(siteCss).not.toMatch(/\bfont:\s/);
  });
});

describe('site: contrast, computed from the tokens (6.4)', () => {
  const token = (name: string): string => {
    const value = new RegExp(`${name}:\\s*(#[0-9a-fA-F]{6})\\b`).exec(tokensCss)?.[1];
    if (!value) throw new Error(`token ${name} not found in tokens.css`);
    return value;
  };
  const luminance = (hex: string): number => {
    const channel = (i: number): number => {
      const c = parseInt(hex.slice(i, i + 2), 16) / 255;
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    };
    return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
  };
  const contrast = (a: string, b: string): number => {
    const [hi, lo] = [luminance(token(a)), luminance(token(b))].sort((x, y) => y - x) as [number, number];
    return (hi + 0.05) / (lo + 0.05);
  };

  // text, ground, floor, where it is used
  const pairs: Array<[string, string, number, string]> = [
    ['--bone', '--ink', 7, 'body and headings'],
    ['--bone', '--ink-2', 7, 'card text and code'],
    ['--bone-dim', '--ink', 4.5, 'notes and labels'],
    ['--bone-dim', '--ink-2', 4.5, 'card labels and code comments'],
    ['--ink', '--ember', 4.5, 'the button label'],
    ['--ember', '--ink-2', 4.5, 'Last Ride accents and keywords in code'],
    ['--spectral', '--ink', 4.5, 'focus ring and the lit read-out'],
    ['--spectral', '--ink-2', 4.5, 'Clicker accents and strings in code'],
    ['--ink', '--bone', 7, 'the slide and ghost in the card pictures'],
  ];

  it.each(pairs)('%s on %s is at least %d:1 (%s)', (text, ground, floor) => {
    expect(contrast(text, ground)).toBeGreaterThanOrEqual(floor);
  });

  it('knows black on white is 21:1', () => {
    expect(luminance('#ffffff')).toBeCloseTo(1, 5);
    expect(luminance('#000000')).toBe(0);
  });
});

describe('site: motion (2.9, 2.10)', () => {
  const start = siteCss.indexOf(MOTION_QUERY);
  const before = siteCss.slice(0, start);
  const motion = siteCss.slice(start);

  it('keeps everything that moves in one block, last in the file', () => {
    expect(start).toBeGreaterThan(0);
    expect(siteCss.split(MOTION_QUERY)).toHaveLength(2);
    expect(before).not.toMatch(/animation|transition|@keyframes|scroll-behavior/);
    // Nothing follows the block: braces opened inside it all close at the end of the file.
    const opens = (motion.match(/\{/g) ?? []).length;
    const closes = (motion.match(/\}/g) ?? []).length;
    expect(opens).toBe(closes);
    expect(motion.trimEnd().endsWith('}')).toBe(true);
  });

  it('animates only transform and opacity', () => {
    const transitions = [...motion.matchAll(/transition:\s*([^;]+);/g)].flatMap((m) => (m[1] ?? '').split(/,\s*(?![^(]*\))/));
    expect(transitions.length).toBeGreaterThan(0);
    for (const value of transitions) expect(value).toMatch(/^(transform|opacity)\s/);

    const keyframes = [...motion.matchAll(/@keyframes\s+([\w-]+)\s*\{([\s\S]*?\})\s*\}/g)];
    expect(keyframes.length).toBeGreaterThan(0);
    for (const [, name, body] of keyframes) {
      expect(name).toMatch(/^site-/);
      const props = [...(body ?? '').matchAll(/([\w-]+)\s*:/g)].map((m) => m[1]);
      for (const prop of props) expect(['transform', 'opacity']).toContain(prop);
    }
  });

  // Every transition in the block, one entry per property, with the selector it belongs to.
  const transitionParts = [...motion.matchAll(/([^{}]+)\{([^{}]*)\}/g)].flatMap((rule) => {
    const selector = (rule[1] ?? '').trim();
    const value = /transition:\s*([^;]+);/.exec(rule[2] ?? '')?.[1];
    if (value === undefined) return [];
    return value.split(/,\s*(?![^(]*\))/).map((part) => ({ selector, part: part.trim() }));
  });

  it('uses the curve and the 240 to 400 ms range from design.md for controls, and 80 ms for a press (12.8)', () => {
    expect(transitionParts.length).toBeGreaterThan(4);
    for (const { selector, part } of transitionParts) {
      const read = /^(transform|opacity) (\d+)ms (.+)$/.exec(part);
      expect(read, `${selector}: ${part}`).not.toBeNull();
      const ms = Number(read?.[2]);
      expect(read?.[3]).toBe('var(--ease)');
      if (selector.includes(':active')) {
        expect(ms).toBe(80);
      } else {
        expect(ms).toBeGreaterThanOrEqual(240);
        expect(ms).toBeLessThanOrEqual(400);
      }
    }
  });

  it('answers every press: links and buttons sink to 0.97, the large cards to 0.99 (12.8)', () => {
    const pressed = (css: string, selector: string): string | undefined =>
      [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
        .filter((rule) => (rule[1] ?? '').split(',').some((one) => one.trim() === `${selector}:active`))
        .map((rule) => /transform:\s*([^;]+);/.exec(rule[2] ?? '')?.[1])
        .find((value) => value !== undefined);
    for (const selector of ['.button', '.quiet', '.wordmark', '.top-nav a', '.foot-links a', '.copy', '.motion-button', '.try-go']) {
      // Once with no motion (it answers at once) and once in the motion block (it answers in 80 ms).
      expect(pressed(before, selector), selector).toBe('scale(0.97)');
      expect(pressed(motion, selector), selector).toBe('scale(0.97)');
    }
    for (const selector of ['.card', '.shot']) {
      expect(pressed(before, selector), selector).toBe('scale(0.99)');
      expect(pressed(motion, selector), selector).toBe('scale(0.99)');
    }
  });

  it('hides a section before its reveal only when the script asked for it (12.7)', () => {
    // Outside keyframes, the only rule that makes anything see-through is the reveal, under reveal-on.
    const withoutKeyframes = siteCss.replace(/@keyframes\s+[\w-]+\s*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, '');
    const hidden = [...withoutKeyframes.matchAll(/([^{}]+)\{[^{}]*opacity:\s*0;/g)].map((m) => (m[1] ?? '').trim());
    expect(hidden).toEqual(['.reveal-on .reveal']);
    expect(before).not.toContain('.reveal');
    expect(motion).toMatch(/\.reveal-on \.reveal\.is-seen \{\s*opacity: 1;\s*transform: none;/);
    // main.ts sets the class itself, and takes it off again if the browser never reports what is in view.
    const main = read('site/main.ts');
    expect(html).not.toContain('reveal-on');
    expect(main).toContain("root.classList.add('reveal-on')");
    expect(main).toContain("root.classList.remove('reveal-on')");
    expect((html.match(/class="[^"]*\breveal\b[^"]*"/g) ?? []).length).toBeGreaterThanOrEqual(5);
    // Nothing on the first screen waits for a reveal.
    const hero = html.slice(html.indexOf('<section class="hero'), html.indexOf('<section class="section'));
    expect(hero).not.toMatch(/\breveal\b/);
  });
});

describe('site: text size at 1280 x 720 (7.3)', () => {
  const WIDTH = 1280;
  const ROOT_PX = 16;
  const FLOOR_PX = 18;

  interface Rule {
    media: string | null;
    selector: string;
    body: string;
  }

  // Style rules in file order, each with the media query it sits in. Keyframes are skipped.
  const rulesOf = (css: string, media: string | null = null): Rule[] => {
    const out: Rule[] = [];
    let i = 0;
    while (i < css.length) {
      const open = css.indexOf('{', i);
      if (open === -1) break;
      let depth = 1;
      let close = open + 1;
      while (close < css.length && depth > 0) {
        if (css[close] === '{') depth += 1;
        if (css[close] === '}') depth -= 1;
        close += 1;
      }
      const head = (css.slice(i, open).split(';').pop() ?? '').trim();
      const body = css.slice(open + 1, close - 1);
      if (head.startsWith('@media')) out.push(...rulesOf(body, head));
      else if (!head.startsWith('@')) out.push({ media, selector: head, body });
      i = close;
    }
    return out;
  };

  const applies = (media: string | null): boolean => {
    if (media === null || media === MOTION_QUERY) return true;
    const min = /^@media \(min-width: (\d+)px\)$/.exec(media);
    if (!min) throw new Error(`unknown media query: ${media}`);
    return Number(min[1]) <= WIDTH;
  };

  const toPx = (value: string, parentPx: number): number => {
    const clamp = /^clamp\(([^,]+),([^,]+),([^)]+)\)$/.exec(value);
    if (clamp) {
      const [lo, mid, hi] = [clamp[1], clamp[2], clamp[3]].map((part) => toPx((part ?? '').trim(), parentPx)) as [number, number, number];
      return Math.min(hi, Math.max(lo, mid));
    }
    // max(a, b): never smaller than its largest part that can be read here.
    const max = /^max\((.+)\)$/.exec(value);
    if (max) return Math.max(...(max[1] ?? '').split(',').map((part) => toPx(part.trim(), parentPx)));
    // A share of the table's width (the board's printing, 18): its size depends on the window's
    // height too, so count it as nothing. Only the max() around it can hold the floor.
    if (/^[\d.]+ \/ [\d.]+ \* 100cqw$/.test(value)) return 0;
    const unit = /^([\d.]+)(rem|em|px|vw)$/.exec(value);
    if (!unit) throw new Error(`cannot read font-size: ${value}`);
    const n = Number(unit[1]);
    if (unit[2] === 'rem') return n * ROOT_PX;
    if (unit[2] === 'em') return n * parentPx;
    if (unit[2] === 'vw') return (n * WIDTH) / 100;
    return n;
  };

  // The last font-size that reaches each selector at this width, as written.
  const written = new Map<string, string>();
  for (const rule of rulesOf(siteCss)) {
    if (!applies(rule.media)) continue;
    const value = /(?:^|;)\s*font-size:\s*([^;]+);/.exec(rule.body)?.[1]?.trim();
    if (value === undefined) continue;
    for (const selector of rule.selector.split(',')) written.set(selector.trim(), value);
  }
  const bodyPx = toPx(written.get('body') ?? '', ROOT_PX);
  // Text inside the hero picture is in the picture's own units and scales with it, so it is left out.
  const sizes = [...written]
    .filter(([selector]) => !selector.startsWith('.seance .s-'))
    .map(([selector, value]): [string, number] => [selector, toPx(value, bodyPx)]);

  it('sets body text to 18 px', () => {
    expect(bodyPx).toBe(18);
  });

  it('finds the labels and code it must hold to the floor', () => {
    const selectors = sizes.map(([selector]) => selector);
    for (const selector of ['.meta', '.code-bar', '.code-box', '.section-head code', '.readout', 'h1', 'h2', 'h3']) {
      expect(selectors).toContain(selector);
    }
  });

  it('has no text under 18 px: labels, gesture lists, folder names and inline code included', () => {
    const small = sizes.filter(([, px]) => px < FLOOR_PX).map(([selector, px]) => `${selector}: ${px}px`);
    expect(small).toEqual([]);
  });

  it('reads sizes the way a browser would', () => {
    expect(toPx('1rem', 18)).toBe(16);
    expect(toPx('0.95em', 18)).toBeCloseTo(17.1, 5);
    expect(toPx('clamp(2.5rem, 4.4vw, 4.25rem)', 18)).toBeCloseTo(56.32, 5);
    expect(rulesOf('@media (min-width: 900px) { .a, .b { font-size: 1rem; } } .c { color: inherit; }')).toEqual([
      { media: '@media (min-width: 900px)', selector: '.a, .b', body: ' font-size: 1rem; ' },
      { media: null, selector: '.c', body: ' color: inherit; ' },
    ]);
  });
});

describe('site: the try-it buttons are a row of their own (16.1, 16.2)', () => {
  // Rules in file order with the min-width they need (0 for none). Keyframes and other at-rules are skipped.
  const rules = (css: string, min = 0): Array<{ min: number; selector: string; body: string }> => {
    const out: Array<{ min: number; selector: string; body: string }> = [];
    let i = 0;
    while (i < css.length) {
      const open = css.indexOf('{', i);
      if (open === -1) break;
      let depth = 1;
      let close = open + 1;
      while (close < css.length && depth > 0) {
        if (css[close] === '{') depth += 1;
        if (css[close] === '}') depth -= 1;
        close += 1;
      }
      const head = (css.slice(i, open).split(';').pop() ?? '').trim();
      const body = css.slice(open + 1, close - 1);
      const width = /^@media \(min-width: (\d+)px\)$/.exec(head);
      if (width) out.push(...rules(body, Number(width[1])));
      else if (head === MOTION_QUERY) out.push(...rules(body, min));
      else if (!head.startsWith('@')) out.push({ min, selector: head, body });
      i = close;
    }
    return out;
  };

  /** The last margin-top written for `.try-apps` that applies at this width, in px. */
  const spaceAbove = (width: number): number => {
    let px = Number.NaN;
    for (const rule of rules(siteCss)) {
      if (rule.min > width) continue;
      if (!rule.selector.split(',').some((s) => s.trim() === '.try-apps')) continue;
      const value = /(?:^|;)\s*margin-top:\s*(\d+)px;/.exec(rule.body)?.[1];
      if (value !== undefined) px = Number(value);
    }
    return px;
  };

  it('puts clearly more space above the row than the 44 px it had', () => {
    expect(spaceAbove(390)).toBeGreaterThanOrEqual(56);
    expect(spaceAbove(1280)).toBeGreaterThanOrEqual(72);
    // From 900 px up the row shares the steps' three columns: the space above beats the 40 px between columns.
    expect(spaceAbove(1280)).toBeGreaterThan(40 * 1.5);
  });

  it('keeps the row right after the steps in the markup, with the same three links', () => {
    const section = html.slice(html.indexOf('<section class="section wrap" id="try"'), html.indexOf('</section>', html.indexOf('id="try"')));
    expect(section.indexOf('<ol class="steps')).toBeLessThan(section.indexOf('<div class="try-apps'));
    expect([...section.matchAll(/class="try-go" href="([^"]+)"/g)].map((m) => m[1])).toEqual(['/apps/last-ride/', '/apps/clicker/']);
  });
});

describe('site: the page itself', () => {
  const body = html.slice(html.indexOf('<body'));
  const hrefs = [...body.matchAll(/<a\b[^>]*\bhref="([^"]+)"/g)].map((m) => m[1]);
  // What a visitor or a screen reader is given: text between tags, plus labels and the description.
  const labels = [...html.matchAll(/\b(?:aria-label|content)="([^"]*)"/g)].map((m) => m[1]).join('\n');
  const visible = `${body
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<script[\s\S]*?<\/script>/g, ' ')
    .replace(/<[^>]+>/g, ' ')}\n${labels}`;

  it('links to both apps, the repository, the licence and the phone page (1.4, 1.5, 3.2, 5.1 to 5.3)', () => {
    // Each app three times: the hero, the first-minute steps and its card.
    expect(hrefs.filter((h) => h === '/apps/last-ride/')).toHaveLength(3);
    expect(hrefs.filter((h) => h === '/apps/clicker/')).toHaveLength(3);
    expect(hrefs).toContain('https://github.com/luvudeshi/hallowand');
    expect(hrefs).toContain('https://github.com/luvudeshi/hallowand/blob/main/LICENSE');
    expect(hrefs).toContain('/kit/pad/');
    expect(visible).toMatch(/MIT licence/);
    // The Workshop six times: the top bar, the hero button, its picture, its own link, the code section
    // (14.1 to 14.6) and the ghost phone line in the hero (15.1).
    expect(hrefs.filter((h) => h === '/kit/workshop/')).toHaveLength(6);
  });

  it('has exactly one ember call to action, and it opens the Workshop (14.1, replaces 1.4)', () => {
    const buttons = [...body.matchAll(/<a\b[^>]*class="button"[^>]*>([\s\S]*?)<\/a>/g)].map((m) => m[0]);
    expect(buttons).toHaveLength(1);
    expect(buttons[0]).toContain('href="/kit/workshop/"');
    expect(buttons[0]).toContain('>Build a controller</a>');
    const emberBackgrounds = [...siteCss.matchAll(/([^{}]+)\{[^{}]*background-color:\s*var\(--ember\)/g)].map((m) => m[1]?.trim());
    expect(emberBackgrounds).toEqual(['.button']);
  });

  it('says what Hallowand is in one h1 (1.1) and keeps the landmarks (8.4)', () => {
    const h1 = [...body.matchAll(/<h1\b[^>]*>([\s\S]*?)<\/h1>/g)].map((m) =>
      m[1]?.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim(),
    );
    expect(h1).toEqual(['Hallowand Turn any phone into a motion controller for any web page, game, or app.']);
    for (const tag of ['<header', '<main', '<footer', '<nav']) expect(body).toContain(tag);
    expect((body.match(/<h2\b/g) ?? []).length).toBe(5);
    expect(html).toMatch(/<html lang="en">/);
  });

  it('sets the hero as one table: the name and the claim, the board, then the actions, with no lede or facts (19.1, 17.2)', () => {
    const hero = body.slice(body.indexOf('<section class="hero'), body.indexOf('<section class="section'));
    const at = (needle: string) => hero.indexOf(needle);
    expect(at('<div class="table">')).toBeGreaterThan(-1);
    expect(at('<div class="table">')).toBeLessThan(at('<h1'));
    expect(at('<h1')).toBeLessThan(at('<figure class="seance"'));
    expect(at('<figure class="seance"')).toBeLessThan(at('class="hero-text"'));
    expect(hero).toMatch(/<h1[^>]*>\s*<span class="maker">Hallowand<\/span>\s*<span class="claim">/);
    expect(hero).not.toContain('class="lede"');
    expect(hero).not.toContain('class="facts"');
    expect(siteCss).not.toMatch(/\.(lockup|facts)/);
  });

  it('prints the name and the claim on the board on a wide screen, and sizes them with the table (19.2, 19.3)', () => {
    const wide = siteCss.slice(siteCss.indexOf('@media (min-width: 900px)'));
    expect(siteCss).toMatch(/\.table \{[^}]*container-type: inline-size;/);
    expect(siteCss).toMatch(/\.seance-stage \{[^}]*aspect-ratio: 920 \/ 470;/);
    const title = /\.hero-title \{([^}]*)\}/.exec(wide)?.[1] ?? '';
    expect(title).toContain('position: absolute;');
    expect(title).toContain('color: var(--umber);');
    // It leans with the board: seance.ts tilts the board by SCENE.board.tiltDeg.
    expect(title).toContain(`rotate(${SCENE.board.tiltDeg}deg)`);
    expect(wide).toMatch(new RegExp(`\\.maker \\{[^}]*font-size: max\\([^,]+, ${PRINT.nameSize} / ${SCENE.width} \\* 100cqw\\);`));
    expect(wide).toMatch(new RegExp(`\\.claim \\{[^}]*font-size: max\\(18px, ${PRINT.claimSize} / ${SCENE.width} \\* 100cqw\\);`));
  });

  it('offers the skip link first, to the Workshop (8.3, 14.8)', () => {
    const firstLink = /<a\b[^>]*>[\s\S]*?<\/a>/.exec(body)?.[0] ?? '';
    expect(firstLink).toContain('class="skip"');
    expect(firstLink).toContain('href="#workshop"');
    expect(firstLink).toContain('>Skip to the Workshop</a>');
    expect(body).toContain('id="workshop"');
  });

  it('explains the Skeleton Crew idea and the ghost phone (3.1, 3.7)', () => {
    expect(visible).toMatch(/One skeleton, two apps\./);
    expect(visible).toMatch(/each in its own folder/);
    expect(visible).toMatch(/No phone\?\s+Borrow a ghost one\s*\./);
    expect(visible).toMatch(/apps\/last-ride/);
    expect(visible).toMatch(/apps\/clicker/);
  });

  it('follows the voice rules: no exclamation mark, dash, emoji or placeholder (6.6)', () => {
    expect(visible).not.toMatch(/!/);
    expect(visible).not.toMatch(/[–—]/);
    expect(visible).not.toMatch(/\p{Extended_Pictographic}/u);
    expect(visible).not.toMatch(/lorem ipsum|\bTODO\b|\bTBD\b|\[[A-Z ]+\]/i);
  });

  it('labels the picture for screen readers and hides its parts (2.12)', () => {
    expect(body).toMatch(/id="seance-stage"[\s\S]{0,40}role="img"[\s\S]{0,40}aria-label="[^"]{40,}"/);
    expect(body).toMatch(/id="seance-readout" aria-hidden="true"/);
  });

  it('has every mount point main.ts looks for', () => {
    const main = read('site/main.ts');
    const ids = [...main.matchAll(/byId\('([\w-]+)'\)/g)].map((m) => m[1]);
    expect(ids).toEqual(['seance', 'seance-stage', 'seance-readout', 'sample', 'sample-copy', 'last-ride-shot']);
    for (const id of ids) expect(body).toContain(`id="${id}"`);
  });

  it('dresses the page for Halloween in code (10.6 to 10.9)', () => {
    const [lastRide = ''] = [...body.matchAll(/<svg class="card-art"[\s\S]*?<\/svg>/g)].map((m) => m[0]);
    // Last Ride: three rivals ahead, lanterns down both kerbs, a mansion with lit windows, bats on the moon.
    expect((lastRide.match(/class="v-rival"/g) ?? []).length).toBe(3);
    const lanterns = lastRide.match(/<use href="#card-lantern"/g) ?? [];
    expect(lanterns.length).toBeGreaterThanOrEqual(10);
    expect(lanterns.length % 2).toBe(0);
    expect(lastRide).toContain('class="v-window"');
    expect((lastRide.match(/href="#card-bat"/g) ?? []).length).toBeGreaterThanOrEqual(2);
    // Clicker stays calm: its card is a picture of the running app (12.2), with no lantern or bat near it.
    const clickerCard = body.slice(body.indexOf('<article class="card card-spectral">'), body.indexOf('</article>', body.indexOf('card-spectral')));
    expect(clickerCard).toContain('<img');
    expect(clickerCard).not.toMatch(/card-lantern|card-bat/);
    // The footer: three candles, hidden from screen readers.
    const candles = /<svg class="candles"[^>]*>[\s\S]*?<\/svg>/.exec(body)?.[0] ?? '';
    expect(candles).toContain('aria-hidden="true"');
    expect((candles.match(/class="c-wax"/g) ?? []).length).toBe(3);
    expect(body.indexOf('<svg class="candles"')).toBeGreaterThan(body.indexOf('<footer'));
    // One more dry line by the cards.
    expect(visible).toMatch(/One is for the graveyard shift\. The other is for the Monday meeting\./);
    // Every piece of card and footer art carries a class that site.css styles.
    const styled = new Set([...siteCss.matchAll(/\.((?:v|c|g)-[\w-]+)/g)].map((m) => m[1]));
    const used = [...body.matchAll(/class="((?:v|c|g)-[\w-]+)"/g)].map((m) => m[1] ?? '');
    expect(used.length).toBeGreaterThan(40);
    expect(used.filter((name) => !styled.has(name))).toEqual([]);
  });

  it('draws the hero in code; the only image files are pictures of the running Workshop and Clicker (2.2, 12.2, 14.4)', () => {
    const images = [...body.matchAll(/<img\b[^>]*>/g)].map((m) => m[0]);
    expect(images).toHaveLength(2);
    const [workshop = '', clicker = ''] = images;
    expect(workshop).toContain('src="/site/shots/workshop.png"');
    expect(clicker).toContain('src="/site/shots/clicker.png"');
    expect(clicker).toContain('width="1280"');
    expect(clicker).toContain('height="720"');
    expect(clicker).toMatch(/alt="[^"]{20,}"/);
    expect(siteCss).not.toMatch(/\.(png|jpe?g|gif|webp|avif)\b/i);
    // The file is there, it is a PNG, and it is 1280 x 720: its header says so.
    const png = readFileSync('site/shots/clicker.png');
    expect(png.subarray(1, 4).toString('latin1')).toBe('PNG');
    expect(png.readUInt32BE(16)).toBe(1280);
    expect(png.readUInt32BE(20)).toBe(720);
  });

  it('keeps a slot for the Last Ride picture and shows the drawing until the file is there (12.3)', () => {
    const main = read('site/main.ts');
    expect(main).toContain("import.meta.glob<string>('./shots/last-ride.{png,webp,jpg}'");
    const slot = /<div class="card-pic" id="last-ride-shot">([\s\S]*?)<\/div>\s*<div class="card-body">/.exec(body)?.[1] ?? '';
    expect((slot.match(/<svg class="card-art"/g) ?? []).length).toBe(1);
    expect((body.match(/<svg class="card-art"/g) ?? []).length).toBe(1);
    // No markup pretends to be the running game: until a file is given, the slot holds the drawing and nothing else.
    expect(slot).not.toContain('<img');
    const given = ['png', 'webp', 'jpg'].filter((ext) => existsSync(`site/shots/last-ride.${ext}`));
    expect(given.length).toBeLessThanOrEqual(1);
    // Both pictures are 16 to 9.
    expect(siteCss).toMatch(/\.card-pic \{[^}]*aspect-ratio: 16 \/ 9;/);
    expect(slot).toContain('viewBox="0 -50 480 270"');
  });

  it('shows a loader in the stage until the picture is drawn (11.10)', () => {
    const stage = /id="seance-stage"[\s\S]*?<\/figure>/.exec(body)?.[0] ?? '';
    expect(stage).toContain('class="stage-wait"');
    expect(stage).toContain('class="wait-ring"');
    expect(stage).toContain('class="mark-body"');
    expect(stage).toMatch(/<p>Setting the table\.<\/p>/);
    // render.ts replaces everything in the stage, the loader included.
    expect(read('site/hero/render.ts')).toContain('stage.replaceChildren(style, picture)');
  });

  it('asks for motion only with the hidden button, in the words of design.md (11.3)', () => {
    const ask = /<span class="motion-ask" hidden>[\s\S]*?<\/span>\s*<\/figcaption>/.exec(body)?.[0] ?? '';
    expect(ask).toMatch(/<button class="motion-button" type="button">Tap to let the spirits feel your hand\.<\/button>/);
    expect(ask).toContain('<span class="motion-note">(this lets the page read motion)</span>');
    expect(siteCss).toMatch(/\[hidden\] \{\s*display: none !important;/);
    const render = read('site/hero/render.ts');
    // Motion is listened for at once. The button is offered only where the browser has the function that
    // asks, on a touch screen, and only if no motion came by itself. A refusal is answered.
    expect(render).toContain("window.addEventListener('deviceorientation', onDevice, { passive: true });");
    expect(render).toMatch(/typeof gate\.requestPermission !== 'function' \|\| !ask \|\| !button\) return;/);
    expect(render).toMatch(/if \(!window\.matchMedia\('\(pointer: coarse\)'\)\.matches\) return;/);
    expect(render.match(/ask\.hidden = false/g)).toHaveLength(1);
    expect(render).toMatch(/if \(!heard\) ask\.hidden = false;/);
    expect(render).toContain("'The page cannot read motion here. Drag across the picture instead.'");
    expect(render).toContain("'It moves. Rest on a letter to write it down.'");
  });

  it('has a copy button on the code box, hidden until the script wires it (12.5)', () => {
    expect(body).toMatch(/<button class="copy" id="sample-copy" type="button" aria-live="polite" hidden>Copy<\/button>/);
    expect(read('site/sample/copy.ts')).toContain('button.hidden = false');
  });

  it('colours the sample gently: token colours mixed towards bone, with the plain token first (12.6)', () => {
    expect(siteCss).toMatch(/\.t-keyword \{\s*color: var\(--ember\);\s*color: color-mix\(in srgb, var\(--ember\) \d+%, var\(--bone\)\);/);
    expect(siteCss).toMatch(/\.t-number \{\s*color: var\(--spectral\);\s*color: color-mix\(in srgb, var\(--spectral\) \d+%, var\(--bone\)\);/);
  });

  it('gives the page depth without widening it (12.1, 12.9)', () => {
    expect(body).toContain('<div class="haze" aria-hidden="true">');
    const haze = /\.haze \{([^}]*)\}/.exec(siteCss)?.[1] ?? '';
    expect(haze).toContain('position: fixed;');
    expect(haze).toContain('overflow: hidden;');
    expect(haze).toContain('pointer-events: none;');
    // No rule between sections, hard or faded: the space between them is the divider (19.5).
    expect(siteCss).not.toMatch(/border-top:/);
    expect(siteCss).not.toMatch(/\.section::before/);
  });
});

describe('site: the first minute (requirement 13)', () => {
  const body = html.slice(html.indexOf('<body'));
  const text = (markup: string): string =>
    markup
      .replace(/<!--[\s\S]*?-->/g, ' ')
      .replace(/<svg[\s\S]*?<\/svg>/g, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  const section = /<section class="section wrap" id="try"[\s\S]*?<\/section>/.exec(body)?.[0] ?? '';

  it('comes after the kit and the apps it tells you to try, before the Kiro files (13.1, 14.7, 14.13)', () => {
    const sections = [...body.matchAll(/<section class="([^"]+)"(?: id="([^"]+)")?/g)].map((m) => m[2] ?? m[1]);
    expect(sections.slice(-2)).toEqual(['try', 'kiro']);
    expect(sections.indexOf('try')).toBeGreaterThan(sections.indexOf('apps'));
    expect(section).toContain('<h2 id="try-title">Try it in one minute.</h2>');
    expect(section).toContain('aria-labelledby="try-title"');
  });

  it('gives three numbered steps in order: open, scan, tilt (13.1)', () => {
    const list = /<ol class="steps reveal" role="list">([\s\S]*?)<\/ol>/.exec(section)?.[1] ?? '';
    const items = [...list.matchAll(/<li>([\s\S]*?)<\/li>/g)].map((m) => m[1] ?? '');
    expect(items).toHaveLength(3);
    const numbers = items.map((item) => /<span class="step-n" aria-hidden="true">(\d)<\/span>/.exec(item)?.[1]);
    expect(numbers).toEqual(['1', '2', '3']);
    const steps = items.map((item) => text(/<p class="step-do">([\s\S]*?)<\/p>/.exec(item)?.[1] ?? ''));
    expect(steps).toEqual(['Open Last Ride on a laptop.', 'Scan the code with your phone camera.', 'Tilt the phone to steer.']);
    // Each step has one more line, and it is a sentence.
    for (const item of items) expect(text(/<p class="step-more">([\s\S]*?)<\/p>/.exec(item)?.[1] ?? '')).toMatch(/^[A-Z].{12,}\.$/);
  });

  it('offers both apps again in the words of the hero, outlined, each with what to expect (13.2, 13.3)', () => {
    const ways = [...section.matchAll(/<a class="try-go" href="([^"]+)">([\s\S]*?)<\/a>\s*<p>([\s\S]*?)<\/p>/g)].map((m) => [m[1], text(m[2] ?? ''), text(m[3] ?? '')]);
    expect(ways).toEqual([
      ['/apps/last-ride/', 'Play Last Ride', 'A three-lap kart race in 3D, against seven rivals.'],
      ['/apps/clicker/', 'Present with Clicker', 'A slide remote with a laser pointer. A sample deck is ready to try.'],
    ]);
    // The same words as the hero's two ways in.
    const hero = /<div class="actions">([\s\S]*?)<\/div>/.exec(body)?.[1] ?? '';
    expect(text(hero)).toContain('Play Last Ride');
    expect(text(hero)).toContain('Present with Clicker');
    // Not a second filled button: the outline takes its colour from the app's accent.
    expect(section).not.toContain('class="button"');
    const go = /\.try-go \{([^}]*)\}/.exec(siteCss)?.[1] ?? '';
    expect(go).toContain('min-height: 48px;');
    expect(go).toMatch(/border: 1px solid color-mix\(in srgb, var\(--accent\) \d+%, transparent\);/);
    expect(go).not.toContain('background-color');
  });

  it('tells people with no phone what to do, in one line (13.4)', () => {
    expect(text(section)).toContain('No phone to hand? Each app lends you a ghost phone on the screen, and both also run from the keyboard.');
  });

  it('sets each step number like the words beside it, in the quieter colour (13.6, 19.5)', () => {
    const n = /\.step-n \{([^}]*)\}/.exec(siteCss)?.[1] ?? '';
    const words = /\.step-do \{([^}]*)\}/.exec(siteCss)?.[1] ?? '';
    const size = (rule: string) => /font-size: ([^;]+);/.exec(rule)?.[1];
    expect(size(n)).toBeDefined();
    expect(size(n)).toBe(size(words));
    expect(n).toContain('color: var(--bone-dim);');
  });

  it('reveals with the rest of the page: every block of the section is marked (13.9)', () => {
    expect((section.match(/class="[^"]*\breveal\b[^"]*"/g) ?? []).length).toBe(3);
  });

  it('calls the phone on loan a ghost phone everywhere, and Last Ride a 3D race (13.8)', () => {
    const visible = text(body);
    expect(visible).not.toMatch(/virtual/i);
    expect(visible).toMatch(/A Halloween kart race in 3D\./);
    expect(visible).toMatch(/The pairing screen lends you a ghost phone/);
    expect(visible).toMatch(/a ghost phone for desks with no phone/);
  });
});

describe('site: kit first (requirement 14)', () => {
  const body = html.slice(html.indexOf('<body'));
  const text = (markup: string): string =>
    markup
      .replace(/<!--[\s\S]*?-->/g, ' ')
      .replace(/<svg[\s\S]*?<\/svg>/g, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  const sectionOf = (id: string): string =>
    new RegExp(`<section class="section wrap" id="${id}"[\\s\\S]*?<\\/section>`).exec(body)?.[0] ?? '';
  const links = (markup: string): Array<[string, string, string]> =>
    [...markup.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/g)].map((m) => {
      const attrs = m[1] ?? '';
      return [/\bhref="([^"]+)"/.exec(attrs)?.[1] ?? '', /\bclass="([^"]*)"/.exec(attrs)?.[1] ?? '', text(m[2] ?? '')];
    });
  const workshop = sectionOf('workshop');

  it('puts the kit first: hero, Workshop, code, then the two apps and how to try them (14.4, 14.6, 14.7)', () => {
    const sections = [...body.matchAll(/<section class="([^"]+)"(?: id="([^"]+)")?/g)].map((m) => m[2] ?? m[1]);
    expect(sections).toEqual(['hero wrap', 'workshop', 'build', 'apps', 'try', 'kiro']);
  });

  it('leads the hero with "Build a controller", then the two apps as quiet links (14.1, 14.2)', () => {
    const row = /<div class="actions">([\s\S]*?)<\/div>/.exec(body)?.[1] ?? '';
    expect(links(row)).toEqual([
      ['/kit/workshop/', 'button', 'Build a controller'],
      ['/apps/last-ride/', 'quiet', 'Play Last Ride'],
      ['/apps/clicker/', 'quiet', 'Present with Clicker'],
    ]);
    const hero = body.slice(body.indexOf('<section class="hero'), body.indexOf('<section class="section'));
    expect(hero).not.toContain('href="#try"');
    expect(text(hero)).not.toContain('How to try it');
    expect(text(hero)).toContain('No phone? Borrow a ghost one .');
    // The ghost phone is one click away (15.1).
    expect(hero).toContain('<p class="note">No phone? <a href="/kit/workshop/">Borrow a ghost one</a>.');
    expect(hero).toContain('id="seance-stage"');
  });

  it('names the Workshop first in the top bar, at every width (14.3)', () => {
    const nav = /<nav class="top-nav"[^>]*>([\s\S]*?)<\/nav>/.exec(body)?.[1] ?? '';
    expect(links(nav)).toEqual([
      ['/kit/workshop/', '', 'Workshop'],
      ['#apps', 'wide-only', 'The apps'],
      ['#build', 'wide-only', 'Code'],
      ['https://github.com/luvudeshi/hallowand', '', 'GitHub'],
    ]);
  });

  it('shows the Workshop second: heading, picture, three steps and one outlined link (14.4, 14.9)', () => {
    expect(workshop).toContain('aria-labelledby="workshop-title"');
    expect(workshop).toContain('<h2 id="workshop-title">Design it. Try it. Copy it.</h2>');
    const list = /<ol class="steps steps-stack" role="list">([\s\S]*?)<\/ol>/.exec(workshop)?.[1] ?? '';
    const items = [...list.matchAll(/<li>([\s\S]*?)<\/li>/g)].map((m) => m[1] ?? '');
    expect(items.map((item) => /<span class="step-n" aria-hidden="true">(\d)<\/span>/.exec(item)?.[1])).toEqual(['1', '2', '3']);
    expect(items.map((item) => text(/<p class="step-do">([\s\S]*?)<\/p>/.exec(item)?.[1] ?? ''))).toEqual([
      'Pick the motions and buttons.',
      'Try it with your phone, or a ghost one.',
      'Copy the code into your page.',
    ]);
    // At most one short line under each step.
    for (const item of items) {
      const more = [...item.matchAll(/<p class="step-more">([\s\S]*?)<\/p>/g)].map((m) => text(m[1] ?? ''));
      expect(more.length).toBeLessThanOrEqual(1);
      for (const line of more) expect(line.length).toBeLessThanOrEqual(64);
    }
    expect(links(workshop).filter(([, cls]) => cls === 'try-go')).toEqual([['/kit/workshop/', 'try-go', 'Open the Workshop']]);
    // Ember stays on one filled button: this link is outlined in ember.
    expect(workshop).not.toContain('class="button"');
    expect(siteCss).toMatch(/\.kit-flow \{[^}]*--accent: var\(--ember\);/);
    expect((workshop.match(/class="[^"]*\breveal\b[^"]*"/g) ?? []).length).toBe(2);
  });

  it('makes the whole picture one link to the Workshop, framed like the code box (14.5)', () => {
    const shot = /<a class="shot" href="\/kit\/workshop\/"[^>]*>([\s\S]*?)<\/a>/.exec(workshop);
    expect(shot).not.toBeNull();
    expect(shot?.[0]).toMatch(/aria-label="Open the Workshop[^"]*"/);
    expect(shot?.[1]).toMatch(/<img\s+class="shot-pic"\s+src="\/site\/shots\/workshop\.png"\s+width="1280"\s+height="720"[^>]*alt="[^"]{20,}"/);
    // No file-name bar over the picture: it is a picture, not a window (19.5).
    expect(shot?.[1]).not.toContain('class="shot-bar"');
    expect(siteCss).toMatch(/\.shot \{[^}]*border: 1px solid var\(--ink-3\);[^}]*background-color: var\(--ink-2\);/);
    expect(siteCss).toMatch(/\.shot:hover \{[^}]*border-color: var\(--ember\);/);
    // The file is there and is a 1280 x 720 PNG, 16 to 9.
    const png = readFileSync('site/shots/workshop.png');
    expect(png.subarray(1, 4).toString('latin1')).toBe('PNG');
    expect(png.readUInt32BE(16)).toBe(1280);
    expect(png.readUInt32BE(20)).toBe(720);
  });

  it('moves the ten lines up to third, with a link to the Workshop beside the one to GitHub (14.6)', () => {
    const build = sectionOf('build');
    expect(build).toContain('<h2 id="build-title">Or start from ten lines.</h2>');
    const notes = /<p class="build-links">([\s\S]*?)<\/p>/.exec(build)?.[1] ?? '';
    expect(links(notes)).toEqual([
      ['/kit/workshop/', 'quiet', 'Open the Workshop'],
      ['https://github.com/luvudeshi/hallowand/tree/main/kit', 'quiet', 'Read the kit on GitHub'],
    ]);
  });

  it('shows the two apps as examples built with the kit (14.7)', () => {
    expect(text(sectionOf('apps'))).toContain('These two examples are built on it, each in its own folder');
    expect(text(sectionOf('try'))).toContain('Start with Last Ride.');
  });

  it('hides no section without the reveal script (14.10)', () => {
    expect(body).not.toMatch(/<section\b[^>]*\bhidden\b/);
    for (const id of ['workshop', 'build', 'apps', 'try', 'kiro']) expect(sectionOf(id)).not.toMatch(/style="[^"]*(opacity|display|visibility)/);
  });

  it('ends with the Kiro files, as one sentence with three links into the repo (14.13, 18.4)', () => {
    const kiro = sectionOf('kiro');
    expect(kiro).toContain('aria-labelledby="kiro-title"');
    expect(kiro).toContain('<h2 id="kiro-title">Spec first. The Kiro files are in the repo.</h2>');
    expect(text(/<div class="section-head reveal">([\s\S]*?)<\/div>/.exec(kiro)?.[1] ?? '')).toBe(
      "Spec first. The Kiro files are in the repo. Every feature starts as a spec in the repo's .kiro folder. The steering docs pin the kit's API and the sensor maths. Hooks guard the contract and keep secrets out.",
    );
    const line = /<p class="kiro-line reveal">([\s\S]*?)<\/p>/.exec(kiro)?.[1] ?? '';
    const repo = 'https://github.com/luvudeshi/hallowand';
    expect(links(line).map(([href]) => href)).toEqual([`${repo}/tree/main/.kiro/specs`, `${repo}/tree/main/.kiro/steering`, `${repo}/tree/main/.kiro/hooks`]);
    expect(links(line).map(([, , words]) => (words ?? '').replace(/^\d+ /, ''))).toEqual(['specs', 'steering docs', 'hooks']);
    expect(links(kiro).filter(([, cls]) => cls === 'quiet')).toEqual([[`${repo}/blob/main/docs/kiro.md`, 'quiet', 'How Kiro was used']]);
    expect(kiro).not.toContain('kiro-tile');
    expect(siteCss).not.toMatch(/\.kiro-tile/);
  });

  it('links each count into the repo and shows the real number (14.14, 18.4)', () => {
    // Counted from the files, so the page goes stale only with a failing test.
    const specs = readdirSync('.kiro/specs', { withFileTypes: true }).filter((entry) => entry.isDirectory()).length;
    const steering = readdirSync('.kiro/steering').filter((name) => name.endsWith('.md')).length;
    const hooks = readdirSync('.kiro/hooks').filter((name) => name.endsWith('.json')).length;
    const shown = Object.fromEntries(
      [...sectionOf('kiro').matchAll(/<a href="[^"]+" data-count="(\w+)">(\d+) [^<]+<\/a>/g)].map((m) => [m[1], Number(m[2])]),
    );
    expect(shown).toEqual({ specs, steering, hooks });
    expect(specs).toBeGreaterThan(0);
  });

  it('has no arrows, eyebrow labels or stat tiles (18.1, 18.2)', () => {
    expect(body).not.toMatch(/class="arrow"|card-kind|kiro-tiles/);
    expect(body).not.toMatch(/[→←↗➜]|&rarr;|&larr;/);
    expect(siteCss).not.toMatch(/\.arrow|\.card-kind|\.kiro-n\b/);
  });

  it('sets the card terms in the UI face, in sentence case (18.3)', () => {
    expect(siteCss).toMatch(/\.meta dt \{[^}]*font-family: var\(--font-ui\);[^}]*text-transform: none;[^}]*color: var\(--bone-dim\);/);
    expect(siteCss).toMatch(/\.meta \{[^}]*font-family: var\(--font-ui\);/);
    expect([...body.matchAll(/<dd><code>(apps\/[\w-]+)<\/code><\/dd>/g)].map((m) => m[1])).toEqual(['apps/last-ride', 'apps/clicker']);
  });

  it('keeps every section head in one column (18.5)', () => {
    const rule = /\n\.section-head \{([^}]*)\}/.exec(siteCss)?.[1] ?? '';
    expect(rule).toContain('justify-items: start;');
    expect(rule).toContain('gap: 14px;');
    // Only the base rule styles .section-head, so no media block can bring the two columns back.
    expect(siteCss.match(/(^|\n)\s*\.section-head \{/g)).toHaveLength(2);
    expect(siteCss).not.toMatch(/\.section-head \{[^}]*grid-template-columns/);
    expect(siteCss).toMatch(/\.section-head p \{\s*max-width: 38rem;/);
  });
});

describe('site: boundaries (9.2, 9.3)', () => {
  const allowed = /^(\.\.?\/|@fontsource(-variable)?\/|(planchette|hallowand)$)/;

  it.each(siteTs)('%s imports only its own files, the fonts and the kit entry', (path) => {
    const text = read(path);
    const specs = [...text.matchAll(/(?:from|import)\s+['"]([^'"]+)['"]/g)].map((m) => m[1] ?? '');
    for (const spec of specs) {
      expect(spec).toMatch(allowed);
      expect(spec).not.toMatch(/kit\/src|apps\//);
    }
    if (!path.endsWith('sample/build-your-own.ts')) {
      expect(specs).not.toContain('planchette');
      expect(specs).not.toContain('hallowand');
    }
  });

  it.each(siteTs)('%s has no console output, any, ts-ignore or innerHTML', (path) => {
    expect(read(path)).not.toMatch(/console\.|:\s*any\b|<any>|@ts-ignore|@ts-expect-error|innerHTML/);
  });

  it('only the sample calls connect()', () => {
    const callers = siteTs.filter((path) => /\bconnect\(/.test(read(path)));
    expect(callers).toEqual(['site/sample/build-your-own.ts']);
  });

  it('site.css reaches into the kit only for tokens.css', () => {
    const imports = [...siteCss.matchAll(/@import\s+['"]([^'"]+)['"]/g)].map((m) => m[1]);
    expect(imports).toEqual(['../kit/styles/tokens.css']);
  });
});
