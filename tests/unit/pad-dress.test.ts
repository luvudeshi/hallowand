import { describe, expect, it } from 'vitest';
import { GLYPH_PATHS, pipsOf, readoutRoles, splitHero, waitStep, zoneDress, type Glyph } from '../../kit/src/pad/dress';
import { COPY } from '../../kit/src/pad/copy';
import { CLICKER_LAYOUT, LAST_RIDE_LAYOUT } from '../../kit/src/pad/sample-layouts';

// How a layout is dressed. Spec: .kiro/specs/kit-pad/ (requirements 15.1, 15.5, 16.1, 16.2, 16.4).

const zone = (id: string, label = id) => ({ id, label });

describe('zoneDress (kit-pad 15.1)', () => {
  it('gives each known zone its glyph, shape and weight', () => {
    expect(zoneDress(zone('gas'))).toEqual({ glyph: 'flame', shape: 'slab', weight: 'lead' });
    expect(zoneDress(zone('brake'))).toEqual({ glyph: 'tomb', shape: 'slab', weight: 'plain' });
    expect(zoneDress(zone('next'))).toEqual({ glyph: 'next', shape: 'slab', weight: 'lead' });
    expect(zoneDress(zone('prev'))).toEqual({ glyph: 'back', shape: 'slab', weight: 'quiet' });
    expect(zoneDress(zone('back'))).toEqual({ glyph: 'back', shape: 'slab', weight: 'quiet' });
    expect(zoneDress(zone('spotlight'))).toEqual({ glyph: 'eye', shape: 'seal', weight: 'plain' });
    expect(zoneDress(zone('ink'))).toEqual({ glyph: 'quill', shape: 'seal', weight: 'plain' });
    expect(zoneDress(zone('recenter'))).toEqual({ glyph: 'planchette', shape: 'charm', weight: 'plain' });
  });

  it('reads the id first, then the label, whatever the case, spaces or hyphens', () => {
    expect(zoneDress(zone('z1', 'Re-centre')).glyph).toBe('planchette');
    expect(zoneDress(zone('z2', 'RE CENTER')).glyph).toBe('planchette');
    expect(zoneDress(zone('GAS', 'Go')).glyph).toBe('flame');
    expect(zoneDress(zone('Spot-Light', 'x')).glyph).toBe('eye');
    // The id wins over the label.
    expect(zoneDress(zone('brake', 'Gas')).glyph).toBe('tomb');
  });

  it('gives any other zone a plain slab and no glyph', () => {
    for (const id of ['fire', 'jump', '', '__proto__', 'constructor', 'toString', 'gas pedal 2']) {
      expect(zoneDress(zone(id)), id).toEqual({ glyph: null, shape: 'slab', weight: 'plain' });
    }
  });

  it('dresses the two reference layouts', () => {
    expect(LAST_RIDE_LAYOUT.zones.map((z) => zoneDress(z).glyph)).toEqual(['tomb', 'flame']);
    expect(CLICKER_LAYOUT.zones.map((z) => zoneDress(z).glyph)).toEqual(['back', 'next', 'eye', 'quill', 'planchette']);
  });

  it('has drawn lines for every glyph (kit-pad 15.5)', () => {
    const names: Glyph[] = ['flame', 'tomb', 'next', 'back', 'eye', 'quill', 'planchette'];
    expect(Object.keys(GLYPH_PATHS).sort()).toEqual([...names].sort());
    for (const name of names) {
      expect(GLYPH_PATHS[name].length, name).toBeGreaterThan(0);
      for (const d of GLYPH_PATHS[name]) expect(d, name).toMatch(/^M[\d .A-Za-z-]+$/);
    }
  });
});

describe('readoutRoles (kit-pad 16.1, 16.4)', () => {
  it('makes the first read-out the hero, meters vials, and "status" a calm line', () => {
    expect(readoutRoles(LAST_RIDE_LAYOUT.display ?? [])).toEqual(['hero', 'row', 'row', 'meter', 'line']);
    expect(readoutRoles(CLICKER_LAYOUT.display ?? [])).toEqual(['hero', 'row', 'image', 'notes']);
  });

  it('has no hero when the first read-out is notes, an image or a meter', () => {
    expect(readoutRoles([{ id: 'n', kind: 'notes' }, { id: 'a', kind: 'text' }])).toEqual(['notes', 'row']);
    expect(readoutRoles([{ id: 'i', kind: 'image' }, { id: 'a', kind: 'number' }])).toEqual(['image', 'row']);
    expect(readoutRoles([{ id: 'm', kind: 'meter' }])).toEqual(['meter']);
  });

  it('reads "status" from the id or the label, and a lone status is a line, not a hero', () => {
    expect(readoutRoles([{ id: 'status', kind: 'text' }])).toEqual(['line']);
    expect(readoutRoles([{ id: 'a', kind: 'text' }, { id: 'b', kind: 'text', label: 'Status' }])).toEqual(['hero', 'line']);
    expect(readoutRoles([])).toEqual([]);
  });
});

describe('splitHero (kit-pad 16.1)', () => {
  it('cuts at the first space', () => {
    expect(splitHero('3rd of 8')).toEqual({ head: '3rd', tail: 'of 8' });
    expect(splitHero('3 / 12')).toEqual({ head: '3', tail: '/ 12' });
    expect(splitHero('  87   mph ')).toEqual({ head: '87', tail: 'mph' });
  });

  it('keeps one word whole and an empty value empty', () => {
    expect(splitHero('1st')).toEqual({ head: '1st', tail: '' });
    expect(splitHero('')).toEqual({ head: '', tail: '' });
    expect(splitHero('   ')).toEqual({ head: '', tail: '' });
  });
});

describe('waitStep (kit-pad 17.2)', () => {
  it('follows the real steps of the way in', () => {
    expect(waitStep('joining', 0)).toBe('knock');
    expect(waitStep('joining', 1)).toBe('again');
    expect(waitStep('joining', 4)).toBe('again');
    expect(waitStep('reconnecting', 2)).toBe('again');
    expect(waitStep('open', 0)).toBe('heard');
    // An open link has been heard, however many tries it took.
    expect(waitStep('open', 3)).toBe('heard');
  });

  it('treats a count it cannot read as the first knock', () => {
    expect(waitStep('joining', Number.NaN)).toBe('knock');
    expect(waitStep('joining', -1)).toBe('knock');
  });

  it('has one short line per step, in the voice of the table', () => {
    for (const line of [COPY.knock, COPY.knockAgain, COPY.heard]) {
      expect(line).toMatch(/^[A-Z][a-z ]+\.$/);
      expect(line.length).toBeLessThanOrEqual(24);
    }
    expect(new Set([COPY.knock, COPY.knockAgain, COPY.heard, COPY.waiting]).size).toBe(4);
  });
});

describe('pipsOf (kit-pad 16.2)', () => {
  it('reads a small count', () => {
    expect(pipsOf('2 / 3')).toEqual({ lit: 2, total: 3 });
    expect(pipsOf('Lap 1/3')).toEqual({ lit: 1, total: 3 });
    expect(pipsOf('4 of 6')).toEqual({ lit: 4, total: 6 });
  });

  it('never lights more lanterns than there are', () => {
    expect(pipsOf('9 / 3')).toEqual({ lit: 3, total: 3 });
    expect(pipsOf('0 / 2')).toEqual({ lit: 0, total: 2 });
  });

  it('is null for anything that is not a count of 2 to 6', () => {
    for (const text of ['', '87 mph', '3 / 12', '1 / 1', '2 / 0', 'Hold Gas to roll.', '04:12', '1 / 7']) {
      expect(pipsOf(text), text).toBeNull();
    }
  });
});
