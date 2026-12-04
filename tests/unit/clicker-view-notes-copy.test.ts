// The notes panel's help line (clicker-view 16.1, issue #100). Read as text: no DOM.

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { NOTES_HELP } from '../../apps/clicker/src/view/notes-copy';

const presenter = readFileSync('apps/clicker/src/view/presenter.ts', 'utf8');

describe('Clicker notes panel: the help line (16.1)', () => {
  it('says the notes reach the phone only when one is paired', () => {
    expect(NOTES_HELP).toBe('Shown on your phone when one is paired. Saved in this browser only.');
  });

  it('is short and plain: two sentences, no exclamation mark, no em dash', () => {
    expect(NOTES_HELP.split('. ')).toHaveLength(2);
    expect(NOTES_HELP).not.toMatch(/[!—]/);
    expect(NOTES_HELP.length).toBeLessThanOrEqual(70);
  });

  it('is the line the notes panel shows, and the old line is gone', () => {
    expect(presenter).toContain("import { NOTES_HELP } from './notes-copy';");
    expect(presenter).toContain("el('p', { class: 'ck-notes-help', text: NOTES_HELP })");
    expect(presenter).not.toContain("'Shown on your phone. Saved in this browser only.'");
  });
});
