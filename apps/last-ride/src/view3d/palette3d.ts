// The 3D world's palette. These nine values mirror kit/styles/tokens.css, which
// is the only place Planchette's colours are defined. Every other colour in the
// world is a mix of two of them. Colours are 0xRRGGBB numbers, the form three takes.

export const TOKENS3 = {
  ink: 0x0d0a12,
  ink2: 0x17121f,
  ink3: 0x241b30,
  bone: 0xefe6d5,
  boneDim: 0xa89f92,
  ember: 0xff7a1a,
  emberDeep: 0xb3420a,
  spectral: 0x7dffc8,
  blood: 0xd7263d,
} as const;

function unit(value: number): number {
  return Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0;
}

/** A colour `t` of the way from `a` to `b`, in sRGB numbers. `t` is clamped to 0..1. */
export function mix3(a: number, b: number, t: number): number {
  const k = unit(t);
  const ar = (a >> 16) & 255;
  const ag = (a >> 8) & 255;
  const ab = a & 255;
  const r = Math.round(ar + (((b >> 16) & 255) - ar) * k);
  const g = Math.round(ag + (((b >> 8) & 255) - ag) * k);
  const bl = Math.round(ab + ((b & 255) - ab) * k);
  return (r << 16) | (g << 8) | bl;
}

/** '#rrggbb' for canvas textures. */
export function css3(colour: number): string {
  return `#${(colour & 0xffffff).toString(16).padStart(6, '0')}`;
}

/** 'rgba(r, g, b, a)' for canvas textures. */
export function rgba3(colour: number, opacity: number): string {
  return `rgba(${(colour >> 16) & 255}, ${(colour >> 8) & 255}, ${colour & 255}, ${Math.round(unit(opacity) * 1000) / 1000})`;
}

const T = TOKENS3;

// Tints used all over the scene, each mixed from tokens.
export const TINTS3 = {
  skyTop: mix3(T.ink, T.ink2, 0.5),
  skyMid: mix3(T.ink2, T.ink3, 0.9),
  skyLow: mix3(T.ink3, T.emberDeep, 0.42),
  fog: mix3(mix3(T.ink3, T.emberDeep, 0.2), T.boneDim, 0.12),
  moon: mix3(T.bone, T.ember, 0.34),
  moonShade: mix3(T.ember, T.emberDeep, 0.5),
  moonLight: mix3(T.bone, T.ember, 0.22),
  skyLight: mix3(T.ink3, T.spectral, 0.22),
  groundLight: mix3(T.ink3, T.emberDeep, 0.5),
  lantern: mix3(T.ember, T.bone, 0.35),
  asphalt: mix3(T.ink3, T.boneDim, 0.2),
  asphaltDark: mix3(T.ink2, T.ink3, 0.6),
  line: mix3(T.bone, T.boneDim, 0.3),
  kerbLight: mix3(T.bone, T.boneDim, 0.2),
  kerbDark: mix3(T.emberDeep, T.blood, 0.25),
  kerbPlain: mix3(T.ink3, T.boneDim, 0.3),
  shoulder: mix3(T.ink3, T.emberDeep, 0.22),
  verge: mix3(mix3(T.ink2, T.ink3, 0.7), T.spectral, 0.07),
  vergeFar: mix3(T.ink, T.ink3, 0.75),
  hills: mix3(T.ink, T.ink3, 0.55),
  forest: mix3(T.ink, T.ink2, 0.4),
  cloud: mix3(T.ink3, T.boneDim, 0.35),
  leaf: mix3(T.ember, T.emberDeep, 0.45),
  dust: mix3(T.boneDim, T.emberDeep, 0.3),
  flame: mix3(T.ember, T.bone, 0.45),
} as const;

/** One colour grading of the night: fog, light tints and tone only. The models and the road keep their colours. */
export interface Look3 {
  readonly name: string;
  readonly fog: number;
  readonly moonLight: number;
  readonly skyLight: number;
  readonly groundLight: number;
  readonly sky: number; // multiplies the sky dome
  readonly moon: number; // multiplies the moon and tints its halo
  readonly exposure: number;
}

const WHITE = 0xffffff;

/** The looks the V key steps through. The first is the one the race starts in. */
export const LOOKS3: readonly Look3[] = [
  {
    name: 'harvest moon',
    fog: TINTS3.fog,
    moonLight: TINTS3.moonLight,
    skyLight: TINTS3.skyLight,
    groundLight: TINTS3.groundLight,
    sky: WHITE,
    moon: WHITE,
    exposure: 1.25,
  },
  {
    name: 'witch light',
    fog: mix3(mix3(T.ink3, T.spectral, 0.16), T.boneDim, 0.1),
    moonLight: mix3(T.bone, T.spectral, 0.5),
    skyLight: mix3(T.ink3, T.spectral, 0.42),
    groundLight: mix3(T.ink3, T.spectral, 0.14),
    sky: mix3(T.bone, T.spectral, 0.7),
    moon: mix3(T.bone, T.spectral, 0.6),
    exposure: 1.2,
  },
  {
    name: 'blood moon',
    fog: mix3(mix3(T.ink3, T.blood, 0.24), T.boneDim, 0.08),
    moonLight: mix3(T.bone, T.blood, 0.5),
    skyLight: mix3(T.ink3, T.blood, 0.22),
    groundLight: mix3(T.ink3, T.blood, 0.4),
    sky: mix3(T.bone, T.blood, 0.6),
    moon: mix3(T.bone, T.blood, 0.62),
    exposure: 1.32,
  },
];

/** The look after `index`, going round. Safe for any number. */
export function nextLook(index: number): number {
  const i = Number.isFinite(index) ? Math.trunc(index) : 0;
  return (((i + 1) % LOOKS3.length) + LOOKS3.length) % LOOKS3.length;
}
