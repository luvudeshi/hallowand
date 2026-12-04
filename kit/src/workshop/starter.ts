// Writes the starter page: one HTML file with the design, the hosted kit and a small scene
// (a wisp that follows the phone, flashes on shake, and a lamp per button). Plain JavaScript,
// no build step. Pure: no DOM.
// Spec: .kiro/specs/kit-workshop/ (requirement 10; property 6).

import type { PadLayout } from '../types';
import { layoutLiteral, quote, sampleDisplay } from './codegen';
import { slugFor, toLayout, type Design } from './model';

/** Where the hosted kit lives on a site, from the site root. */
export const HOSTED_PATH = '/kit/hallowand.js';

/** Where the source entry lives. In development there is no built /kit/hallowand.js. */
export const SOURCE_PATH = '/kit/src/standalone.ts';

/**
 * The kit's address on the site this page came from. The one place it is worked out:
 * the starter page and the "Any page" code both import from it.
 */
export function kitModuleUrl(origin: string, dev: boolean): string {
  return origin.replace(/\/+$/, '') + (dev ? SOURCE_PATH : HOSTED_PATH);
}

/** The file name for a design's starter page, like "last-ride-starter.html". */
export function starterName(design: Design): string {
  return `${slugFor(design.app, [], 'my-app')}-starter.html`;
}

/** Text that is safe between HTML tags. */
export function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/**
 * A script body that is safe inside <script>. Quoted labels may hold "</script" or "<!--",
 * which would end or confuse the tag. In a JS string "<\/" reads as "</" and "<\!" as "<!".
 */
export function safeScript(js: string): string {
  return js.replace(/<\/(script)/gi, '<\\/$1').replace(/<!--/g, '<\\!--');
}

function motionHandlers(layout: PadLayout): string[] {
  const out: string[] = [];
  if (layout.gestures.includes('tilt')) {
    out.push(
      '',
      '// Tilt steers the wisp. steer and pitch run from -1 to 1. They stream, so they skip the text line.',
      "pad.on('tilt', ({ steer, pitch }) => {",
      '  moveWisp(0.5 + steer / 2, 0.5 - pitch / 2);',
      '});',
    );
  }
  if (layout.gestures.includes('point')) {
    out.push(
      '',
      '// Point puts the wisp where the phone aims. x and y run from 0 to 1.',
      "pad.on('point', ({ x, y }) => {",
      '  moveWisp(x, y);',
      '});',
    );
  }
  if (layout.gestures.includes('shake')) {
    out.push(
      '',
      '// A shake makes the wisp flare.',
      "pad.on('shake', ({ strength }) => {",
      "  wisp.classList.remove('flare');",
      '  void wisp.offsetWidth; // restart the animation',
      "  wisp.classList.add('flare');",
      "  show(`shake  strength ${strength.toFixed(2)}`);",
      '});',
    );
  }
  return out;
}

/** The script inside the starter page. */
export function starterScript(design: Design, moduleUrl: string): string {
  const layout = toLayout(design);
  const lines = [
    `import { connect } from ${quote(moduleUrl)};`,
    '',
    '// Your controller. Change it here, or design a new one in the Workshop.',
    `const layout = ${layoutLiteral(layout)};`,
    '',
    "const wisp = document.querySelector('.wisp');",
    "const last = document.querySelector('.last');",
    '',
    '// One lamp per button, in the order of the layout.',
    'const lamps = new Map();',
    'for (const zone of layout.zones) {',
    "  const lamp = document.createElement('li');",
    '  lamp.textContent = zone.label;',
    "  document.querySelector('.lamps').append(lamp);",
    '  lamps.set(zone.id, lamp);',
    '}',
    '',
    '// x and y run from 0 to 1 across the scene.',
    'function moveWisp(x, y) {',
    '  wisp.style.transform = `translate(${(x - 0.5) * 70}vw, ${(y - 0.5) * 60}vh)`;',
    '}',
    '',
    'function show(text) {',
    '  last.textContent = text;',
    '}',
    '',
    '// Shows the QR code. Resolves when a phone, or the ghost phone, joins.',
    `const pad = await connect({ app: ${quote(design.app)}, layout });`,
    "show('A phone is here. Move it.');",
    ...motionHandlers(layout),
  ];
  if (layout.zones.length > 0) {
    lines.push(
      '',
      '// Buttons light their lamp. Hold buttons stay lit until let go.',
      "pad.on('zone', ({ id, phase }) => {",
      '  const lamp = lamps.get(id);',
      "  if (phase === 'down') lamp.classList.add('lit');",
      "  if (phase === 'up') lamp.classList.remove('lit');",
      "  if (phase === 'tap') {",
      "    lamp.classList.add('lit');",
      "    setTimeout(() => lamp.classList.remove('lit'), 300);",
      '  }',
      "  show(`${id}  ${phase}`);",
      '});',
    );
  }
  const display = sampleDisplay(design);
  if (Object.keys(display).length > 0) {
    lines.push('', '// Send values to the phone screen. Send only what changed.', `pad.display(${JSON.stringify(display)});`);
  }
  return safeScript(`${lines.join('\n')}\n`);
}

const STYLE = `
:root { color-scheme: dark; }
* { box-sizing: border-box; }
body {
  margin: 0;
  min-height: 100vh;
  background: radial-gradient(circle at 50% 40%, var(--ink-2, #17121f), var(--ink, #0d0a12) 70%);
  color: var(--bone, #efe6d5);
  font: 18px/1.4 var(--font-ui, system-ui, sans-serif);
}
.scene { position: relative; display: grid; place-items: center; min-height: 100vh; overflow: hidden; }
.wisp {
  width: 96px; height: 96px; border-radius: 50%;
  background: radial-gradient(circle, var(--bone, #efe6d5), var(--accent) 35%, transparent 70%);
  transition: transform 120ms linear;
}
.wisp.flare { animation: flare 500ms ease-out; }
@keyframes flare { 40% { opacity: 1; scale: 2.2; } 100% { opacity: 1; scale: 1; } }
.last {
  position: absolute; top: 24px; left: 0; right: 0; margin: 0; text-align: center;
  color: var(--bone-dim, #a89f92); font: 18px var(--font-mono, ui-monospace, monospace);
}
.lamps {
  position: absolute; bottom: 32px; left: 0; right: 0; margin: 0; padding: 0;
  display: flex; justify-content: center; gap: 12px; list-style: none;
}
.lamps li {
  padding: 8px 16px; border: 1px solid var(--ink-3, #241b30); border-radius: 999px;
  background: var(--ink, #0d0a12); color: var(--bone-dim, #a89f92);
}
.lamps li.lit { border-color: var(--accent); color: var(--ink, #0d0a12); background: var(--accent); }
@media (prefers-reduced-motion: reduce) {
  .wisp { transition: none; }
  .wisp.flare { animation: none; outline: 4px solid var(--accent); }
}
`;

/** The whole starter page. `moduleUrl` is the hosted kit, such as https://<site>/kit/hallowand.js. */
export function writeStarter(design: Design, moduleUrl: string): string {
  const accent = design.theme === 'spectral' ? 'var(--spectral, #7dffc8)' : 'var(--ember, #ff7a1a)';
  return [
    '<!doctype html>',
    '<html lang="en">',
    '<head>',
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    `<title>${escapeHtml(design.app)}</title>`,
    '<!-- Made in the Hallowand workshop. Open this file in Chrome, then scan the code with a phone. -->',
    `<style>${STYLE.replace(':root { color-scheme: dark; }', `:root { color-scheme: dark; --accent: ${accent}; }`)}</style>`,
    '</head>',
    '<body>',
    '<main class="scene">',
    '  <p class="last">Waiting for a phone.</p>',
    '  <div class="wisp"></div>',
    '  <ul class="lamps"></ul>',
    '</main>',
    '<script type="module">',
    starterScript(design, moduleUrl).trimEnd(),
    '</script>',
    '</body>',
    '</html>',
    '',
  ].join('\n');
}
