import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BOARD, HOME, LETTERS, PRINT, boardDigits, boardGlyphs, glyphFor } from '../../site/hero/board';
import {
  BATS,
  BOARD_WORD,
  PHONE,
  PHONE_MAX_TILT_DEG,
  SCENE,
  boardToScene,
  keyframesCss,
  phoneCorners,
  phoneGap,
  phonePose,
  restPose,
  seanceCss,
  spell,
} from '../../site/hero/seance';
import {
  DEVICE_PITCH_DEG,
  DEVICE_STEER_DEG,
  DWELL_MS,
  FOLLOW_MS,
  LEAN_DEG,
  NO_DWELL,
  PLANCHETTE_REACH,
  READOUT_LENGTH,
  STEER_AREA,
  arrived,
  dwell,
  follow,
  letterUnder,
  nearestLetter,
  targetPose,
  tiltFromDevice,
  tiltFromPointer,
} from '../../site/hero/live';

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

describe('the phone in the picture', () => {
  const farLeft = { x: 0, y: 0 };
  const farRight = { x: BOARD.width, y: BOARD.height };

  it('is drawn larger than life, so it reads at a glance', () => {
    expect(SCENE.phone.scale).toBeGreaterThanOrEqual(1.06);
    // More than half as tall as the board.
    expect(PHONE.height * SCENE.phone.scale).toBeGreaterThanOrEqual(BOARD.height / 2);
  });

  it('puts a board point where the tilted board is drawn', () => {
    const centre = boardToScene({ x: BOARD.width / 2, y: BOARD.height / 2 });
    expect(centre).toEqual({ x: SCENE.board.x + BOARD.width / 2, y: SCENE.board.y + BOARD.height / 2 });
    // The board leans 2 degrees to the left, so its right end sits higher.
    expect(boardToScene({ x: BOARD.width, y: 0 }).y).toBeLessThan(boardToScene({ x: 0, y: 0 }).y);
  });

  it('measures the gap to its body', () => {
    const level = { x: BOARD.width / 2, y: BOARD.height / 2 };
    const halfW = (PHONE.width / 2) * SCENE.phone.scale;
    expect(phoneGap(level, { x: SCENE.phone.x, y: SCENE.phone.y })).toBe(0);
    expect(phoneGap(level, { x: SCENE.phone.x - halfW - 10, y: SCENE.phone.y })).toBeCloseTo(10, 6);
    expect(phoneCorners(level).map((c) => Math.round(c.x - SCENE.phone.x))).toEqual([-61, 61, 61, -61]);
  });

  it('covers no letter and no digit at full tilt either way', () => {
    for (const pose of [farLeft, farRight, { x: 0, y: BOARD.height }, { x: BOARD.width, y: 0 }]) {
      for (const glyph of boardGlyphs()) expect(phoneGap(pose, boardToScene(glyph))).toBeGreaterThanOrEqual(16);
      for (const digit of boardDigits()) {
        expect(phoneGap(pose, boardToScene({ x: digit.x, y: digit.y - 6 }))).toBeGreaterThanOrEqual(10);
      }
    }
  });

  it('stays inside the picture at full tilt either way', () => {
    for (const pose of [farLeft, farRight]) {
      for (const corner of phoneCorners(pose)) {
        expect(corner.x).toBeGreaterThanOrEqual(0);
        expect(corner.x).toBeLessThanOrEqual(SCENE.width);
        expect(corner.y).toBeLessThanOrEqual(SCENE.height);
      }
    }
  });

  it('has ten digits in a row under the letters', () => {
    const digits = boardDigits();
    expect(digits.map((d) => d.char).join('')).toBe('1234567890');
    expect(new Set(digits.map((d) => d.y)).size).toBe(1);
    expect((digits[0]?.x ?? 0) + (digits[9]?.x ?? 0)).toBe(BOARD.width);
  });
});

describe('bats', () => {
  it('are three, and small', () => {
    expect(BATS).toHaveLength(3);
    for (const bat of BATS) {
      expect(bat.size).toBeGreaterThan(0.5);
      expect(bat.size).toBeLessThanOrEqual(1);
    }
  });

  it('park between the printed name and NO, above every letter (19.4)', () => {
    const topLetter = Math.min(...boardGlyphs().map((g) => boardToScene(g).y));
    const nameEnd = boardToScene({ x: PRINT.x + PRINT.nameHalfWidth, y: PRINT.nameBaseline });
    const no = boardToScene({ x: BOARD.width - 58 - 44, y: 60 });
    for (const bat of BATS) {
      expect(bat.park.y).toBeLessThan(topLetter - 60);
      expect(bat.park.y).toBeGreaterThan(SCENE.board.y + BOARD.inset + 10);
      expect(bat.park.x - 14 * bat.size).toBeGreaterThan(nameEnd.x);
      expect(bat.park.x + 14 * bat.size).toBeLessThan(no.x);
    }
  });

  it('cross the upper right of the picture and stay inside it', () => {
    for (const bat of BATS) {
      expect(bat.path.length).toBeGreaterThanOrEqual(3);
      for (const point of bat.path) {
        expect(point.x).toBeGreaterThanOrEqual(SCENE.width / 2);
        expect(point.x + 14 * bat.size).toBeLessThanOrEqual(SCENE.width);
        expect(point.y - 7 * bat.size).toBeGreaterThanOrEqual(0);
        expect(point.y).toBeLessThan(SCENE.height / 3);
      }
    }
  });

  it('come by now and then, slowly, each on its own clock', () => {
    for (const bat of BATS) {
      expect(bat.from).toBeGreaterThan(0);
      expect(bat.to).toBeLessThan(1);
      const crossingMs = (bat.to - bat.from) * bat.durationMs;
      expect(crossingMs).toBeGreaterThanOrEqual(5000);
      // Out of sight for more than half of its loop.
      expect(bat.to - bat.from).toBeLessThan(0.5);
    }
    expect(new Set(BATS.map((b) => b.durationMs)).size).toBe(BATS.length);
  });

  it('are out of sight when a loop starts and when it ends', () => {
    const css = seanceCss(spell(BOARD_WORD));
    BATS.forEach((bat, i) => {
      const block = new RegExp(`@keyframes seance-bat-${i} \\{\\n([\\s\\S]*?)\\n {2}\\}`).exec(css)?.[1] ?? '';
      const lines = block.split('\n');
      expect(lines.length).toBe(bat.path.length + 2);
      expect(lines[0]).toMatch(/^\s*0\.000% \{ transform: translate\([^)]*\) scale\([^)]*\); opacity: 0;/);
      expect(lines[lines.length - 1]).toMatch(/^\s*100\.000% \{ transform: [^;]*; opacity: 0; \}$/);
      expect(lines.filter((line) => line.includes('opacity: 1;'))).toHaveLength(bat.path.length - 2);
      expect(css).toContain(`.seance .bat-${i} { animation: seance-bat-${i} ${bat.durationMs}ms linear infinite; }`);
    });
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

  it('has keyframes for the planchette, the phone, each of the seven letters and each bat', () => {
    const names = [...css.matchAll(/@keyframes ([\w-]+)/g)].map((m) => m[1]);
    expect(names).toEqual([
      'seance-glide',
      'seance-tilt',
      ...[0, 1, 2, 3, 4, 5, 6].map((i) => `seance-letter-${i}`),
      ...[0, 1, 2].map((i) => `seance-bat-${i}`),
    ]);
  });

  it('pauses with the is-paused class', () => {
    expect(css).toContain('.seance.is-paused');
    expect(css).toContain('animation-play-state: paused');
  });
});

describe('steering the hero by hand (11.1 to 11.5)', () => {
  const glyphs = boardGlyphs();
  const pad = BOARD.inset + BOARD.windowRadius;

  it('reads the pointer: the middle of the window is level, the edges are full tilt', () => {
    expect(tiltFromPointer(640, 360, 1280, 720)).toEqual({ steer: 0, pitch: 0 });
    expect(tiltFromPointer(0, 0, 1280, 720)).toEqual({ steer: -1, pitch: -1 });
    expect(tiltFromPointer(1280, 720, 1280, 720)).toEqual({ steer: 1, pitch: 1 });
    expect(tiltFromPointer(320, 540, 1280, 720)).toEqual({ steer: -0.5, pitch: 0.5 });
  });

  it('treats a pointer outside the window, a window of no size and NaN as safe values', () => {
    expect(tiltFromPointer(-500, 9000, 1280, 720)).toEqual({ steer: -1, pitch: 1 });
    expect(tiltFromPointer(10, 10, 0, 0)).toEqual({ steer: 0, pitch: 0 });
    expect(tiltFromPointer(Number.NaN, Number.NaN, 1280, 720)).toEqual({ steer: 0, pitch: 0 });
  });

  it('reads a real phone: gamma steers, beta from where it was first held is the pitch', () => {
    expect(tiltFromDevice(40, 0, 40)).toEqual({ steer: 0, pitch: 0 });
    expect(tiltFromDevice(40, DEVICE_STEER_DEG, 40)).toEqual({ steer: 1, pitch: 0 });
    expect(tiltFromDevice(40, -DEVICE_STEER_DEG / 2, 40)).toEqual({ steer: -0.5, pitch: 0 });
    expect(tiltFromDevice(40 + DEVICE_PITCH_DEG, 0, 40)).toEqual({ steer: 0, pitch: 1 });
    expect(tiltFromDevice(40, 170, 40).steer).toBe(1);
    expect(tiltFromDevice(null, null, 40)).toEqual({ steer: 0, pitch: 0 });
    expect(tiltFromDevice(10, 0, Number.NaN)).toEqual({ steer: 0, pitch: 0.4 });
  });

  it('puts a level phone on the middle line of the board and leans the planchette with the tilt', () => {
    expect(targetPose({ steer: 0, pitch: 0 }).x).toBe(BOARD.width / 2);
    expect(targetPose({ steer: 0, pitch: 0 }).rotate).toBe(0);
    expect(targetPose({ steer: -1, pitch: 0 })).toMatchObject({ x: STEER_AREA.left, rotate: -LEAN_DEG });
    expect(targetPose({ steer: 1, pitch: 0 })).toMatchObject({ x: STEER_AREA.right, rotate: LEAN_DEG });
    expect(targetPose({ steer: 0, pitch: 1 }).y).toBe(STEER_AREA.bottom);
    expect(targetPose({ steer: 0, pitch: -1 }).y).toBe(STEER_AREA.top);
  });

  it('keeps the whole planchette, not only its window, inside the border at every edge of its reach', () => {
    const { up, side, down } = PLANCHETTE_REACH;
    expect(STEER_AREA.left - side).toBeGreaterThanOrEqual(BOARD.inset);
    expect(STEER_AREA.right + side).toBeLessThanOrEqual(BOARD.width - BOARD.inset);
    expect(STEER_AREA.top - up).toBeGreaterThanOrEqual(BOARD.inset);
    expect(STEER_AREA.bottom + down).toBeLessThanOrEqual(BOARD.height - BOARD.inset);
    // The window is well inside too.
    expect(STEER_AREA.left).toBeGreaterThanOrEqual(pad);
    expect(STEER_AREA.bottom).toBeLessThanOrEqual(BOARD.height - pad);
    // The outline the reach is measured from is the one render.ts draws.
    const render = readFileSync('site/hero/render.ts', 'utf8');
    expect(render).toContain(`'M0 -${up} C12 -45 ${side} -19 ${side} 7 A${side} ${side} 0 0 1 -${side} 7`);
    expect(7 + side).toBe(down);
  });

  it('can reach every letter: some tilt puts the window right on it', () => {
    const left = targetPose({ steer: -1, pitch: -1 });
    const right = targetPose({ steer: 1, pitch: 1 });
    for (const glyph of glyphs) {
      const tilt = {
        steer: ((glyph.x - left.x) / (right.x - left.x)) * 2 - 1,
        pitch: ((glyph.y - left.y) / (right.y - left.y)) * 2 - 1,
      };
      expect(Math.abs(tilt.steer)).toBeLessThanOrEqual(1);
      expect(Math.abs(tilt.pitch)).toBeLessThanOrEqual(1);
      const pose = targetPose(tilt);
      expect(pose.x).toBeCloseTo(glyph.x, 6);
      expect(pose.y).toBeCloseTo(glyph.y, 6);
      expect(letterUnder(pose)).toBe(glyph.char);
    }
  });

  it('follows with an eased step: nothing in no time, 63 percent in the follow time, all of it in the end', () => {
    const from = { x: 100, y: 200, rotate: 0 };
    const to = { x: 300, y: 250, rotate: 10 };
    expect(follow(from, to, 0)).toEqual(from);
    expect(follow(from, to, -16)).toEqual(from);
    expect(follow(from, to, FOLLOW_MS).x).toBeCloseTo(100 + 200 * (1 - Math.exp(-1)), 6);
    const late = follow(from, to, 60000);
    expect(late.x).toBeCloseTo(300, 6);
    expect(arrived(late, to)).toBe(true);
    expect(arrived(from, to)).toBe(false);
  });

  it('names the letter under the window, and no letter where there is none', () => {
    for (const glyph of glyphs) {
      expect(letterUnder(glyph)).toBe(glyph.char);
      expect(nearestLetter({ x: glyph.x + 3, y: glyph.y - 3 })).toBe(glyph);
    }
    for (const point of [
      { x: BOARD.width / 2, y: 60 },
      { x: BOARD.width / 2, y: 360 },
      { x: 40, y: 340 },
    ]) {
      const gap = Math.min(...glyphs.map((g) => Math.hypot(g.x - point.x, g.y - point.y)));
      expect(gap).toBeGreaterThan(BOARD.windowRadius);
      expect(letterUnder(point)).toBeNull();
    }
    expect(letterUnder({ x: Number.NaN, y: 200 })).toBeNull();
  });

  it('writes a letter down after a rest of 350 ms, once', () => {
    // The frame that first finds the letter starts the count.
    let state = dwell(NO_DWELL, 'G', 16);
    expect(state.text).toBe('');
    state = dwell(state, 'G', DWELL_MS - 1);
    expect(state.text).toBe('');
    state = dwell(state, 'G', 1);
    expect(state.text).toBe('G');
    // Staying longer adds nothing.
    for (let i = 0; i < 100; i += 1) state = dwell(state, 'G', 16);
    expect(state.text).toBe('G');
  });

  it('starts the count again when the window leaves a letter', () => {
    let state = dwell(NO_DWELL, 'G', 0);
    state = dwell(state, 'G', 300);
    state = dwell(state, null, 16);
    state = dwell(state, 'G', 16);
    state = dwell(state, 'G', 300);
    expect(state.text).toBe('');
    state = dwell(state, 'G', 60);
    expect(state.text).toBe('G');
    // Away and back: the same letter can be written twice.
    state = dwell(state, null, 16);
    state = dwell(state, 'G', 0);
    state = dwell(state, 'G', DWELL_MS);
    expect(state.text).toBe('GG');
  });

  it('keeps the last eight letters', () => {
    let state = NO_DWELL;
    for (const char of 'PLANCHETTE') {
      state = dwell(state, char, 0);
      state = dwell(state, char, DWELL_MS);
      state = dwell(state, null, 16);
    }
    expect(state.text).toBe('ANCHETTE');
    expect(state.text).toHaveLength(READOUT_LENGTH);
  });

  it('lets go of the loop while the visitor steers', () => {
    const css = seanceCss(spell(BOARD_WORD));
    expect(css).toContain('.seance.is-live .planchette, .seance.is-live .phone { animation: none; }');
  });
});

describe("the board's printing (19.2)", () => {
  // YES and NO are 21 units, about 0.6 em wide a letter, set from x = 58 and to x = width - 58.
  const yesEnd = 58 + 3 * 21 * 0.6 + 3 * 21 * 0.14;
  const noStart = BOARD.width - 58 - 2 * 21 * 0.6 - 2 * 21 * 0.14;

  it('sits in the middle of the board, clear of YES and NO either side', () => {
    expect(PRINT.x).toBe(BOARD.width / 2);
    expect(PRINT.x - PRINT.nameHalfWidth).toBeGreaterThan(yesEnd);
    expect(PRINT.x + PRINT.nameHalfWidth).toBeLessThan(noStart);
  });

  it('ends above the top of every letter, the claim and its descenders included', () => {
    // Letters are 25 units and centred on their point (dy .35em), so a letter's top is about 0.85 of that above it.
    const topOfLetters = Math.min(...boardGlyphs().map((g) => g.y)) - 25 * 0.85;
    expect(PRINT.claimBaseline + PRINT.claimSize * 0.3).toBeLessThan(topOfLetters);
    expect(PRINT.nameBaseline + PRINT.nameSize * 0.25).toBeLessThan(PRINT.claimBaseline - PRINT.claimSize * 0.75);
  });

  it('starts below the board\'s drawn border', () => {
    expect(PRINT.nameBaseline - PRINT.nameSize * 0.8).toBeGreaterThan(BOARD.inset);
  });
});
