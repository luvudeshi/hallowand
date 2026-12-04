// The hero's motion, worked out as plain data: where the planchette is at each
// moment of the loop, how the phone tilts to match, and the CSS keyframe text
// that plays it. Also where the phone, the candle, the jack-o'-lantern and the
// bats sit. Pure, no DOM. See .kiro/specs/site/design.md, "Timeline".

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

/** The phone's body before it is scaled, centred on its own origin. */
export const PHONE = { width: 116, height: 224 } as const;

/**
 * Where things sit in the picture, in SVG units: the board's corner, the
 * phone's centre, the top of the candle and the foot of the jack-o'-lantern.
 */
export const SCENE = {
  width: 640,
  height: 624,
  board: { x: 40, y: 24, tiltDeg: -2 },
  phone: { x: 548, y: 484, scale: 1.06 },
  candle: { x: 84, y: 478 },
  pumpkin: { x: 160, y: 584 },
} as const;

const rad = (deg: number): number => (deg * Math.PI) / 180;

/** A point of the board, in the picture's units. The board is tilted about its own centre. */
export function boardToScene(point: Point): Point {
  const { x, y, tiltDeg } = SCENE.board;
  const cx = BOARD.width / 2;
  const cy = BOARD.height / 2;
  const cos = Math.cos(rad(tiltDeg));
  const sin = Math.sin(rad(tiltDeg));
  const dx = point.x - cx;
  const dy = point.y - cy;
  return { x: x + cx + dx * cos - dy * sin, y: y + cy + dx * sin + dy * cos };
}

/** The phone's place in the picture for a planchette at `pose`: centre, half size and turn. */
function phoneBox(pose: Point): { cx: number; cy: number; halfW: number; halfH: number; cos: number; sin: number } {
  const { rotate, lift } = phonePose(pose);
  return {
    cx: SCENE.phone.x,
    cy: SCENE.phone.y + lift,
    halfW: (PHONE.width / 2) * SCENE.phone.scale,
    halfH: (PHONE.height / 2) * SCENE.phone.scale,
    cos: Math.cos(rad(rotate)),
    sin: Math.sin(rad(rotate)),
  };
}

/** The four corners of the phone's body in the picture, for a planchette at `pose`. */
export function phoneCorners(pose: Point): Point[] {
  const { cx, cy, halfW, halfH, cos, sin } = phoneBox(pose);
  const signs: ReadonlyArray<readonly [number, number]> = [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ];
  return signs.map(([sx, sy]) => ({
    x: cx + sx * halfW * cos - sy * halfH * sin,
    y: cy + sx * halfW * sin + sy * halfH * cos,
  }));
}

/** How far a point of the picture is from the phone's body. 0 when the phone covers it. */
export function phoneGap(pose: Point, target: Point): number {
  const { cx, cy, halfW, halfH, cos, sin } = phoneBox(pose);
  const dx = target.x - cx;
  const dy = target.y - cy;
  // The same point, seen from the phone: turned back by the phone's own turn.
  const localX = dx * cos + dy * sin;
  const localY = -dx * sin + dy * cos;
  return Math.hypot(Math.max(0, Math.abs(localX) - halfW), Math.max(0, Math.abs(localY) - halfH));
}

export const planchetteTransform = (pose: Pose): string =>
  `translate(${num(pose.x)}px, ${num(pose.y)}px) rotate(${num(pose.rotate)}deg)`;

export const phoneTransform = (pose: Point): string => {
  const { rotate, lift } = phonePose(pose);
  return `translate(${num(SCENE.phone.x)}px, ${num(SCENE.phone.y + lift)}px) rotate(${num(rotate)}deg)`;
};

export interface Bat {
  /** Where it hangs in the still version: by the moon on the board. Picture units. */
  park: Point;
  /** 1 is about 28 units from wing tip to wing tip. */
  size: number;
  /** The way it crosses the upper right of the picture. It fades in after the first point and out before the last. */
  path: readonly Point[];
  durationMs: number;
  /** The part of its loop, 0..1, in which it crosses. The rest of the time it is out of sight. */
  from: number;
  to: number;
}

const spot = (x: number, y: number): Point => ({ x, y });
const parkAt = (x: number, y: number): Point => {
  const p = boardToScene({ x, y });
  return { x: Math.round(p.x), y: Math.round(p.y) };
};

/**
 * Three bats. Their loops have different lengths, so they come by now and
 * then and never as a formation. Parked, they sit right of the board's moon,
 * in the band between YES and NO where there is no letter.
 */
export const BATS: readonly Bat[] = [
  {
    park: parkAt(348, 44),
    size: 1,
    path: [spot(620, 176), spot(566, 118), spot(498, 82), spot(428, 44), spot(366, 16)],
    durationMs: 17000,
    from: 0.1,
    to: 0.46,
  },
  {
    park: parkAt(388, 62),
    size: 0.8,
    path: [spot(352, 18), spot(430, 54), spot(506, 46), spot(574, 92), spot(622, 146)],
    durationMs: 23000,
    from: 0.38,
    to: 0.68,
  },
  {
    park: parkAt(424, 42),
    size: 0.65,
    path: [spot(626, 64), spot(572, 38), spot(504, 54), spot(444, 28), spot(398, 12)],
    durationMs: 29000,
    from: 0.62,
    to: 0.86,
  },
];

export const batTransform = (point: Point, size: number): string =>
  `translate(${num(point.x)}px, ${num(point.y)}px) scale(${num(size)})`;

/** One bat's loop: out of sight, then across its path at an even pace, then out of sight again. */
function batFrames(bat: Bat): Frame[] {
  const last = bat.path.length - 1;
  const frames: Frame[] = bat.path.map((point, i) => ({
    at: bat.from + ((bat.to - bat.from) * i) / Math.max(1, last),
    transform: batTransform(point, bat.size),
    opacity: i === 0 || i === last ? 0 : 1,
    ease: 'hold',
  }));
  const first = bat.path[0];
  const end = bat.path[last];
  if (first && bat.from > 0) frames.unshift({ at: 0, transform: batTransform(first, bat.size), opacity: 0, ease: 'hold' });
  if (end && bat.to < 1) frames.push({ at: 1, transform: batTransform(end, bat.size), opacity: 0 });
  return frames;
}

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

  BATS.forEach((bat, i) => {
    rules.push(
      keyframesCss(`seance-bat-${i}`, batFrames(bat)),
      `.seance .bat-${i} { animation: seance-bat-${i} ${Math.round(bat.durationMs)}ms linear infinite; }`,
    );
  });

  rules.push(
    '.seance.is-paused * { animation-play-state: paused; }',
    // While the visitor steers, the loop lets go of the planchette and the phone (render.ts moves them).
    '.seance.is-live .planchette, .seance.is-live .phone { animation: none; }',
  );

  const indented = rules.join('\n').replace(/^/gm, '  ');
  return `@media (prefers-reduced-motion: no-preference) {\n${indented}\n}\n`;
}
