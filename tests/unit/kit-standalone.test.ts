import { describe, expect, it } from 'vitest';
import { pairOrigin } from '../../kit/src/screen/pair-origin';
import { rebaseCssUrls } from '../../kit/src/standalone-css';

// The hosted module: where the QR points, and where its CSS finds fonts.
// Spec: .kiro/specs/kit-workshop/ (requirement 9) and the note in .kiro/specs/kit-screen/.

describe('pairOrigin', () => {
  it('a page that loads the kit from its own site keeps its own origin', () => {
    expect(pairOrigin('https://hallowand.vercel.app', 'https://hallowand.vercel.app/assets/src-abc.js')).toBe(
      'https://hallowand.vercel.app',
    );
    expect(pairOrigin('http://localhost:5173', 'http://localhost:5173/kit/src/screen/index.ts')).toBe('http://localhost:5173');
  });

  it('a page on another site points at the site the kit came from', () => {
    expect(pairOrigin('https://example.com', 'https://hallowand.vercel.app/assets/src-abc.js')).toBe(
      'https://hallowand.vercel.app',
    );
    expect(pairOrigin('http://localhost:3000', 'http://127.0.0.1:5176/assets/src-abc.js')).toBe('http://127.0.0.1:5176');
  });

  it('a file opened from disk points at the site the kit came from', () => {
    expect(pairOrigin('null', 'https://hallowand.vercel.app/assets/src-abc.js')).toBe('https://hallowand.vercel.app');
  });

  it('an odd module address keeps the page origin', () => {
    expect(pairOrigin('https://example.com', 'blob:https://example.com/1234')).toBe('https://example.com');
    expect(pairOrigin('https://example.com', 'data:text/javascript,1')).toBe('https://example.com');
    expect(pairOrigin('https://example.com', 'file:///C:/kit/index.js')).toBe('https://example.com');
    expect(pairOrigin('https://example.com', 'not a url')).toBe('https://example.com');
  });
});

describe('rebaseCssUrls', () => {
  const css = [
    '@font-face{src:url(/assets/a.woff2) format("woff2"),url("/assets/b.woff")}',
    ".x{background:url('/assets/c.png')}",
    '.y{background:url("data:image/svg+xml,%3Csvg/%3E")}',
    '.z{background:url(//cdn.example.com/d.png)}',
  ].join('\n');

  it('points root addresses at the module site and leaves the rest', () => {
    const out = rebaseCssUrls(css, 'https://hallowand.vercel.app/kit/hallowand.js');
    expect(out).toContain('url(https://hallowand.vercel.app/assets/a.woff2)');
    expect(out).toContain('url("https://hallowand.vercel.app/assets/b.woff")');
    expect(out).toContain("url('https://hallowand.vercel.app/assets/c.png')");
    expect(out).toContain('url("data:image/svg+xml,%3Csvg/%3E")');
    expect(out).toContain('url(//cdn.example.com/d.png)');
  });

  it('leaves the CSS alone when the module is not on http or https', () => {
    expect(rebaseCssUrls(css, 'file:///C:/dist/kit/hallowand.js')).toBe(css);
    expect(rebaseCssUrls(css, 'nonsense')).toBe(css);
  });
});
