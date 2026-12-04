import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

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
    const transitions = [...motion.matchAll(/transition:\s*([^;]+);/g)].map((m) => m[1] ?? '');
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

  it('uses the curve and the 240 to 400 ms range from design.md for controls', () => {
    const transitions = [...motion.matchAll(/transition:\s*[\w-]+\s+(\d+)ms\s+([^;]+);/g)];
    expect(transitions.length).toBeGreaterThan(0);
    for (const [, ms, curve] of transitions) {
      expect(Number(ms)).toBeGreaterThanOrEqual(240);
      expect(Number(ms)).toBeLessThanOrEqual(400);
      expect(curve).toBe('var(--ease)');
    }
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
    for (const selector of ['.card-kind', '.meta', '.code-bar', '.code-box', '.section-head code', '.readout', 'h1', 'h2', 'h3']) {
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
    expect(hrefs.filter((h) => h === '/apps/last-ride/')).toHaveLength(2);
    expect(hrefs.filter((h) => h === '/apps/clicker/')).toHaveLength(2);
    expect(hrefs).toContain('https://github.com/luvudeshi/planchette');
    expect(hrefs).toContain('https://github.com/luvudeshi/planchette/blob/main/LICENSE');
    expect(hrefs).toContain('/kit/pad/');
    expect(visible).toMatch(/MIT licence/);
  });

  it('has exactly one ember call to action, and it opens Last Ride (1.4)', () => {
    const buttons = [...body.matchAll(/<a\b[^>]*class="button"[^>]*>/g)].map((m) => m[0]);
    expect(buttons).toHaveLength(1);
    expect(buttons[0]).toContain('href="/apps/last-ride/"');
    const emberBackgrounds = [...siteCss.matchAll(/([^{}]+)\{[^{}]*background-color:\s*var\(--ember\)/g)].map((m) => m[1]?.trim());
    expect(emberBackgrounds).toEqual(['.button']);
  });

  it('says what Planchette is in one h1 (1.1) and keeps the landmarks (8.4)', () => {
    const h1 = [...body.matchAll(/<h1\b[^>]*>([\s\S]*?)<\/h1>/g)].map((m) => m[1]?.trim());
    expect(h1).toEqual(['Turn any phone into a motion controller for any web page.']);
    for (const tag of ['<header', '<main', '<footer', '<nav']) expect(body).toContain(tag);
    expect((body.match(/<h2\b/g) ?? []).length).toBe(2);
    expect(html).toMatch(/<html lang="en">/);
  });

  it('offers the skip link first (8.3)', () => {
    const firstLink = /<a\b[^>]*>[\s\S]*?<\/a>/.exec(body)?.[0] ?? '';
    expect(firstLink).toContain('class="skip"');
    expect(firstLink).toContain('href="#apps"');
    expect(body).toContain('id="apps"');
  });

  it('explains the Skeleton Crew idea and the ghost phone (3.1, 3.7)', () => {
    expect(visible).toMatch(/One skeleton, two apps\./);
    expect(visible).toMatch(/each in its own folder/);
    expect(visible).toMatch(/No phone\? Borrow a ghost one\./);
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
    expect(ids).toEqual(['seance', 'seance-stage', 'seance-readout', 'sample']);
    for (const id of ids) expect(body).toContain(`id="${id}"`);
  });

  it('dresses the page for Halloween in code (10.6 to 10.9)', () => {
    const [lastRide = '', clicker = ''] = [...body.matchAll(/<svg class="card-art"[\s\S]*?<\/svg>/g)].map((m) => m[0]);
    // Last Ride: three rivals ahead, lanterns down both kerbs, a mansion with lit windows, bats on the moon.
    expect((lastRide.match(/class="v-rival"/g) ?? []).length).toBe(3);
    const lanterns = lastRide.match(/<use href="#card-lantern"/g) ?? [];
    expect(lanterns.length).toBeGreaterThanOrEqual(10);
    expect(lanterns.length % 2).toBe(0);
    expect(lastRide).toContain('class="v-window"');
    expect((lastRide.match(/href="#card-bat"/g) ?? []).length).toBeGreaterThanOrEqual(2);
    // Clicker stays calm: one doodle.
    expect((clicker.match(/class="v-doodle"/g) ?? []).length).toBe(1);
    expect(clicker).not.toMatch(/card-lantern|card-bat/);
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

  it('draws its pictures in code and loads no image file (2.2, 3.4)', () => {
    expect(html).not.toMatch(/<img\b|\.(png|jpe?g|gif|webp|avif)\b/i);
    expect(siteCss).not.toMatch(/\.(png|jpe?g|gif|webp|avif)\b/i);
    expect((body.match(/<svg class="card-art"/g) ?? []).length).toBe(2);
  });
});

describe('site: boundaries (9.2, 9.3)', () => {
  const allowed = /^(\.\.?\/|@fontsource(-variable)?\/|planchette$)/;

  it.each(siteTs)('%s imports only its own files, the fonts and the kit entry', (path) => {
    const text = read(path);
    const specs = [...text.matchAll(/(?:from|import)\s+['"]([^'"]+)['"]/g)].map((m) => m[1] ?? '');
    for (const spec of specs) {
      expect(spec).toMatch(allowed);
      expect(spec).not.toMatch(/kit\/src|apps\//);
    }
    if (!path.endsWith('sample/build-your-own.ts')) expect(specs).not.toContain('planchette');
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
