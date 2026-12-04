import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { BOARD, LETTERS, boardDigits, boardGlyphs, glyphFor } from '../../site/hero/board';
import {
  PHONE_MAX_TILT_DEG,
  SCENE,
  boardToScene,
  phoneCorners,
  phoneGap,
  phonePose,
  seanceCss,
  spell,
} from '../../site/hero/seance';
import {
  DWELL_MS,
  READOUT_LENGTH,
  NO_DWELL,
  PLANCHETTE_REACH,
  dwell,
  follow,
  targetPose,
  tiltFromDevice,
  tiltFromPointer,
} from '../../site/hero/live';
import { tokenise } from '../../site/sample/highlight';

const RUNS = { numRuns: 200 };

// "A board word": 0 to 10 letters A to Z. "A word": any string at all.
const boardWord = fc
  .array(fc.constantFrom(...LETTERS), { minLength: 0, maxLength: 10 })
  .map((chars) => chars.join(''));
const anyWord = fc.oneof(fc.string(), fc.string({ unit: 'grapheme' }), boardWord);
// Board letters with other characters and lower case mixed in.
const noisyWord = fc.array(
  fc.oneof(
    fc.constantFrom(...LETTERS),
    fc.constantFrom(...LETTERS.toLowerCase()),
    fc.constantFrom(' ', '.', '1', '0', '-', 'ß', 'é', '\n'),
  ),
  { maxLength: 14 },
);

describe('site: the hero timeline', () => {
  // Property 1 (site 2.3): the loop closes and time moves forward.
  it('Property 1: the loop closes and time moves forward', () => {
    fc.assert(
      fc.property(anyWord, (word) => {
        const { stops, durationMs } = spell(word);
        expect(stops.length).toBeGreaterThanOrEqual(2);
        const first = stops[0];
        const last = stops[stops.length - 1];
        expect(first?.at).toBe(0);
        expect(last?.at).toBe(1);
        expect({ x: last?.x, y: last?.y, rotate: last?.rotate }).toEqual({ x: first?.x, y: first?.y, rotate: first?.rotate });
        for (let i = 1; i < stops.length; i += 1) {
          expect(stops[i]?.at ?? 0).toBeGreaterThan(stops[i - 1]?.at ?? 1);
        }
        expect(durationMs).toBeGreaterThan(0);
      }),
      RUNS,
    );
  });

  // Property 2 (site 2.4, 2.7): the planchette lands on each letter, in order.
  it('Property 2: the planchette lands on each letter, in order', () => {
    fc.assert(
      fc.property(boardWord, (word) => {
        const { stops, arrivals, letters } = spell(word);
        expect(letters).toBe(word);
        expect(arrivals).toHaveLength(word.length);
        for (let i = 0; i < word.length; i += 1) {
          if (i > 0) expect(arrivals[i] ?? 0).toBeGreaterThan(arrivals[i - 1] ?? 1);
          const stop = stops.find((s) => s.at === arrivals[i]);
          const glyph = glyphFor(word[i] ?? '');
          expect(stop?.letter).toBe(i);
          expect({ x: stop?.x, y: stop?.y, rotate: stop?.rotate }).toEqual({ x: glyph?.x, y: glyph?.y, rotate: glyph?.rotate });
        }
      }),
      RUNS,
    );
  });

  // Property 2, second half (site 2.4): what is not on the board is ignored, and case does not matter.
  it('Property 2: characters off the board are ignored and case does not matter', () => {
    fc.assert(
      fc.property(noisyWord, (chars) => {
        const word = chars.join('');
        const onBoard = chars.filter((c) => /^[A-Za-z]$/.test(c)).join('').toUpperCase();
        const noisy = spell(word);
        expect(noisy.letters).toBe(onBoard);
        expect(noisy).toEqual(spell(onBoard));
      }),
      RUNS,
    );
  });

  // Property 3 (site 2.5): the window never leaves the board.
  it('Property 3: the window never leaves the board', () => {
    const pad = BOARD.inset + BOARD.windowRadius;
    fc.assert(
      fc.property(anyWord, (word) => {
        for (const stop of spell(word).stops) {
          expect(stop.x).toBeGreaterThanOrEqual(pad);
          expect(stop.x).toBeLessThanOrEqual(BOARD.width - pad);
          expect(stop.y).toBeGreaterThanOrEqual(pad);
          expect(stop.y).toBeLessThanOrEqual(BOARD.height - pad);
        }
      }),
      RUNS,
    );
  });

  // Property 4 (site 2.8): a repeated letter is seen twice.
  it('Property 4: a repeated letter is seen twice', () => {
    // Few distinct letters, so repeats are common.
    const stutter = fc.array(fc.constantFrom('A', 'O', 'Z'), { minLength: 2, maxLength: 10 }).map((c) => c.join(''));
    fc.assert(
      fc.property(fc.oneof(stutter, boardWord), (word) => {
        const { stops, arrivals } = spell(word);
        for (let i = 1; i < word.length; i += 1) {
          if (word[i] !== word[i - 1]) continue;
          const glyph = glyphFor(word[i] ?? '');
          const between = stops.filter((s) => s.at > (arrivals[i - 1] ?? 1) && s.at < (arrivals[i] ?? 0));
          expect(between.some((s) => s.x !== glyph?.x || s.y !== glyph?.y)).toBe(true);
        }
      }),
      RUNS,
    );
  });

  // Property 5 (site 2.6): the phone follows the planchette.
  it('Property 5: the phone follows the planchette', () => {
    const coord = fc.oneof(fc.double(), fc.double({ min: 0, max: BOARD.width, noNaN: true }));
    const onBoardX = fc.double({ min: 0, max: BOARD.width, noNaN: true });
    const onBoardY = fc.double({ min: 0, max: BOARD.height, noNaN: true });
    fc.assert(
      fc.property(coord, coord, (x, y) => {
        const { steer, rotate, lift } = phonePose({ x, y });
        expect(steer).toBeGreaterThanOrEqual(-1);
        expect(steer).toBeLessThanOrEqual(1);
        expect(Math.abs(rotate)).toBeLessThanOrEqual(PHONE_MAX_TILT_DEG);
        expect(Number.isFinite(lift)).toBe(true);
      }),
      RUNS,
    );
    fc.assert(
      fc.property(onBoardX, onBoardX, onBoardY, onBoardY, (x1, x2, y1, y2) => {
        const left = phonePose({ x: Math.min(x1, x2), y: y1 });
        const right = phonePose({ x: Math.max(x1, x2), y: y2 });
        expect(right.steer).toBeGreaterThanOrEqual(left.steer);
        const centre = BOARD.width / 2;
        if (x1 > centre) expect(phonePose({ x: x1, y: y1 }).steer).toBeGreaterThan(0);
        if (x1 < centre) expect(phonePose({ x: x1, y: y1 }).steer).toBeLessThan(0);
      }),
      RUNS,
    );
  });

  // Property 6 (site 2.9, 2.10, 6.1): motion changes only transform and opacity.
  it('Property 6: motion changes only transform and opacity', () => {
    const allowed = new Set(['transform', 'opacity', 'animation-timing-function']);
    const colour = /#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?|oklch|oklab|lab|lch|color)\(/i;
    fc.assert(
      fc.property(fc.oneof(boardWord, anyWord), (word) => {
        const css = seanceCss(spell(word));
        expect(css.startsWith('@media (prefers-reduced-motion: no-preference) {')).toBe(true);
        expect(css.match(/@media/g)).toHaveLength(1);
        expect(colour.test(css)).toBe(false);

        const blocks = [...css.matchAll(/@keyframes (seance-[\w-]+) \{\n([\s\S]*?)\n {2}\}/g)];
        expect(blocks.length).toBeGreaterThanOrEqual(2);
        expect(css.match(/@keyframes/g)).toHaveLength(blocks.length);
        for (const block of blocks) {
          let lastPct = 0;
          for (const line of (block[2] ?? '').split('\n')) {
            const frame = /^\s*([\d.]+)% \{ (.*) \}$/.exec(line);
            expect(frame).not.toBeNull();
            const at = Number(frame?.[1]);
            expect(at).toBeGreaterThanOrEqual(lastPct);
            expect(at).toBeLessThanOrEqual(100);
            lastPct = at;
            const props = (frame?.[2] ?? '').split(';').map((d) => d.split(':')[0]?.trim() ?? '').filter(Boolean);
            for (const prop of props) expect(allowed.has(prop)).toBe(true);
          }
        }
      }),
      RUNS,
    );
  });

  // Property 8 (site 2.14): the phone covers no letter and no digit, and stays in the picture.
  it('Property 8: the phone covers no letter and no digit, and stays in the picture', () => {
    const letters = boardGlyphs().map((g) => boardToScene(g));
    // A digit's `y` is its baseline. Its middle is about 6 units higher.
    const digits = boardDigits().map((d) => boardToScene({ x: d.x, y: d.y - 6 }));
    const onBoardX = fc.double({ min: 0, max: BOARD.width, noNaN: true });
    const onBoardY = fc.double({ min: 0, max: BOARD.height, noNaN: true });
    fc.assert(
      fc.property(onBoardX, onBoardY, (x, y) => {
        const pose = { x, y };
        // Half a letter is about 13 units, half a digit about 8. Both keep a little air.
        for (const letter of letters) expect(phoneGap(pose, letter)).toBeGreaterThanOrEqual(16);
        for (const digit of digits) expect(phoneGap(pose, digit)).toBeGreaterThanOrEqual(10);
        for (const corner of phoneCorners(pose)) {
          expect(corner.x).toBeGreaterThanOrEqual(0);
          expect(corner.x).toBeLessThanOrEqual(SCENE.width);
          expect(corner.y).toBeGreaterThanOrEqual(0);
          expect(corner.y).toBeLessThanOrEqual(SCENE.height);
        }
      }),
      RUNS,
    );
  });
});

describe('site: the code sample', () => {
  // Property 7 (site 4.6): colouring is lossless.
  it('Property 7: colouring is lossless', () => {
    const codeLike = fc
      .array(
        fc.oneof(
          fc.constantFrom('const ', 'await ', 'connect(', "'", '"', '`', '${', '}', '//', '/*', '*/', '\\', '\n', ' ', '42', 'pad.on', '(', ')'),
          fc.string({ maxLength: 6 }),
        ),
        { maxLength: 30 },
      )
      .map((parts) => parts.join(''));
    fc.assert(
      fc.property(fc.oneof(fc.string(), fc.string({ unit: 'grapheme' }), codeLike), (source) => {
        const tokens = tokenise(source);
        expect(tokens.map((t) => t.text).join('')).toBe(source);
        for (const token of tokens) expect(token.text.length).toBeGreaterThan(0);
      }),
      RUNS,
    );
  });
});

describe('site: steering the hero', () => {
  const pad = BOARD.inset + BOARD.windowRadius;
  const anyNumber = fc.oneof(fc.double(), fc.double({ min: -2, max: 2, noNaN: true }), fc.constantFrom(Number.NaN, Infinity, -Infinity, 0, -0));
  const anyTilt = fc.record({ steer: anyNumber, pitch: anyNumber });
  // Smaller than any tilt a hand or a sensor can make.
  const EDGE = 1e-9;
  // The window is inside the border, and so is the whole outline of the planchette around it.
  const inside = (p: { x: number; y: number }): boolean =>
    p.x >= pad - 1e-9 &&
    p.x <= BOARD.width - pad + 1e-9 &&
    p.y >= pad - 1e-9 &&
    p.y <= BOARD.height - pad + 1e-9 &&
    p.x - PLANCHETTE_REACH.side >= BOARD.inset - 1e-9 &&
    p.x + PLANCHETTE_REACH.side <= BOARD.width - BOARD.inset + 1e-9 &&
    p.y - PLANCHETTE_REACH.up >= BOARD.inset - 1e-9 &&
    p.y + PLANCHETTE_REACH.down <= BOARD.height - BOARD.inset + 1e-9;

  // Property 9 (site 11.4): steering keeps the window on the board.
  it('Property 9: steering keeps the window on the board', () => {
    fc.assert(
      fc.property(anyTilt, anyTilt, fc.double({ min: -50, max: 5000, noNaN: true }), (a, b, dt) => {
        const from = targetPose(a);
        const to = targetPose(b);
        for (const pose of [from, to]) {
          expect(Number.isFinite(pose.x + pose.y + pose.rotate)).toBe(true);
          expect(inside(pose)).toBe(true);
          // The phone that matches it never tilts past its limit.
          expect(Math.abs(phonePose(pose).rotate)).toBeLessThanOrEqual(PHONE_MAX_TILT_DEG);
        }
        const next = follow(from, to, dt);
        expect(inside(next)).toBe(true);
        // One step never moves away from the target, and never goes past it.
        const gapBefore = Math.hypot(to.x - from.x, to.y - from.y);
        const gapAfter = Math.hypot(to.x - next.x, to.y - next.y);
        expect(gapAfter).toBeLessThanOrEqual(gapBefore + 1e-9);
        expect((next.x - from.x) * (to.x - next.x)).toBeGreaterThanOrEqual(-1e-9);
        expect((next.y - from.y) * (to.y - next.y)).toBeGreaterThanOrEqual(-1e-9);
      }),
      RUNS,
    );
  });

  // Property 10 (site 11.1, 11.2): the pointer and the device agree on sides.
  it('Property 10: the pointer and the device agree on sides', () => {
    fc.assert(
      fc.property(
        fc.double({ min: 1, max: 8000, noNaN: true }),
        fc.double({ min: 1, max: 8000, noNaN: true }),
        fc.double({ min: 0, max: 1, noNaN: true }),
        fc.double({ min: 0, max: 1, noNaN: true }),
        fc.double({ min: -180, max: 180, noNaN: true }),
        fc.double({ min: -90, max: 90, noNaN: true }),
        fc.double({ min: -180, max: 180, noNaN: true }),
        (width, height, px, py, beta, gamma, restBeta) => {
          const pointer = tiltFromPointer(px * width, py * height, width, height);
          expect(Math.abs(pointer.steer)).toBeLessThanOrEqual(1);
          expect(Math.abs(pointer.pitch)).toBeLessThanOrEqual(1);
          // A hair either side of the exact middle may round to level, so the sides start just off it.
          if (px < 0.5 - EDGE) expect(pointer.steer).toBeLessThan(0);
          if (px > 0.5 + EDGE) expect(pointer.steer).toBeGreaterThan(0);
          // Left of the middle steers the planchette left of the middle, and the same for right.
          if (Math.abs(pointer.steer) > EDGE) {
            expect(Math.sign(targetPose(pointer).x - BOARD.width / 2)).toBe(Math.sign(pointer.steer));
          }

          const device = tiltFromDevice(beta, gamma, restBeta);
          expect(Math.abs(device.steer)).toBeLessThanOrEqual(1);
          expect(Math.abs(device.pitch)).toBeLessThanOrEqual(1);
          if (Math.abs(gamma) > EDGE) {
            expect(Math.sign(device.steer)).toBe(Math.sign(gamma));
            expect(Math.sign(targetPose(device).x - BOARD.width / 2)).toBe(Math.sign(gamma));
          } else {
            expect(Math.abs(device.steer)).toBeLessThanOrEqual(EDGE);
          }
        },
      ),
      RUNS,
    );
  });

  // Property 11 (site 11.5): the read-out only grows by letters rested on.
  it('Property 11: the read-out only grows by letters rested on', () => {
    const frame = fc.record({
      letter: fc.oneof(fc.constant(null), fc.constantFrom('A', 'B', 'C')),
      dt: fc.oneof(fc.double({ min: 0, max: 400, noNaN: true }), fc.constantFrom(Number.NaN, -5, 16, DWELL_MS)),
    });
    fc.assert(
      fc.property(fc.array(frame, { maxLength: 80 }), (frames) => {
        let state = NO_DWELL;
        // The model: how long the same letter has been under the window, and whether this rest was written.
        let held = 0;
        let last: string | null = null;
        let written = false;
        let expected = '';
        for (const { letter, dt } of frames) {
          const before = state.text;
          state = dwell(state, letter, dt);
          if (letter !== last) {
            last = letter;
            held = 0;
            written = false;
          } else {
            held += dt > 0 && Number.isFinite(dt) ? dt : 0;
            if (letter !== null && !written && held >= DWELL_MS) {
              written = true;
              expected = (expected + letter).slice(-READOUT_LENGTH);
            }
          }
          expect(state.text).toBe(expected);
          expect(state.text.length).toBeLessThanOrEqual(READOUT_LENGTH);
          // It grows by one letter at most, and only by the letter under the window.
          if (state.text !== before) expect(state.text).toBe((before + String(letter)).slice(-READOUT_LENGTH));
        }
      }),
      RUNS,
    );
  });
});
