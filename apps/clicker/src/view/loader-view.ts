// The loader: the planchette mark inside a ring of marks that light up in order, one status
// line and a percent. The numbers come from loader.ts; this file only draws them.

import { el, planchetteMark } from './dom';
import { LOAD_MARKS, LOAD_STATUS, litMarks, loadPercent, type LoadStage } from './loader';

const SVG_NS = 'http://www.w3.org/2000/svg';
const REFRESH_MS = 90;

export interface LoaderView {
  readonly element: HTMLElement;
  /** Move to a stage. The ring keeps creeping by itself until the next one. */
  set(stage: LoadStage): void;
  /** Stop the clock. Call when the loader leaves the page. */
  stop(): void;
}

export interface LoaderOptions {
  /** Where the status line goes. The loader makes its own when none is given. */
  readonly status?: HTMLElement;
}

function ring(): { readonly node: SVGSVGElement; readonly marks: SVGElement[] } {
  const node = document.createElementNS(SVG_NS, 'svg');
  node.setAttribute('viewBox', '0 0 120 120');
  node.setAttribute('class', 'ck-loader-ring');
  node.setAttribute('aria-hidden', 'true');
  node.setAttribute('focusable', 'false');
  const marks: SVGElement[] = [];
  for (let i = 0; i < LOAD_MARKS; i++) {
    const mark = document.createElementNS(SVG_NS, 'line');
    mark.setAttribute('class', 'ck-loader-tick');
    mark.setAttribute('x1', '60');
    mark.setAttribute('y1', '5');
    mark.setAttribute('x2', '60');
    mark.setAttribute('y2', '13');
    mark.setAttribute('transform', `rotate(${(i * 360) / LOAD_MARKS} 60 60)`);
    node.append(mark);
    marks.push(mark);
  }
  return { node, marks };
}

export function createLoader(options: LoaderOptions = {}): LoaderView {
  const drawn = ring();
  const percent = el('span', { class: 'ck-loader-percent', attrs: { 'aria-hidden': 'true' } });
  const ownStatus = options.status === undefined;
  const status = options.status ?? el('p', { class: 'ck-loader-status', attrs: { role: 'status' } });
  const dial = el('div', { class: 'ck-loader-dial' }, [drawn.node, planchetteMark('ck-loader-mark')]);
  const element = el('div', { class: 'ck-loader' }, ownStatus ? [dial, status, percent] : [dial, percent]);

  let stage: LoadStage = 'reader';
  let since = performance.now();
  let timer = 0;

  function paint(): void {
    const ms = performance.now() - since;
    const lit = litMarks(stage, ms);
    drawn.marks.forEach((mark, i) => mark.classList.toggle('is-lit', i < lit));
    percent.textContent = `${loadPercent(stage, ms)}%`;
  }

  function stop(): void {
    if (timer !== 0) window.clearInterval(timer);
    timer = 0;
  }

  return {
    element,
    set(next) {
      stage = next;
      since = performance.now();
      status.textContent = LOAD_STATUS[next];
      paint();
      stop();
      if (next !== 'done') timer = window.setInterval(paint, REFRESH_MS);
    },
    stop,
  };
}
