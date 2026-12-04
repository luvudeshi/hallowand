// The models' palette. The nine token values mirror kit/styles/tokens.css, which is
// the only place Planchette's colours are defined. Every other colour here is a mix
// of two of them. The tint names match apps/last-ride/src/view/palette.ts, so the 3D
// models keep the colours of the 2D art.

export const TOKENS = {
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

/** A colour `t` of the way from `a` to `b` (0xrrggbb numbers). `t` is clamped to 0..1. */
export function mix(a: number, b: number, t: number): number {
  const k = Number.isFinite(t) ? Math.max(0, Math.min(1, t)) : 0;
  const channel = (shift: number): number => {
    const from = (a >> shift) & 0xff;
    const to = (b >> shift) & 0xff;
    return Math.round(from + (to - from) * k) << shift;
  };
  return channel(16) | channel(8) | channel(0);
}

export const TINTS = {
  flame: mix(TOKENS.ember, TOKENS.bone, 0.5),
  wood: mix(TOKENS.ink3, TOKENS.emberDeep, 0.38),
  woodLight: mix(TOKENS.emberDeep, TOKENS.boneDim, 0.3),
  woodDark: mix(TOKENS.ink2, TOKENS.emberDeep, 0.18),
  stone: mix(TOKENS.ink3, TOKENS.boneDim, 0.55),
  stoneLight: mix(TOKENS.ink3, TOKENS.boneDim, 0.8),
  stoneDark: mix(TOKENS.ink3, TOKENS.boneDim, 0.25),
  iron: mix(TOKENS.ink, TOKENS.ink3, 0.5),
  ironLight: mix(TOKENS.ink3, TOKENS.boneDim, 0.18),
  cloth: mix(TOKENS.ink2, TOKENS.blood, 0.45),
  pumpkin: mix(TOKENS.ember, TOKENS.emberDeep, 0.35),
  pumpkinDark: mix(TOKENS.emberDeep, TOKENS.ink, 0.35),
  straw: mix(TOKENS.boneDim, TOKENS.ember, 0.35),
  strawDark: mix(TOKENS.emberDeep, TOKENS.boneDim, 0.45),
  moss: mix(TOKENS.ink3, TOKENS.spectral, 0.18),
  mossLight: mix(TOKENS.ink3, TOKENS.spectral, 0.4),
  boneShade: mix(TOKENS.bone, TOKENS.boneDim, 0.45),
  rubber: mix(TOKENS.ink, TOKENS.ink3, 0.35),
  robe: mix(TOKENS.ink, TOKENS.ink3, 0.8),
  cloak: mix(TOKENS.ink3, TOKENS.blood, 0.22),
  wrap: mix(TOKENS.bone, TOKENS.boneDim, 0.55),
  sand: mix(TOKENS.boneDim, TOKENS.ember, 0.18),
  roof: mix(TOKENS.ink2, TOKENS.ink3, 0.6),
  wall: mix(TOKENS.ink3, TOKENS.boneDim, 0.2),
} as const;

/** Each racer's own bright colour. The same picks as ACCENTS in the 2D art. */
export const ACCENTS = {
  player: TOKENS.ember,
  witch: TOKENS.spectral,
  skeleton: TOKENS.bone,
  pumpkin: TINTS.pumpkin,
  vampire: TOKENS.blood,
  mummy: TOKENS.boneDim,
  scarecrow: TINTS.straw,
  reaper: mix(TOKENS.spectral, TOKENS.ink3, 0.45),
  plain: TINTS.stoneLight,
} as const;
