import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PDFDocument } from 'pdf-lib';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { afterAll, describe, expect, it } from 'vitest';

// Requirement 9 (clicker-logic): the committed sample deck is six on-brand 16:9 slides,
// and scripts/make-sample-deck.mjs reproduces it byte for byte.

const root = join(import.meta.dirname, '../..');
const committedPath = join(root, 'apps/clicker/public/sample-deck.pdf');
const committed = new Uint8Array(readFileSync(committedPath));
const scratch = mkdtempSync(join(tmpdir(), 'planchette-deck-'));

function generate(name: string): Uint8Array {
  const out = join(scratch, name);
  execFileSync(process.execPath, [join(root, 'scripts/make-sample-deck.mjs'), out], { stdio: 'pipe' });
  return new Uint8Array(readFileSync(out));
}

afterAll(() => rmSync(scratch, { recursive: true, force: true }));

describe('clicker sample deck', () => {
  it('is reproduced exactly by the generator, twice', () => {
    const first = generate('one.pdf');
    const second = generate('two.pdf');
    expect(Buffer.compare(first, second)).toBe(0);
    expect(Buffer.compare(first, committed), 'run `npm run deck` and commit the result').toBe(0);
  });

  it('has six 16:9 pages', async () => {
    const doc = await PDFDocument.load(committed);
    expect(doc.getPageCount()).toBe(6);
    for (const page of doc.getPages()) {
      const { width, height } = page.getSize();
      expect(width / height).toBeCloseTo(16 / 9, 3);
    }
  });

  it('opens in pdf.js and its text follows the design voice', async () => {
    const task = pdfjs.getDocument({ data: committed.slice(), verbosity: 0 });
    const doc = await task.promise;
    expect(doc.numPages).toBe(6);

    const slides: string[] = [];
    for (let i = 1; i <= doc.numPages; i++) {
      const content = await (await doc.getPage(i)).getTextContent();
      slides.push(content.items.map((item) => ('str' in item ? item.str : '')).join(' '));
    }
    await task.destroy();

    const all = slides.join('\n');
    expect(slides[0]).toContain('Planchette');
    expect(slides[5]).toContain('It moves.');
    expect(all.replace('It moves.', '')).not.toContain('!');
    expect(all).not.toMatch(/\p{Extended_Pictographic}/u);
    for (const slide of slides) expect(slide.length).toBeGreaterThan(40);
  });

  it('is small enough to commit comfortably', () => {
    expect(committed.length).toBeLessThan(100_000);
  });
});
