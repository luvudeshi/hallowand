// Helpers for the hosted module (standalone.ts). Pure: no DOM.
// Spec: .kiro/specs/kit-workshop/ (requirement 9).

/**
 * The build writes asset addresses in the kit's CSS from the site root, like
 * `url(/assets/font.woff2)`. On another site, or on a file opened from disk, the root is
 * the wrong place. Point them at the site the module came from instead.
 * A module that is not on http or https keeps the CSS as it is.
 */
export function rebaseCssUrls(css: string, moduleUrl: string): string {
  let origin: string;
  try {
    const url = new URL(moduleUrl);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return css;
    origin = url.origin;
  } catch {
    return css;
  }
  // Only root addresses: "url(/x)", "url('/x')", "url(\"/x\")". Not "//host" and not data URLs.
  return css.replace(/url\((['"]?)\/(?!\/)/g, (_match, quote: string) => `url(${quote}${origin}/`);
}

/** The attribute that marks the kit's one style tag, so it is added only once. */
export const STYLE_MARK = 'data-hallowand-kit';
