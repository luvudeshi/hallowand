// The canvas palette. These nine values mirror kit/styles/tokens.css, which is
// the only place Planchette's colours are defined. Every other colour in the
// view is a mix of two of them, or one of them with an opacity.

export const TOKENS = {
  ink: '#0d0a12',
  ink2: '#17121f',
  ink3: '#241b30',
  bone: '#efe6d5',
  boneDim: '#a89f92',
  ember: '#ff7a1a',
  emberDeep: '#b3420a',
  spectral: '#7dffc8',
  blood: '#d7263d',
} as const;

export type TokenName = keyof typeof TOKENS;

// Canvas text cannot read CSS variables, so the font stacks are mirrored too.
export const FONTS = {
  display: "'Fraunces Variable', Georgia, serif",
  ui: "'IBM Plex Sans', system-ui, sans-serif",
  mono: "'IBM Plex Mono', ui-monospace, monospace",
} as const;

function channel(value: number): number {
  if (Number.isNaN(value)) return 0;
  return Math.max(0, Math.min(255, Math.round(value)));
}

function unit(value: number): number {
  if (Number.isNaN(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

/** '#rrggbb' to [r, g, b]. Anything unreadable becomes ink. */
export function rgbOf(hex: string): [number, number, number] {
  const match = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (!match) return [13, 10, 18];
  return [parseInt(match[1] ?? '0', 16), parseInt(match[2] ?? '0', 16), parseInt(match[3] ?? '0', 16)];
}

function hexOf(r: number, g: number, b: number): string {
  const part = (v: number): string => channel(v).toString(16).padStart(2, '0');
  return `#${part(r)}${part(g)}${part(b)}`;
}

/** A colour `t` of the way from `a` to `b`. `t` is clamped to 0..1. */
export function mix(a: string, b: string, t: number): string {
  const k = unit(t);
  const [ar, ag, ab] = rgbOf(a);
  const [br, bg, bb] = rgbOf(b);
  return hexOf(ar + (br - ar) * k, ag + (bg - ag) * k, ab + (bb - ab) * k);
}

/** The colour with an opacity, as a CSS `rgba()` string. */
export function alpha(hex: string, a: number): string {
  const [r, g, b] = rgbOf(hex);
  return `rgba(${r}, ${g}, ${b}, ${Math.round(unit(a) * 1000) / 1000})`;
}

// Tints used all over the scene, each mixed from tokens.
export const TINTS = {
  skyTop: TOKENS.ink,
  skyMid: mix(TOKENS.ink2, TOKENS.ink3, 0.7),
  skyLow: mix(TOKENS.ink3, TOKENS.emberDeep, 0.34),
  fog: mix(TOKENS.ink3, TOKENS.boneDim, 0.3),
  moon: mix(TOKENS.bone, TOKENS.ember, 0.3),
  moonShade: mix(TOKENS.ember, TOKENS.emberDeep, 0.5),
  road: mix(TOKENS.ink2, TOKENS.ink3, 0.75),
  roadAlt: mix(TOKENS.ink3, TOKENS.boneDim, 0.06),
  verge: mix(TOKENS.ink, TOKENS.ink3, 0.6),
  vergeAlt: mix(TOKENS.ink, TOKENS.ink3, 0.85),
  flame: mix(TOKENS.ember, TOKENS.bone, 0.5),
  wood: mix(TOKENS.ink3, TOKENS.emberDeep, 0.38),
  woodDark: mix(TOKENS.ink2, TOKENS.emberDeep, 0.18),
  stone: mix(TOKENS.ink3, TOKENS.boneDim, 0.55),
  stoneDark: mix(TOKENS.ink3, TOKENS.boneDim, 0.25),
  iron: mix(TOKENS.ink, TOKENS.ink3, 0.5),
  cloth: mix(TOKENS.ink2, TOKENS.blood, 0.45),
  pumpkin: mix(TOKENS.ember, TOKENS.emberDeep, 0.35),
  pumpkinDark: mix(TOKENS.emberDeep, TOKENS.ink, 0.35),
  straw: mix(TOKENS.boneDim, TOKENS.ember, 0.35),
  moss: mix(TOKENS.ink3, TOKENS.spectral, 0.18),
} as const;
