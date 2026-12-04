// The hero's motion, worked out as plain data: where the planchette is at each
// moment of the loop, how the phone tilts to match, and the CSS keyframe text
// that plays it. Pure, no DOM. See .kiro/specs/site/design.md, "Timeline".

import { BOARD, HOME, glyphFor, type Point } from './board';

export interface Pose extends Point {
  rotate: number;
}

export interface Stop extends Pose {
  /** 0..1, strictly increasing along the timeline. */
  at: number;
  /** Index of the letter this stop arrives on, else null. */
  letter: number | null;
  /** How the planchette travels from this stop to the next. */
  ease: 'glide' | 'hold';
}

export interface Timeline {
  durationMs: number;
  stops: readonly Stop[];
  /** arrivals[i] is the `at` of the stop that lands on letter i. */
  arrivals: readonly number[];
  /** The board letters of the word, upper case, in order. */
  letters: string;
}

/** design.md, Voice: what the kit says when a phone connects. */
export const BOARD_WORD = 'IT MOVES';

export const PHONE_MAX_TILT_DEG = 16;
/** How far, in px, the phone rises or sinks as the planchette moves up or down the board. */
const PHONE_MAX_LIFT = 8;

const HOME_HOLD_MS = 800;
const GLIDE_MS = 800;
const LETTER_HOLD_MS = 450;
/** The last letter is held longer, so the whole word can be read. */
const LAST_HOLD_MS = 1500;
const DIP_MS = 260;
/** How far the planchette backs off a letter before it lands on it a second time. */
const DIP_PX = 18;

// The value of --ease in kit/styles/tokens.css. Keyframes cannot read the
// variable in every browser, so it is mirrored here and nowhere else.
const EASE = 'cubic-bezier(.2, .8, .2, 1)';

interface TimedPose extends Pose {
  ms: number;
  letter: number | null;
}

const samePose = (a: Pose, b: Pose): boolean => a.x === b.x && a.y === b.y && a.rotate === b.rotate;

/**
 * The loop that spells `word`. Characters that are not letters on the board
 * are ignored. Never throws.
 */
export function spell(word: string): Timeline {
  const glyphs = [...word].flatMap((char) => {
    const glyph = glyphFor(char);
    return glyph ? [glyph] : [];
  });

  let ms = 0;
  const timed: TimedPose[] = [{ ...HOME, ms, letter: null }];
  ms += HOME_HOLD_MS;
  timed.push({ ...HOME, ms, letter: null });

  glyphs.forEach((glyph, i) => {
    const pose: Pose = { x: glyph.x, y: glyph.y, rotate: glyph.rotate };
    if (i > 0 && glyphs[i - 1]?.char === glyph.char) {
      ms += DIP_MS;
      timed.push({ ...pose, y: pose.y + DIP_PX, ms, letter: null });
      ms += DIP_MS;
    } else {
      ms += GLIDE_MS;
    }
    timed.push({ ...pose, ms, letter: i });
    ms += i === glyphs.length - 1 ? LAST_HOLD_MS : LETTER_HOLD_MS;
    timed.push({ ...pose, ms, letter: null });
  });

  if (glyphs.length > 0) {
    ms += GLIDE_MS;
    timed.push({ ...HOME, ms, letter: null });
  }

  const total = ms;
  const stops: Stop[] = timed.map((pose, i) => {
    const next = timed[i + 1];
    return {
      x: pose.x,
      y: pose.y,
      rotate: pose.rotate,
      at: i === timed.length - 1 ? 1 : pose.ms / total,
      letter: pose.letter,
      ease: next && !samePose(pose, next) ? 'glide' : 'hold',
    };
  });

  const arrivals: number[] = [];
  for (const stop of stops) {
    if (stop.letter !== null) arrivals[stop.letter] = stop.at;
  }

  return { durationMs: total, stops, arrivals, letters: glyphs.map((g) => g.char).join('') };
}

/** The still version: the planchette at rest on the last letter, or at home when there is none. */
export function restPose(timeline: Timeline): Pose {
  const last = timeline.arrivals.length - 1;
  const stop = timeline.stops.find((s) => s.letter === last);
  return stop ? { x: stop.x, y: stop.y, rotate: stop.rotate } : { ...HOME };
}

const clamp = (n: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, n));

/**
 * How the phone sits for a planchette at `pose`. `steer` uses the kit's sign:
 * plus is right. NaN counts as the centre.
 */
export function phonePose(pose: Point): { steer: number; rotate: number; lift: number } {
  const halfW = BOARD.width / 2;
  const halfH = BOARD.height / 2;
  const steer = clamp((pose.x - halfW) / halfW, -1, 1) || 0;
  const pitch = clamp((pose.y - halfH) / halfH, -1, 1) || 0;
  return { steer, rotate: steer * PHONE_MAX_TILT_DEG, lift: pitch * PHONE_MAX_LIFT };
}

export interface Frame {
  /** 0..1. */
  at: number;
  transform?: string;
  opacity?: number;
  /** Timing for the stretch from this frame to the next. */
  ease?: 'glide' | 'hold';
}

const pct = (at: number): string => `${(clamp(at, 0, 1) * 100).toFixed(3)}%`;
const num = (n: number): string => String(Math.round(n * 100) / 100);

/** One @keyframes rule. A frame can set transform and opacity, and nothing else. */
export function keyframesCss(name: string, frames: readonly Frame[]): string {
  const body = frames.map((frame) => {
    const decls: string[] = [];
    if (frame.transform !== undefined) decls.push(`transform: ${frame.transform};`);
    if (frame.opacity !== undefined) decls.push(`opacity: ${num(frame.opacity)};`);
    if (frame.ease !== undefined) {
      decls.push(`animation-timing-function: ${frame.ease === 'glide' ? EASE : 'linear'};`);
    }
    return `  ${pct(frame.at)} { ${decls.join(' ')} }`;
  });
  return `@keyframes ${name} {\n${body.join('\n')}\n}`;
}

/** Where the phone's centre sits in the picture (SVG units), and where the board's corner sits. */
export const SCENE = {
  width: 640,
  height: 560,
  board: { x: 40, y: 24, tiltDeg: -2 },
  phone: { x: 552, y: 452, scale: 0.85 },
  candle: { x: 92, y: 452 },
} as const;

export const planchetteTransform = (pose: Pose): string =>
  `translate(${num(pose.x)}px, ${num(pose.y)}px) rotate(${num(pose.rotate)}deg)`;

export const phoneTransform = (pose: Point): string => {
  const { rotate, lift } = phonePose(pose);
  return `translate(${num(SCENE.phone.x)}px, ${num(SCENE.phone.y + lift)}px) rotate(${num(rotate)}deg)`;
};

const LETTER_DIM = 0.22;
/** Read-out letters stay lit until this point of the loop, then dim together. */
const READOUT_CLEAR_AT = 0.97;

/**
 * The whole animation sheet for a timeline. Everything sits inside the
 * no-preference media query, so with reduced motion nothing here applies and
 * the picture keeps the still pose set in its markup.
 */
export function seanceCss(timeline: Timeline): string {
  const duration = `${Math.round(timeline.durationMs)}ms`;
  const rules: string[] = [];

  rules.push(
    keyframesCss(
      'seance-glide',
      timeline.stops.map((s) => ({ at: s.at, transform: planchetteTransform(s), ease: s.ease })),
    ),
    keyframesCss(
      'seance-tilt',
      timeline.stops.map((s) => ({ at: s.at, transform: phoneTransform(s), ease: s.ease })),
    ),
    `.seance .planchette { animation: seance-glide ${duration} linear infinite; }`,
    `.seance .phone { animation: seance-tilt ${duration} linear infinite; }`,
  );

  timeline.arrivals.forEach((arrival, i) => {
    // Light up just as the planchette lands; clear with the others near the end.
    const on = Math.min(arrival, READOUT_CLEAR_AT - 0.002);
    const before = Math.max(0, on - 0.012);
    rules.push(
      keyframesCss(`seance-letter-${i}`, [
        { at: 0, opacity: LETTER_DIM },
        { at: before, opacity: LETTER_DIM },
        { at: on, opacity: 1 },
        { at: READOUT_CLEAR_AT, opacity: 1 },
        { at: 1, opacity: LETTER_DIM },
      ]),
      `.seance .readout [data-letter="${i}"] { animation: seance-letter-${i} ${duration} linear infinite; }`,
    );
  });

  rules.push('.seance.is-paused * { animation-play-state: paused; }');

  const indented = rules.join('\n').replace(/^/gm, '  ');
  return `@media (prefers-reduced-motion: no-preference) {\n${indented}\n}\n`;
}
