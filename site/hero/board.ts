// The spirit board in the hero picture: its size and where each letter sits.
// Pure geometry, no DOM. See .kiro/specs/site/design.md, "Board geometry".
//
// Coordinates are board-local: (0, 0) is the board's top-left corner, x grows
// to the right and y grows down, like SVG.

export interface Point {
  x: number;
  y: number;
}

/** A letter on the board. `rotate` is in degrees, clockwise, so letters fan along the arc. */
export interface Glyph extends Point {
  char: string;
  rotate: number;
}

export const BOARD = {
  width: 560,
  height: 400,
  /** Distance from the board's edge to its drawn border. */
  inset: 14,
  /** Radius of the planchette's round window. */
  windowRadius: 19,
} as const;

/**
 * Where the board's printing of the name and the claim sits, board-local: the
 * centre of the name's baseline, its size, and roughly how far it reaches either
 * side. index.html prints both over the board (site.css places them).
 */
export const PRINT = {
  x: BOARD.width / 2,
  nameBaseline: 104,
  nameSize: 54,
  nameHalfWidth: 128,
  claimBaseline: 134,
  claimSize: 15,
} as const;

export const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

/** Where the planchette rests between words. */
export const HOME: Readonly<Point & { rotate: number }> = { x: 280, y: 306, rotate: 0 };

// Both arcs share one centre, below the board.
const ARC_CENTRE: Point = { x: BOARD.width / 2, y: 560 };

interface Arc {
  letters: string;
  radius: number;
  /** The arc runs from -spanDeg to +spanDeg, measured from straight up. */
  spanDeg: number;
}

const ARCS: readonly Arc[] = [
  { letters: LETTERS.slice(0, 13), radius: 400, spanDeg: 32 },
  { letters: LETTERS.slice(13), radius: 330, spanDeg: 38 },
];

const round = (n: number): number => Math.round(n * 100) / 100;

function arcGlyphs(arc: Arc): Glyph[] {
  const last = arc.letters.length - 1;
  return [...arc.letters].map((char, i) => {
    const deg = -arc.spanDeg + (2 * arc.spanDeg * i) / last;
    const rad = (deg * Math.PI) / 180;
    return {
      char,
      x: round(ARC_CENTRE.x + arc.radius * Math.sin(rad)),
      y: round(ARC_CENTRE.y - arc.radius * Math.cos(rad)),
      rotate: round(deg),
    };
  });
}

const GLYPHS: readonly Glyph[] = Object.freeze(ARCS.flatMap(arcGlyphs));
const BY_CHAR: ReadonlyMap<string, Glyph> = new Map(GLYPHS.map((g) => [g.char, g]));

/** The 26 letters, A to Z. */
export function boardGlyphs(): readonly Glyph[] {
  return GLYPHS;
}

const DIGITS = '1234567890';
const DIGIT_GAP = 30;
const DIGIT_BASELINE = 348;

/** The row of digits under the letters, 1 to 9 and then 0. `y` is the text baseline. */
export function boardDigits(): readonly Glyph[] {
  return [...DIGITS].map((char, i) => ({
    char,
    x: BOARD.width / 2 + (i - (DIGITS.length - 1) / 2) * DIGIT_GAP,
    y: DIGIT_BASELINE,
    rotate: 0,
  }));
}

/** The glyph for one letter, in either case. `null` when the character is not on the board. */
export function glyphFor(char: string): Glyph | null {
  if (char.length !== 1) return null;
  const code = char.charCodeAt(0);
  // a-z to A-Z by character code, so no other character can turn into a letter.
  const upper = code >= 97 && code <= 122 ? String.fromCharCode(code - 32) : char;
  return BY_CHAR.get(upper) ?? null;
}
