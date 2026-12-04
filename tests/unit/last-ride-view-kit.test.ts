import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// last-ride-view requirement 30 (issue #85): the title and both end screens point back to the kit
// with one quiet line. The page is read as text: no DOM.

const html = readFileSync('apps/last-ride/index.html', 'utf8');
const css = readFileSync('apps/last-ride/src/view/last-ride.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const overlays = readFileSync('apps/last-ride/src/view/overlays.ts', 'utf8');

const HREF = '/kit/workshop/?start=wheel';
const LINE = 'Built with the Hallowand kit. Open this controller in the Workshop.';
const LINK = `<a class="ride__link" href="${HREF}">Open this controller in the Workshop</a>`;

const text = (markup: string): string => markup.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').replace(/ \./g, '.').trim();

/** The markup of one element with an id, up to its closing tag (sections and divs here do not nest their own kind). */
const block = (tag: 'section' | 'div' | 'aside', id: string): string =>
  new RegExp(`<${tag} id="${id}"[\\s\\S]*?<\\/${tag}>`).exec(html)?.[0] ?? '';

const rule = (selector: string): string => {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?:^|\\})\\s*${escaped}\\s*\\{([^}]*)\\}`).exec(css)?.[1] ?? '';
};

describe('Last Ride points back to the kit (requirement 30)', () => {
  it.each(['title', 'finished', 'over'])('#%s has the line once, with only the Workshop words as the link (30.1)', (id) => {
    const panel = block('section', id);
    expect(panel).not.toBe('');
    const lines = [...panel.matchAll(/<p class="ride__kit">([\s\S]*?)<\/p>/g)].map((m) => m[1] ?? '');
    expect(lines).toHaveLength(1);
    const [line = ''] = lines;
    expect(text(line)).toBe(LINE);
    expect(line).toContain(LINK);
    expect(line.match(/<a\b/g)).toHaveLength(1);
  });

  it('puts the line after the main actions on each screen (30.2)', () => {
    const title = block('section', 'title');
    expect(title.indexOf('class="ride__kit"')).toBeGreaterThan(title.indexOf('id="choose"'));
    expect(title.indexOf('class="ride__kit"')).toBeGreaterThan(title.indexOf('id="keys-all"'));
    for (const id of ['finished', 'over']) {
      const panel = block('section', id);
      expect(panel.indexOf('class="ride__kit"')).toBeGreaterThan(panel.indexOf(`id="${id}-again"`));
      expect(panel.indexOf('class="ride__kit"')).toBeGreaterThan(panel.indexOf(`id="${id}-change"`));
      // No button shape: it is a plain line, not one of the .ride__btn controls.
      expect(panel).not.toMatch(/class="ride__btn[^"]*"[^>]*>\s*Open this controller/);
    }
  });

  it('is nowhere else: not in the race bar, the coach, the how-to card or the pause panel (30.4)', () => {
    expect(html.split(HREF)).toHaveLength(4);
    expect(html.match(/class="ride__kit"/g)).toHaveLength(3);
    for (const [tag, id] of [
      ['div', 'bar'],
      ['aside', 'coach'],
      ['section', 'howto'],
      ['section', 'paused'],
    ] as const) {
      const part = block(tag, id);
      expect(part, id).not.toBe('');
      expect(part, id).not.toContain('/kit/workshop/');
      expect(part, id).not.toContain('ride__kit');
    }
    // The panels are shown only on their own screen with nothing over them, and the race has no panel.
    expect(overlays).toContain("if (panel) panel.hidden = name !== screen || layer !== 'none';");
  });

  it('is quiet, readable and reachable: 16 px or more in bone-dim, the link 44 px tall with a focus ring (30.3)', () => {
    const kit = rule('.ride__kit');
    const size = /font-size:\s*([\d.]+)rem;/.exec(kit)?.[1];
    expect(Number(size) * 16).toBeGreaterThanOrEqual(16);
    expect(kit).toMatch(/color:\s*var\(--bone-dim\);/);
    const link = rule('.ride__link');
    expect(link).toMatch(/min-height:\s*44px;/);
    expect(link).toMatch(/color:\s*var\(--bone\);/);
    expect(rule('.ride__link:focus-visible')).toMatch(/outline:\s*3px solid var\(--spectral\);/);
  });

  it('keeps the link in the line inline, on one row, with padding for a 44 px tap target (30.3)', () => {
    // Inline so the line adds two text rows, not a 44 px row: the results card must still fit 1280 x 720.
    const inLine = rule('.ride__kit .ride__link');
    expect(inLine).toMatch(/display:\s*inline;/);
    expect(inLine).toMatch(/white-space:\s*nowrap;/);
    const pad = Number(/padding-block:\s*([\d.]+)px;/.exec(inLine)?.[1]);
    // About 23 px of text box at 18 px, plus padding above and below, makes 44 px (measured in the browser).
    expect(pad).toBeGreaterThanOrEqual(10.5);
  });

  it('is put away with the steps when the full list of controls is open (30.5)', () => {
    expect(css).toMatch(/\.ride__col:has\(\.ride__all:not\(\[hidden\]\)\) \.ride__kit[\s,{]/);
  });
});
