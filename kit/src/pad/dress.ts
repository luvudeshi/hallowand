// How a layout is dressed: which glyph and shape a zone gets, which read-out is the hero,
// which ones show lanterns. Pure. The page still draws any PadLayout: a zone or read-out
// this file does not know gets the plain treatment.
// Spec: .kiro/specs/kit-pad/ (requirements 15 and 16).

import type { DisplaySpec, ZoneSpec } from '../types';
import type { Link } from './reducer';

export type Glyph = 'flame' | 'tomb' | 'next' | 'back' | 'eye' | 'quill' | 'planchette';
/** slab: a carved plate that fills the zone. seal: a round wax seal. charm: the glyph is the button. */
export type ZoneShape = 'slab' | 'seal' | 'charm';
export type ZoneWeight = 'lead' | 'plain' | 'quiet';

export interface ZoneDress {
  glyph: Glyph | null;
  shape: ZoneShape;
  weight: ZoneWeight;
}

/** Letters only, lower case: "Re-centre" and "RECENTRE" are the same word. */
function word(text: string): string {
  return String(text).toLowerCase().replace(/[^a-z]/g, '');
}

const WORDS: Readonly<Record<string, Glyph>> = {
  gas: 'flame',
  accelerate: 'flame',
  throttle: 'flame',
  brake: 'tomb',
  next: 'next',
  forward: 'next',
  back: 'back',
  prev: 'back',
  previous: 'back',
  spotlight: 'eye',
  ink: 'quill',
  draw: 'quill',
  recenter: 'planchette',
  recentre: 'planchette',
  center: 'planchette',
  centre: 'planchette',
};

const DRESS: Readonly<Record<Glyph, ZoneDress>> = {
  flame: { glyph: 'flame', shape: 'slab', weight: 'lead' },
  tomb: { glyph: 'tomb', shape: 'slab', weight: 'plain' },
  next: { glyph: 'next', shape: 'slab', weight: 'lead' },
  back: { glyph: 'back', shape: 'slab', weight: 'quiet' },
  eye: { glyph: 'eye', shape: 'seal', weight: 'plain' },
  quill: { glyph: 'quill', shape: 'seal', weight: 'plain' },
  planchette: { glyph: 'planchette', shape: 'charm', weight: 'plain' },
};

const PLAIN: ZoneDress = { glyph: null, shape: 'slab', weight: 'plain' };

function glyphOf(text: string): Glyph | null {
  const key = word(text);
  return Object.hasOwn(WORDS, key) ? (WORDS[key] ?? null) : null;
}

/** The id is looked at first, then the label. Anything unknown is a plain slab. */
export function zoneDress(zone: Pick<ZoneSpec, 'id' | 'label'>): ZoneDress {
  const glyph = glyphOf(zone.id) ?? glyphOf(zone.label);
  return glyph === null ? PLAIN : DRESS[glyph];
}

export type ReadoutRole = 'hero' | 'row' | 'line' | 'meter' | 'image' | 'notes';

/**
 * One role per read-out, in layout order. The first read-out is the hero when it is text
 * or a number. A read-out called "status" is one calm line. The rest are rows.
 */
export function readoutRoles(display: readonly DisplaySpec[]): ReadoutRole[] {
  return display.map((spec, index) => {
    if (spec.kind === 'meter' || spec.kind === 'image' || spec.kind === 'notes') return spec.kind;
    if (word(spec.id) === 'status' || word(spec.label ?? '') === 'status') return 'line';
    return index === 0 ? 'hero' : 'row';
  });
}

/** "3rd of 8" → head "3rd", tail "of 8". The head is set large, the tail small beside it. */
export function splitHero(text: string): { head: string; tail: string } {
  const trimmed = String(text).trim();
  const cut = trimmed.search(/\s/);
  if (cut === -1) return { head: trimmed, tail: '' };
  return { head: trimmed.slice(0, cut), tail: trimmed.slice(cut).trim() };
}

/** Fewest and most lanterns a count is drawn with. */
export const MIN_PIPS = 2;
export const MAX_PIPS = 6;

/** "2 / 3", "Lap 2 of 3" → 2 lit of 3. Null when the text is not a small count. */
export function pipsOf(text: string): { lit: number; total: number } | null {
  const found = /(\d{1,3})\s*(?:\/|of)\s*(\d{1,3})/i.exec(String(text));
  if (found === null) return null;
  const lit = Number(found[1]);
  const total = Number(found[2]);
  if (!Number.isInteger(total) || total < MIN_PIPS || total > MAX_PIPS) return null;
  return { lit: Math.min(total, Math.max(0, lit)), total };
}

/** Each glyph as SVG path data on a 48 × 48 grid. Drawn as engraved lines: stroke, no fill. */
export const GLYPH_PATHS: Readonly<Record<Glyph, readonly string[]>> = {
  flame: [
    'M24 4 C30 12 39 18 39 29 A15 15 0 0 1 9 29 C9 22 13 19 15 13 C17 18 19 19 21 20 C21 14 22 9 24 4 Z',
    'M24 27 C27 30 29 32 29 36 A5 5 0 0 1 19 36 C19 32 22 30 24 27 Z',
  ],
  tomb: ['M12 43 V20 A12 12 0 0 1 36 20 V43', 'M6 43 H42', 'M24 16 V32 M18 22 H30'],
  next: ['M7 24 H38', 'M26 11 L40 24 L26 37'],
  back: ['M41 24 H10', 'M22 11 L8 24 L22 37'],
  eye: [
    'M4 25 C12 13 36 13 44 25 C36 37 12 37 4 25 Z',
    'M24 19 A6 6 0 1 0 24 31 A6 6 0 1 0 24 19 Z',
    'M24 5 V9 M11 8 L13 12 M37 8 L35 12',
  ],
  quill: ['M41 5 C27 7 16 17 12 31 L10 42 L15 36 C29 34 39 23 41 5 Z', 'M10 42 L31 15', 'M6 45 H20'],
  planchette: [
    'M24 45 C13 32 6 24 6 17 A18 18 0 0 1 42 17 C42 24 35 32 24 45 Z',
    'M24 10 A7 7 0 1 0 24 24 A7 7 0 1 0 24 10 Z',
  ],
};

/** Where the phone is on its way in. Real steps only: the wait screen never invents progress. */
export type WaitStep = 'knock' | 'again' | 'heard';

/** knock: joining the table. again: a retry. heard: the link is open and the layout is on its way. */
export function waitStep(link: Link, attempts: number): WaitStep {
  if (link === 'open') return 'heard';
  return Number.isFinite(attempts) && attempts >= 1 ? 'again' : 'knock';
}
