// A small helper for building DOM without a framework.

export interface ElOptions {
  readonly class?: string;
  readonly text?: string;
  readonly attrs?: Readonly<Record<string, string>>;
}

type Child = Node | string;

/** Create an element with a class, text, attributes and children in one call. */
export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  options: ElOptions = {},
  children: readonly Child[] = [],
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (options.class !== undefined) node.className = options.class;
  if (options.text !== undefined) node.textContent = options.text;
  if (options.attrs !== undefined) {
    for (const [name, value] of Object.entries(options.attrs)) node.setAttribute(name, value);
  }
  for (const child of children) node.append(child);
  return node;
}

/** A key cap, such as "S" or "F", in the mono face. */
export function keyCap(label: string): HTMLElement {
  return el('kbd', { class: 'ck-key', text: label });
}

const SVG_NS = 'http://www.w3.org/2000/svg';

/**
 * The planchette mark: a rounded teardrop with a round window, drawn in code.
 * Colours come from CSS (`currentColor`), so it follows the tokens.
 */
export function planchetteMark(className: string): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 64 80');
  svg.setAttribute('class', className);
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');

  const body = document.createElementNS(SVG_NS, 'path');
  body.setAttribute('d', 'M32 77 C22 60 5 46 5 29 A27 27 0 0 1 59 29 C59 46 42 60 32 77 Z');
  body.setAttribute('fill', 'none');
  body.setAttribute('stroke', 'currentColor');
  body.setAttribute('stroke-width', '2.5');
  body.setAttribute('stroke-linejoin', 'round');

  const window = document.createElementNS(SVG_NS, 'circle');
  window.setAttribute('cx', '32');
  window.setAttribute('cy', '29');
  window.setAttribute('r', '10');
  window.setAttribute('class', 'ck-mark-window');

  svg.append(body, window);
  return svg;
}

/** True when the person has asked the system for less motion. */
export function prefersReducedMotion(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** `localStorage`, or null where the browser refuses it (private mode, blocked storage). */
export function safeLocalStorage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}
