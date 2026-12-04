import { describe, expect, it } from 'vitest';
import { presetDesign, reduceDesign, toLayout } from '../../kit/src/workshop/model';
import { escapeHtml, safeScript, starterName, starterScript, writeStarter } from '../../kit/src/workshop/starter';

// The starter page the Workshop downloads. Spec: .kiro/specs/kit-workshop/ (requirement 10).

const KIT = 'https://hallowand.vercel.app/kit/hallowand.js';

/** Build the script as an async function body, without running it. Throws on a syntax error. */
function parseScript(script: string): void {
  const body = script.replace(/^import \{ connect \} from .*;$/m, 'const connect = null;');
  const AsyncFunction = Object.getPrototypeOf(async () => {}).constructor as new (body: string) => unknown;
  new AsyncFunction(body);
}

/** The layout object in the script, read back as a value. */
function layoutIn(script: string): unknown {
  const start = script.indexOf('const layout = ') + 'const layout = '.length;
  const end = script.indexOf(';\n\nconst wisp');
  return new Function(`return (${script.slice(start, end)});`)();
}

describe('the starter page', () => {
  it('is named after the app', () => {
    expect(starterName(presetDesign('wheel'))).toBe('last-ride-starter.html');
    expect(starterName(presetDesign('remote'))).toBe('clicker-starter.html');
    expect(starterName(reduceDesign(presetDesign('blank'), { type: 'app', name: '☕' }))).toBe('my-app-starter.html');
  });

  it('imports the hosted kit and carries the layout', () => {
    for (const preset of ['wheel', 'remote', 'blank'] as const) {
      const design = presetDesign(preset);
      const script = starterScript(design, KIT);
      expect(script.startsWith(`import { connect } from '${KIT}';`)).toBe(true);
      expect(() => parseScript(script)).not.toThrow();
      expect(layoutIn(script)).toEqual(toLayout(design));
    }
  });

  it('handles only the motions the design uses', () => {
    const wheel = starterScript(presetDesign('wheel'), KIT);
    expect(wheel).toContain("pad.on('tilt'");
    expect(wheel).toContain("pad.on('shake'");
    expect(wheel).not.toContain("pad.on('point'");
    const remote = starterScript(presetDesign('remote'), KIT);
    expect(remote).toContain("pad.on('point'");
    expect(remote).not.toContain("pad.on('tilt'");
  });

  it('is one HTML file with one module script, and the script is short', () => {
    const html = writeStarter(presetDesign('wheel'), KIT);
    expect(html.startsWith('<!doctype html>')).toBe(true);
    expect(html.match(/<script type="module">/g)).toHaveLength(1);
    expect(html.match(/<\/script>/g)).toHaveLength(1);
    expect(html).toContain('<title>Last Ride</title>');
    const script = starterScript(presetDesign('wheel'), KIT);
    expect(script.split('\n').length).toBeLessThanOrEqual(90);
  });

  it('a label cannot end the script or the title early', () => {
    const design = [
      { type: 'app', name: '</title><b>x' },
      { type: 'zone-label', index: 0, label: '</script><!--' },
    ].reduce((d, a) => reduceDesign(d, a as Parameters<typeof reduceDesign>[1]), presetDesign('blank'));
    const html = writeStarter(design, KIT);
    expect(html.match(/<\/script>/gi)).toHaveLength(1);
    // Inside the script "</title>" is only text. Before it, the title must be escaped.
    const head = html.slice(0, html.indexOf('<script'));
    expect(head.match(/<\/title>/gi)).toHaveLength(1);
    expect(head).toContain('<title>&lt;/title&gt;&lt;b&gt;x</title>');
    const script = starterScript(design, KIT);
    expect(() => parseScript(script)).not.toThrow();
    expect(layoutIn(script)).toEqual(toLayout(design));
  });

  it('escapes the small pieces', () => {
    expect(escapeHtml('a < b & "c" > d')).toBe('a &lt; b &amp; &quot;c&quot; &gt; d');
    expect(safeScript("'</SCRIPT>' '<!--'")).toBe("'<\\/SCRIPT>' '<\\!--'");
  });
});
