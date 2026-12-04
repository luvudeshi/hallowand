import { describe, expect, it } from 'vitest';
import { codeForm, readLayoutLiteral, safeScript, writeCode } from '../../kit/src/workshop/codegen';
import { presetDesign, reduceDesign, toLayout, type Design, type DesignAction } from '../../kit/src/workshop/model';
import { safeScript as starterSafeScript, writeStarter } from '../../kit/src/workshop/starter';

// The shown code is pasted inside <script type="module">. A name or label must not end that
// tag. Spec: .kiro/specs/kit-workshop/ (requirement 13.3, 13.4; property 8).

const KIT = 'https://hallowand.vercel.app/kit/hallowand.js';

const build = (actions: readonly DesignAction[]): Design => actions.reduce(reduceDesign, presetDesign('blank'));

/** Build the code as an async module body, without running it. Throws on a syntax error. */
function parse(code: string): void {
  const body = code.replace(/^import \{ connect \} from .*;$/m, 'const connect = null;');
  const AsyncFunction = Object.getPrototypeOf(async () => {}).constructor as new (body: string) => unknown;
  new AsyncFunction(body);
}

/** What an HTML parser does with a script tag: the script ends at the first "</script". */
function asPasted(code: string): string {
  const page = `<script type="module">\n${code}\n</script>`;
  const start = page.indexOf('>') + 1;
  return page.slice(start, page.search(/<\/script/i));
}

const hard = build([
  { type: 'app', name: '</script><b>hi' },
  { type: 'motion', motion: 'tilt', on: true },
  { type: 'zone-label', index: 0, label: '</SCRIPT>' },
  { type: 'zone-mode', index: 0, mode: 'hold' },
  { type: 'add-readout' },
  { type: 'readout-label', index: 0, label: '<!-- x' },
]);

describe('the shown code inside a script tag', () => {
  it('starts from a design whose name and labels hold the hard text', () => {
    const layout = toLayout(hard);
    expect(hard.app).toBe('</script><b>hi');
    expect(layout.zones[0]?.label).toBe('</SCRIPT>');
    expect(layout.display?.[0]?.label).toBe('<!-- x');
  });

  it.each(['any', 'repo'] as const)('holds no closing script tag and no comment opener (%s)', (form) => {
    const { code } = codeForm(form, hard, KIT);
    expect(code).not.toMatch(/<\/script/i);
    expect(code).not.toContain('<!--');
  });

  it('is whole after an HTML parser has cut the script out of the page', () => {
    const { code } = codeForm('any', hard, KIT);
    expect(asPasted(code)).toBe(`\n${code}\n`);
    expect(() => parse(asPasted(code))).not.toThrow();
  });

  it('still carries the same name, labels and layout', () => {
    const code = writeCode(hard, { kitImport: KIT });
    const literal = readLayoutLiteral(code);
    expect(literal).not.toBeNull();
    expect(new Function(`return (${literal ?? ''});`)()).toEqual(toLayout(hard));
    const app = /^ {2}app: ('.*'),$/m.exec(code)?.[1] ?? "''";
    expect(new Function(`return ${app};`)()).toBe('</script><b>hi');
  });

  it('leaves ordinary code as it was', () => {
    const plain = presetDesign('wheel');
    expect(writeCode(plain)).not.toContain('\\/');
    expect(writeCode(plain)).toContain("app: 'Last Ride',");
  });

  it('uses one function for the shown code and the starter page (13.4)', () => {
    expect(starterSafeScript).toBe(safeScript);
    expect(safeScript("'</SCRIPT>' '<!--'")).toBe("'<\\/SCRIPT>' '<\\!--'");
    expect(writeStarter(hard, KIT).match(/<\/script/gi)).toHaveLength(1);
  });
});
