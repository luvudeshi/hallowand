import { describe, expect, it } from 'vitest';
import { BOARD, HOME, LETTERS, boardGlyphs, glyphFor } from '../../site/hero/board';
import {
  BOARD_WORD,
  PHONE_MAX_TILT_DEG,
  keyframesCss,
  phonePose,
  restPose,
  seanceCss,
  spell,
} from '../../site/hero/seance';

describe('board', () => {
  const glyphs = boardGlyphs();

  it('has the 26 letters, A to Z, once each', () => {
    expect(glyphs.map((g) => g.char).join('')).toBe(LETTERS);
    expect(new Set(glyphs.map((g) => g.char)).size).toBe(26);
  });

  it('keeps every letter, with room for the window, inside the border', () => {
    const pad = BOARD.inset + BOARD.windowRadius;
    for (const g of glyphs) {
      expect(g.x).toBeGreaterThanOrEqual(pad);
      expect(g.x).toBeLessThanOrEqual(BOARD.width - pad);
      expect(g.y).toBeGreaterThanOrEqual(pad);
      expect(g.y).toBeLessThanOrEqual(BOARD.height - pad);
    }
  });

  it('keeps letters at least 30 px apart so they can be read', () => {
    for (const a of glyphs) {
      for (const b of glyphs) {
        if (a === b) continue;
        expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThanOrEqual(30);
      }
    }
  });

  it('mirrors each arc around the centre line', () => {
    const a = glyphFor('A');
    const m = glyphFor('M');
    const g = glyphFor('G');
    expect(a && m && a.x + m.x).toBeCloseTo(BOARD.width, 1);
    expect(a?.y).toBe(m?.y);
    expect(g?.x).toBe(BOARD.width / 2);
    expect(g?.rotate).toBe(0);
  });

  it('finds letters in either case and nothing else', () => {
    expect(glyphFor('q')).toEqual(glyphFor('Q'));
    expect(glyphFor('Q')?.char).toBe('Q');
    for (const bad of ['', ' ', '1', 'AB', 'ß', 'ı', 'ſ', 'é']) expect(glyphFor(bad)).toBeNull();
  });

  it('rests the planchette inside the border', () => {
    const pad = BOARD.inset + BOARD.windowRadius;
    expect(HOME.x).toBe(BOARD.width / 2);
    expect(HOME.y).toBeLessThanOrEqual(BOARD.height - pad);
  });
});

describe('spell', () => {
  const timeline = spell(BOARD_WORD);

  it('spells the line design.md gives for the connected moment', () => {
    expect(BOARD_WORD).toBe('IT MOVES');
    expect(timeline.letters).toBe('ITMOVES');
    expect(timeline.arrivals).toHaveLength(7);
  });

  it('lands on I, T, M, O, V, E and S in that order', () => {
    const landed = timeline.stops.filter((s) => s.letter !== null);
    expect(landed.map((s) => s.letter)).toEqual([0, 1, 2, 3, 4, 5, 6]);
    landed.forEach((stop, i) => {
      const glyph = glyphFor('ITMOVES'[i] ?? '');
      expect({ x: stop.x, y: stop.y, rotate: stop.rotate }).toEqual({ x: glyph?.x, y: glyph?.y, rotate: glyph?.rotate });
    });
  });

  it('starts and ends at home and lasts 8 to 12 seconds', () => {
    const first = timeline.stops[0];
    const last = timeline.stops[timeline.stops.length - 1];
    expect(first).toMatchObject({ ...HOME, at: 0 });
    expect(last).toMatchObject({ ...HOME, at: 1 });
    expect(timeline.durationMs).toBeGreaterThanOrEqual(8000);
    expect(timeline.durationMs).toBeLessThanOrEqual(12000);
  });

  it('sweeps both halves of the board, so the phone tilts both ways', () => {
    const steers = timeline.stops.map((s) => phonePose(s).steer);
    expect(Math.min(...steers)).toBeLessThan(-0.5);
    expect(Math.max(...steers)).toBeGreaterThan(0.5);
  });

  it('dips away from a repeated letter and comes back', () => {
    const boo = spell('BOO');
    const o = glyphFor('O');
    const between = boo.stops.filter((s) => s.at > (boo.arrivals[1] ?? 1) && s.at < (boo.arrivals[2] ?? 0));
    expect(between.some((s) => s.y !== o?.y)).toBe(true);
    expect(boo.letters).toBe('BOO');
  });

  it('is two stops at home when the word has no board letters', () => {
    const none = spell('12 !?');
    expect(none.stops).toHaveLength(2);
    expect(none.arrivals).toEqual([]);
    expect(restPose(none)).toEqual({ ...HOME });
  });

  it('rests on the last letter in the still version', () => {
    const s = glyphFor('S');
    expect(restPose(timeline)).toEqual({ x: s?.x, y: s?.y, rotate: s?.rotate });
  });
});

describe('phonePose', () => {
  it('is level at the centre and at full tilt at the edges', () => {
    expect(phonePose({ x: BOARD.width / 2, y: BOARD.height / 2 })).toEqual({ steer: 0, rotate: 0, lift: 0 });
    expect(phonePose({ x: BOARD.width, y: 0 }).rotate).toBe(PHONE_MAX_TILT_DEG);
    expect(phonePose({ x: 0, y: 0 }).rotate).toBe(-PHONE_MAX_TILT_DEG);
    expect(phonePose({ x: Number.NaN, y: Number.NaN })).toEqual({ steer: 0, rotate: 0, lift: 0 });
  });
});

describe('keyframesCss', () => {
  it('writes transform, opacity and timing, and nothing else', () => {
    const css = keyframesCss('seance-test', [
      { at: 0, transform: 'translate(1px, 2px) rotate(3deg)', ease: 'glide' },
      { at: 0.5, opacity: 0.25, ease: 'hold' },
      { at: 1, transform: 'translate(1px, 2px) rotate(3deg)', opacity: 1 },
    ]);
    expect(css).toBe(
      [
        '@keyframes seance-test {',
        '  0.000% { transform: translate(1px, 2px) rotate(3deg); animation-timing-function: cubic-bezier(.2, .8, .2, 1); }',
        '  50.000% { opacity: 0.25; animation-timing-function: linear; }',
        '  100.000% { transform: translate(1px, 2px) rotate(3deg); opacity: 1; }',
        '}',
      ].join('\n'),
    );
  });

  it('mirrors the curve in --ease from tokens.css', async () => {
    const { readFileSync } = await import('node:fs');
    const tokens = readFileSync('kit/styles/tokens.css', 'utf8');
    const ease = /--ease:\s*([^;]+);/.exec(tokens)?.[1]?.replace(/\s+/g, '');
    expect(ease).toBeDefined();
    expect(keyframesCss('seance-x', [{ at: 0, ease: 'glide' }]).replace(/\s+/g, '')).toContain(ease);
  });
});

describe('seanceCss', () => {
  const css = seanceCss(spell(BOARD_WORD));

  it('is one block that only applies when motion is allowed', () => {
    expect(css.startsWith('@media (prefers-reduced-motion: no-preference) {\n')).toBe(true);
    expect(css.trimEnd().endsWith('}')).toBe(true);
    expect(css.match(/@media/g)).toHaveLength(1);
  });

  it('has keyframes for the planchette, the phone and each of the seven letters', () => {
    const names = [...css.matchAll(/@keyframes ([\w-]+)/g)].map((m) => m[1]);
    expect(names).toEqual([
      'seance-glide',
      'seance-tilt',
      ...[0, 1, 2, 3, 4, 5, 6].map((i) => `seance-letter-${i}`),
    ]);
  });

  it('pauses with the is-paused class', () => {
    expect(css).toContain('.seance.is-paused');
    expect(css).toContain('animation-play-state: paused');
  });
});
