// Canvas code cannot use var(--token), so the design tokens are read once here.
// Colours and fonts are defined only in kit/styles/tokens.css (see .kiro/steering/design.md).

import { parseHex, type Rgb } from './color';

export interface CanvasTokens {
  readonly ink: Rgb;
  readonly bone: Rgb;
  readonly spectral: Rgb;
  readonly fontDisplay: string;
  readonly fontUi: string;
  readonly fontMono: string;
}

// A copy of the values in kit/styles/tokens.css, used only if that stylesheet
// has not loaded. Keep in step with it; do not use these anywhere else.
const FALLBACK = {
  ink: '#0d0a12',
  bone: '#efe6d5',
  spectral: '#7dffc8',
  fontDisplay: 'Georgia, serif',
  fontUi: 'system-ui, sans-serif',
  fontMono: 'ui-monospace, monospace',
} as const;

const BLACK: Rgb = { r: 0, g: 0, b: 0 };

let cached: CanvasTokens | null = null;

/** The tokens canvas drawing needs. Read from the page on first use, then cached. */
export function readTokens(root: Element = document.documentElement): CanvasTokens {
  if (cached !== null) return cached;
  const style = getComputedStyle(root);
  const read = (name: string): string => style.getPropertyValue(name).trim();
  const colour = (name: string, fallback: string): Rgb => parseHex(read(name)) ?? parseHex(fallback) ?? BLACK;
  const font = (name: string, fallback: string): string => read(name) || fallback;

  cached = {
    ink: colour('--ink', FALLBACK.ink),
    bone: colour('--bone', FALLBACK.bone),
    spectral: colour('--spectral', FALLBACK.spectral),
    fontDisplay: font('--font-display', FALLBACK.fontDisplay),
    fontUi: font('--font-ui', FALLBACK.fontUi),
    fontMono: font('--font-mono', FALLBACK.fontMono),
  };
  return cached;
}
