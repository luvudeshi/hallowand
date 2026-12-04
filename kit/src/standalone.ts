// The hosted kit: the build writes this file to /kit/hallowand.js, so any page can write
//   import { connect } from 'https://<site>/kit/hallowand.js';
// It is the public entry (index.ts) plus the pairing screen's styles, which it adds to the
// page itself, because no one else will load them on a page outside this repo.
// Spec: .kiro/specs/kit-workshop/ (requirement 9).

import kitCss from '../styles/kit.css?inline';
import { STYLE_MARK, rebaseCssUrls } from './standalone-css';

export * from './index';

if (typeof document !== 'undefined' && !document.querySelector(`style[${STYLE_MARK}]`)) {
  const style = document.createElement('style');
  style.setAttribute(STYLE_MARK, '');
  style.textContent = rebaseCssUrls(kitCss, import.meta.url);
  document.head.append(style);
}
