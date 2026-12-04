// Puts the code sample on the page, one span per coloured token.
// Uses textContent only, so the sample's text is shown exactly as written.

import { tokenise } from './highlight';

export function mountSample(code: HTMLElement, source: string): void {
  // A Windows checkout can give the file CRLF line ends. Show plain newlines.
  const text = source.replace(/\r\n/g, '\n').replace(/\n+$/, '');
  const nodes = tokenise(text).map((token) => {
    if (token.kind === 'plain') return document.createTextNode(token.text);
    const span = document.createElement('span');
    span.className = `t-${token.kind}`;
    span.textContent = token.text;
    return span;
  });
  code.replaceChildren(...nodes);
}
