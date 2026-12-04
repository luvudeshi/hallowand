import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { KIT_LINE_HREF, KIT_LINE_LEAD, KIT_LINE_LINK } from '../../apps/clicker/src/view/kit-line';

// clicker-view requirement 15 (issue #85): the start screen points back to the kit with one quiet
// line. The DOM code is read as text: no DOM in tests.

const VIEW = 'apps/clicker/src/view';
const read = (name: string): string => readFileSync(join(VIEW, name), 'utf8');
const css = read('clicker.css').replace(/\/\*[\s\S]*?\*\//g, '');
const start = read('start-screen.ts');
const main = readFileSync('apps/clicker/src/main.ts', 'utf8');

const rule = (selector: string): string => {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?:^|\\})\\s*${escaped}\\s*\\{([^}]*)\\}`).exec(css)?.[1] ?? '';
};

describe('Clicker points back to the kit (requirement 15)', () => {
  it('says the line and links only the Workshop words, to the slide remote (15.1)', () => {
    expect(KIT_LINE_LEAD).toBe('Built with the Hallowand kit.');
    expect(KIT_LINE_LINK).toBe('Open this controller in the Workshop');
    expect(KIT_LINE_HREF).toBe('/kit/workshop/?start=remote');
    expect(`${KIT_LINE_LEAD} ${KIT_LINE_LINK}.`).toBe('Built with the Hallowand kit. Open this controller in the Workshop.');
  });

  it('puts the line on the start screen, in the left column after the "No phone?" line (15.1, 15.2)', () => {
    expect(start).toMatch(/import \{ KIT_LINE_HREF, KIT_LINE_LEAD, KIT_LINE_LINK \} from '\.\/kit-line';/);
    // One link, built from the module, with the link class; the lead stays plain text.
    expect(start).toMatch(/el\('a', \{ class: 'ck-kit-link', text: KIT_LINE_LINK, attrs: \{ href: KIT_LINE_HREF \} \}\)/);
    expect(start).toMatch(/el\('p', \{ class: 'ck-kit' \}, \[`\$\{KIT_LINE_LEAD\} `, kitLink, '\.'\]\)/);
    expect(start).toMatch(/\[moonAndBats\(\), home, title, lead, steps, noPhone, kitLine\]/);
    // Not in the drop area with the two buttons.
    const drop = /const drop = el\('section'[^;]*;/.exec(start)?.[0] ?? '';
    expect(drop).not.toBe('');
    expect(drop).not.toContain('kitLine');
  });

  it('is never on the page while a deck is open or being presented (15.4)', () => {
    // The start screen takes itself off the page when a deck opens.
    expect(start).toMatch(/close\(\) \{[\s\S]*?screen\.remove\(\);/);
    expect(main).toMatch(/onDeck: \(deck: LoadedDeck\) => \{\s*start\.close\(\);\s*openPresenter/);
    // No other view file draws the line or links to the Workshop.
    const others = readdirSync(VIEW).filter((name) => name.endsWith('.ts') && name !== 'start-screen.ts' && name !== 'kit-line.ts');
    expect(others).toContain('presenter.ts');
    for (const name of others) {
      const code = read(name);
      expect(code, name).not.toContain('kit-line');
      expect(code, name).not.toContain('/kit/workshop/');
      expect(code, name).not.toContain('ck-kit');
    }
  });

  it('is quiet and readable: 16 px or more in bone-dim, the link in bone, 44 px tall, with a focus ring (15.3)', () => {
    const kit = rule('.ck-kit');
    expect(Number(/font-size:\s*([\d.]+)rem;/.exec(kit)?.[1]) * 16).toBeGreaterThanOrEqual(16);
    expect(kit).toMatch(/color:\s*var\(--bone-dim\);/);
    const link = rule('.ck-kit-link');
    expect(link).toMatch(/min-height:\s*44px;/);
    expect(link).toMatch(/color:\s*var\(--bone\);/);
    expect(link).toMatch(/text-decoration:\s*underline;/);
    // The page-wide focus ring reaches it: nothing on the link turns the outline off.
    expect(rule(':focus-visible')).toMatch(/outline:\s*3px solid var\(--spectral\);/);
    expect(link).not.toMatch(/outline:\s*(none|0)/);
  });
});
