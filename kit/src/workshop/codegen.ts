// Writes the TypeScript for a design: connect() with its layout, and one short handler per
// chosen motion and button. Pure: no DOM. What it writes is what the Workshop runs.
// Spec: .kiro/specs/kit-workshop/ (requirement 6; properties 2 and 3).

import type { DisplayPatch, DisplaySpec, PadLayout, ZoneSpec } from '../types';
import { COPY } from './copy';
import { toLayout, type Design } from './model';

/** The name apps import the kit by. One place to change when the alias is renamed. */
export const KIT_IMPORT = 'hallowand';

export interface CodeOptions {
  kitImport?: string;
}

/** A single-quoted TypeScript string that reads back as exactly `text`. */
export function quote(text: string): string {
  const body = [...text]
    .map((ch) => {
      if (ch === '\\') return '\\\\';
      if (ch === "'") return "\\'";
      const code = ch.codePointAt(0) ?? 0;
      if (code < 32 || code === 0x2028 || code === 0x2029 || (code >= 127 && code < 160)) {
        return `\\u${code.toString(16).padStart(4, '0')}`;
      }
      return ch;
    })
    .join('');
  return `'${body}'`;
}

function zoneLine(zone: ZoneSpec): string {
  return `{ id: ${quote(zone.id)}, label: ${quote(zone.label)}, area: ${quote(zone.area)}, mode: ${quote(zone.mode)} }`;
}

function displayLine(spec: DisplaySpec): string {
  const label = spec.label === undefined ? '' : `, label: ${quote(spec.label)}`;
  return `{ id: ${quote(spec.id)}, kind: ${quote(spec.kind)}${label} }`;
}

/** The layout as a TypeScript object literal. `indent` is the indent of its closing brace. */
export function layoutLiteral(layout: PadLayout, indent = ''): string {
  const i1 = `${indent}  `;
  const i2 = `${indent}    `;
  const lines = ['{', `${i1}orientation: ${quote(layout.orientation)},`];
  lines.push(`${i1}gestures: [${layout.gestures.map(quote).join(', ')}],`);
  if (layout.title !== undefined) lines.push(`${i1}title: ${quote(layout.title)},`);
  if (layout.theme !== undefined) lines.push(`${i1}theme: ${quote(layout.theme)},`);
  if (layout.zones.length === 0) lines.push(`${i1}zones: [],`);
  else lines.push(`${i1}zones: [`, ...layout.zones.map((z) => `${i2}${zoneLine(z)},`), `${i1}],`);
  if (layout.display !== undefined) {
    if (layout.display.length === 0) lines.push(`${i1}display: [],`);
    else lines.push(`${i1}display: [`, ...layout.display.map((d) => `${i2}${displayLine(d)},`), `${i1}],`);
  }
  lines.push(`${indent}}`);
  return lines.join('\n');
}

const LAYOUT_START = '\n  layout: ';

/** The layout literal inside code from writeCode(), as text, or null. For tests and checks. */
export function readLayoutLiteral(code: string): string | null {
  const at = code.indexOf(LAYOUT_START);
  if (at === -1) return null;
  const start = at + LAYOUT_START.length;
  let depth = 0;
  let inString = false;
  for (let i = start; i < code.length; i++) {
    const ch = code[i];
    if (inString) {
      if (ch === '\\') i++;
      else if (ch === "'") inString = false;
      continue;
    }
    if (ch === "'") inString = true;
    else if (ch === '{' || ch === '[') depth++;
    else if (ch === '}' || ch === ']') {
      depth--;
      if (depth === 0) return code.slice(start, i + 1);
    }
  }
  return null;
}

/**
 * Samples for the presets' text read-outs, by id, so each box shows something of its own.
 * Short, so they fit the boxes of the preview phone. Any other text read-out gets "Go".
 */
export const TEXT_SAMPLES: ReadonlyMap<string, string> = new Map([
  ['place', '1st'],
  ['lap', '1/3'],
  ['speed', '88 km/h'],
  ['status', 'Tilt to steer.'],
  ['slide', '2'], // the remote's big box fits two digits at most
  ['timer', '4:20'],
]);

/** A value a read-out of this kind can show. The preview phone, the code and the starter all use it. */
export function sampleValue(kind: DisplaySpec['kind'], id = ''): string | number {
  switch (kind) {
    case 'number':
      return 42;
    case 'meter':
      return 0.5;
    case 'image':
      return '';
    case 'notes':
      return 'Notes for this moment.';
    case 'text':
    default:
      return TEXT_SAMPLES.get(id) ?? 'Go'; // short, so the big top read-out on a phone shows it whole
  }
}

/** The example display() values for a design, one per read-out. */
export function sampleDisplay(design: Design): DisplayPatch {
  return Object.fromEntries(design.display.map((spec) => [spec.id, sampleValue(spec.kind, spec.id)]));
}

/**
 * What the preview phone shows: the samples, with `picture` (a data URL) in each picture
 * read-out, so none shows a label with no value. The code keeps '' there, with a note.
 */
export function previewDisplay(design: Design, picture: string): DisplayPatch {
  const out = sampleDisplay(design);
  for (const spec of design.display) if (spec.kind === 'image') out[spec.id] = picture;
  return out;
}

/** A key that needs no quotes stays bare. */
function key(id: string): string {
  return /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(id) ? id : quote(id);
}

/** Code points that end a line comment: LF, CR, LINE SEPARATOR, PARAGRAPH SEPARATOR. */
const LINE_BREAKS: readonly number[] = [0x0a, 0x0d, 0x2028, 0x2029];

function zoneHandlers(zones: readonly ZoneSpec[]): string[] {
  const lines = ["pad.on('zone', ({ id, phase }) => {"];
  for (const zone of zones) {
    // A line comment ends at any line break, so none may get into the name.
    const name = [...zone.label].map((ch) => (LINE_BREAKS.includes(ch.codePointAt(0) ?? 0) ? ' ' : ch)).join('');
    if (zone.mode === 'hold') {
      lines.push(`  if (id === ${quote(zone.id)} && phase === 'down') {`, `    // ${name}: pressed`, '  }');
      lines.push(`  if (id === ${quote(zone.id)} && phase === 'up') {`, `    // ${name}: let go`, '  }');
    } else {
      lines.push(`  if (id === ${quote(zone.id)} && phase === 'tap') {`, `    // ${name}: tapped`, '  }');
    }
  }
  lines.push('});');
  return lines;
}

/**
 * A script body that is safe inside <script>. Quoted labels may hold "</script" or "<!--",
 * which would end or confuse the tag. In a JS string "<\/" reads as "</" and "<\!" as "<!".
 * The starter page and the shown code both go through it.
 */
export function safeScript(js: string): string {
  return js.replace(/<\/(script)/gi, '<\\/$1').replace(/<!--/g, '<\\!--');
}

/** The whole file for a design. People paste it inside a script tag, so it is made safe there. */
export function writeCode(design: Design, options: CodeOptions = {}): string {
  const layout = toLayout(design);
  const from = options.kitImport ?? KIT_IMPORT;
  const out: string[] = [
    `import { connect } from ${quote(from)};`,
    '',
    '// Shows the QR code. Resolves when a phone joins.',
    'const pad = await connect({',
    `  app: ${quote(design.app)},`,
    `  layout: ${layoutLiteral(layout, '  ')},`,
    '});',
  ];

  if (layout.gestures.includes('tilt')) {
    out.push('', "pad.on('tilt', ({ steer, pitch }) => {", '  // steer and pitch run from -1 to 1. Steer right is +.', '});');
  }
  if (layout.gestures.includes('point')) {
    out.push('', "pad.on('point', ({ x, y, onScreen }) => {", '  // x and y run from 0 to 1, from the top-left of the screen.', '});');
  }
  if (layout.gestures.includes('shake')) {
    out.push('', "pad.on('shake', ({ strength }) => {", '  // strength runs from 0 to 1.', '});');
  }
  if (layout.zones.length > 0) out.push('', ...zoneHandlers(layout.zones));
  if (layout.display !== undefined && layout.display.length > 0) {
    out.push('', '// Update what the phone shows. Send only what changed.', 'pad.display({');
    for (const spec of layout.display) {
      const value = sampleValue(spec.kind, spec.id);
      const note = spec.kind === 'image' ? ' // a picture, as a data URL' : '';
      out.push(`  ${key(spec.id)}: ${typeof value === 'number' ? String(value) : quote(value)},${note}`);
    }
    out.push('});');
  }
  return safeScript(`${out.join('\n')}\n`);
}

/** Who the code is for: any HTML page, or a page inside this repo. */
export type CodeForm = 'any' | 'repo';

export interface ShownCode {
  code: string;
  /** The label above the code. */
  file: string;
  /** Where the code goes, one step a line. */
  where: readonly string[];
}

/**
 * The code tab's content for a form. "Any page" imports the hosted kit from `kitUrl`;
 * the code is already plain JavaScript, so it runs inside <script type="module">.
 * "This repo" keeps the repo's alias, label and steps.
 */
export function codeForm(form: CodeForm, design: Design, kitUrl: string): ShownCode {
  if (form === 'any') return { code: writeCode(design, { kitImport: kitUrl }), file: 'your-page.html', where: COPY.whereAny };
  return { code: writeCode(design), file: 'main.ts', where: COPY.where };
}
