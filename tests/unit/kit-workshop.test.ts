import { describe, expect, it } from 'vitest';
import { CLICKER_LAYOUT, LAST_RIDE_LAYOUT } from '../../kit/src/pad/sample-layouts';
import { decode } from '../../kit/src/protocol';
import { KIT_IMPORT, quote, readLayoutLiteral, writeCode } from '../../kit/src/workshop/codegen';
import { COPY } from '../../kit/src/workshop/copy';
import { editorNeedsRedraw } from '../../kit/src/workshop/form';
import { EMPTY_LOG, LOG_SIZE, STREAM_GAP_MS, eventLine, logEvent, num } from '../../kit/src/workshop/log';
import {
  MAX_APP,
  MAX_LABEL,
  MAX_READOUTS,
  MAX_ZONES,
  presetDesign,
  reduceDesign,
  slugFor,
  startPreset,
  toLayout,
  type Design,
  type DesignAction,
} from '../../kit/src/workshop/model';

// Example tests for the Workshop's pure pieces.
// Spec: .kiro/specs/kit-workshop/ (requirements 1, 2, 5.3, 6, 7.6).

const run = (design: Design, ...actions: DesignAction[]): Design => actions.reduce(reduceDesign, design);

describe('presets (requirement 1)', () => {
  it('Racing wheel is the Last Ride layout', () => {
    const design = presetDesign('wheel');
    expect(design.app).toBe('Last Ride');
    expect(toLayout(design)).toEqual(LAST_RIDE_LAYOUT);
  });

  it('Slide remote is the Clicker layout', () => {
    const design = presetDesign('remote');
    expect(design.app).toBe('Clicker');
    expect(toLayout(design)).toEqual(CLICKER_LAYOUT);
  });

  it('Blank is one tap button and nothing else', () => {
    const layout = toLayout(presetDesign('blank'));
    expect(layout).toEqual({
      orientation: 'portrait',
      gestures: [],
      title: 'My app',
      theme: 'ember',
      zones: [{ id: 'button', label: 'Button', area: 'center', mode: 'tap' }],
    });
  });

  it('the address picks the first preset, with Racing wheel as the default (requirement 8.5)', () => {
    expect(startPreset('?start=wheel')).toBe('wheel');
    expect(startPreset('?start=remote')).toBe('remote');
    expect(startPreset('?start=blank')).toBe('blank');
    expect(startPreset('?dev=tabs&start=remote')).toBe('remote');
    expect(startPreset('')).toBe('wheel');
    expect(startPreset('?start=')).toBe('wheel');
    expect(startPreset('?start=Remote')).toBe('wheel');
    expect(startPreset('?start=nope')).toBe('wheel');
  });

  it('a preset action replaces the whole design', () => {
    const edited = run(presetDesign('wheel'), { type: 'add-zone' }, { type: 'preset', preset: 'remote' });
    expect(toLayout(edited)).toEqual(CLICKER_LAYOUT);
  });
});

describe('the button and read-out editors', () => {
  it('draw once at the start, so an editor with nothing picked is hidden, not an empty box', () => {
    // Before the first draw nothing has been drawn, even for "no item picked" ('').
    expect(editorNeedsRedraw(null, '')).toBe(true);
    expect(editorNeedsRedraw(null, '0')).toBe(true);
    expect(editorNeedsRedraw('', '')).toBe(false);
    expect(editorNeedsRedraw('', '1')).toBe(true);
    expect(editorNeedsRedraw('1', '1')).toBe(false);
    expect(editorNeedsRedraw('1', '')).toBe(true);
  });
});

describe('edits (requirement 2)', () => {
  it('adds buttons with fresh ids in free places, up to the limit', () => {
    let design = presetDesign('blank');
    for (let i = 0; i < 10; i++) design = reduceDesign(design, { type: 'add-zone' });
    expect(design.zones).toHaveLength(MAX_ZONES);
    expect(design.zones.map((z) => z.id)).toEqual(['button', 'button-2', 'button-3', 'button-4', 'button-5', 'button-6']);
    expect(design.zones.map((z) => z.area)).toEqual(['center', 'right', 'left', 'bottom', 'top', 'right']);
  });

  it('adds read-outs up to the limit', () => {
    let design = presetDesign('blank');
    for (let i = 0; i < 10; i++) design = reduceDesign(design, { type: 'add-readout' });
    expect(design.display).toHaveLength(MAX_READOUTS);
    expect(design.display[1]).toEqual({ id: 'read-out-2', kind: 'text', label: 'Read-out' });
  });

  it('a label edit moves the id with it and keeps ids unique', () => {
    const design = run(
      presetDesign('wheel'),
      { type: 'zone-label', index: 0, label: 'Fire!' },
      { type: 'zone-label', index: 1, label: 'Fire' },
    );
    expect(design.zones.map((z) => [z.id, z.label])).toEqual([
      ['fire', 'Fire!'],
      ['fire-2', 'Fire'],
    ]);
  });

  it('an empty label falls back, a long one is cut', () => {
    const design = run(
      presetDesign('wheel'),
      { type: 'zone-label', index: 0, label: '   ' },
      { type: 'readout-label', index: 0, label: 'x'.repeat(40) },
      { type: 'app', name: '' },
    );
    expect(design.zones[0]).toMatchObject({ id: 'button', label: 'Button' });
    expect(design.display[0]?.label).toHaveLength(MAX_LABEL);
    expect(design.app).toBe('My app');
    expect(reduceDesign(design, { type: 'app', name: 'y'.repeat(50) }).app).toHaveLength(MAX_APP);
  });

  it('motions keep the order tilt, point, shake', () => {
    const design = run(
      presetDesign('blank'),
      { type: 'motion', motion: 'shake', on: true },
      { type: 'motion', motion: 'tilt', on: true },
      { type: 'motion', motion: 'point', on: true },
      { type: 'motion', motion: 'point', on: false },
    );
    expect(design.gestures).toEqual(['tilt', 'shake']);
  });

  it('place, kind, held and accent change one thing each', () => {
    const design = run(
      presetDesign('remote'),
      { type: 'zone-area', index: 4, area: 'full' },
      { type: 'zone-mode', index: 0, mode: 'hold' },
      { type: 'readout-kind', index: 0, kind: 'meter' },
      { type: 'motion', motion: 'point', on: false }, // a design with Point stays upright (requirement 15)
      { type: 'orientation', value: 'landscape' },
      { type: 'theme', value: 'ember' },
    );
    const layout = toLayout(design);
    expect(layout.zones[4]?.area).toBe('full');
    expect(layout.zones[0]?.mode).toBe('hold');
    expect(layout.display?.[0]?.kind).toBe('meter');
    expect(layout.orientation).toBe('landscape');
    expect(layout.theme).toBe('ember');
  });

  it('bad indexes change nothing', () => {
    const design = presetDesign('wheel');
    expect(reduceDesign(design, { type: 'remove-zone', index: 9 })).toBe(design);
    expect(reduceDesign(design, { type: 'zone-label', index: -1, label: 'x' })).toBe(design);
    expect(reduceDesign(design, { type: 'readout-kind', index: 1.5, kind: 'text' })).toBe(design);
  });

  it('removing the last read-out leaves display out of the layout', () => {
    let design = presetDesign('blank');
    design = run(design, { type: 'add-readout' }, { type: 'remove-readout', index: 0 });
    expect('display' in toLayout(design)).toBe(false);
  });

  it('slugFor makes short lowercase ids', () => {
    expect(slugFor('Soul boost', [], 'x')).toBe('soul-boost');
    expect(slugFor('Re-centre', [], 'x')).toBe('re-centre');
    expect(slugFor('Café ☕', [], 'x')).toBe('cafe');
    expect(slugFor('☕', [], 'x')).toBe('x');
    expect(slugFor('a very long label indeed', [], 'x')).toBe('a-very-long-labe');
    expect(slugFor('Gas', ['gas', 'gas-2'], 'x')).toBe('gas-3');
  });
});

describe('the code (requirement 6)', () => {
  it('writes the Last Ride code', () => {
    const code = writeCode(presetDesign('wheel'));
    expect(code).toContain(`import { connect } from '${KIT_IMPORT}';`);
    expect(code).toContain("app: 'Last Ride',");
    expect(code).toContain("pad.on('tilt', ({ steer, pitch }) => {");
    expect(code).toContain("pad.on('shake', ({ strength }) => {");
    expect(code).not.toContain("pad.on('point'");
    expect(code).toContain("if (id === 'gas' && phase === 'down') {");
    expect(code).toContain("if (id === 'gas' && phase === 'up') {");
    expect(code).toContain('  boost: 0.5,');
  });

  it('writes the Clicker code', () => {
    const code = writeCode(presetDesign('remote'));
    expect(code).toContain("pad.on('point', ({ x, y, onScreen }) => {");
    expect(code).not.toContain("pad.on('tilt'");
    expect(code).toContain("if (id === 'next' && phase === 'tap') {");
    expect(code).toContain("  next: '', // a picture, as a data URL");
  });

  it('the layout literal reads back as the layout', () => {
    for (const preset of ['wheel', 'remote', 'blank'] as const) {
      const design = presetDesign(preset);
      const literal = readLayoutLiteral(writeCode(design));
      expect(literal).not.toBeNull();
      expect(new Function(`return (${literal ?? ''});`)()).toEqual(toLayout(design));
    }
  });

  it('quotes anything a label may hold', () => {
    const odd = "it's \\ a   'test'";
    expect(new Function(`return ${quote(odd)};`)()).toBe(odd);
  });

  it('can import from another name', () => {
    expect(writeCode(presetDesign('blank'), { kitImport: 'hallowand' })).toContain("from 'hallowand';");
  });
});

describe('the event list (requirement 5.3)', () => {
  it('writes short lines', () => {
    expect(eventLine({ event: 'tilt', payload: { steer: 0.4201, pitch: -0.1, t: 1 } })).toBe('tilt { steer: 0.42, pitch: -0.10 }');
    expect(eventLine({ event: 'point', payload: { x: 0.5, y: 1, onScreen: true, t: 1 } })).toBe(
      'point { x: 0.50, y: 1.00, onScreen: true }',
    );
    expect(eventLine({ event: 'shake', payload: { strength: 0.756, t: 1 } })).toBe('shake { strength: 0.76 }');
    expect(eventLine({ event: 'zone', payload: { id: 'gas', phase: 'down', t: 1 } })).toBe("zone { id: 'gas', phase: 'down' }");
    expect(eventLine({ event: 'status', payload: 'connected' })).toBe("status 'connected'");
    expect(num(-0.001)).toBe('0.00');
  });

  it('keeps five, newest first, and thins tilt', () => {
    let log = EMPTY_LOG;
    log = logEvent(log, { event: 'tilt', payload: { steer: 0, pitch: 0, t: 0 } }, 0);
    log = logEvent(log, { event: 'tilt', payload: { steer: 1, pitch: 0, t: 0 } }, STREAM_GAP_MS - 1);
    expect(log.lines).toHaveLength(1);
    for (let i = 0; i < 8; i++) log = logEvent(log, { event: 'zone', payload: { id: `z${i}`, phase: 'tap', t: 0 } }, 10);
    expect(log.lines).toHaveLength(LOG_SIZE);
    expect(log.lines[0]?.text).toBe("zone { id: 'z7', phase: 'tap' }");
  });

  it('leaves out a tilt that says the same as the last one', () => {
    const still = { event: 'tilt', payload: { steer: 0.2, pitch: 0, t: 0 } } as const;
    let log = logEvent(EMPTY_LOG, still, 0);
    log = logEvent(log, still, STREAM_GAP_MS * 4);
    expect(log.lines).toHaveLength(1);
    log = logEvent(log, { event: 'tilt', payload: { steer: 0.3, pitch: 0, t: 0 } }, STREAM_GAP_MS * 8);
    expect(log.lines).toHaveLength(2);
  });
});

describe('copy (requirement 7.6)', () => {
  const strings: string[] = [];
  const walk = (value: unknown): void => {
    if (typeof value === 'string') strings.push(value);
    else if (value && typeof value === 'object') Object.values(value).forEach(walk);
  };
  walk(COPY);

  it('has no exclamation marks and no emoji, and keeps lines short', () => {
    for (const text of strings) {
      expect(text, text).not.toMatch(/!/);
      expect(text, text).not.toMatch(/\p{Extended_Pictographic}/u);
      expect(text.split(/\s+/).length, text).toBeLessThanOrEqual(12);
    }
  });

  it('starts every line with a capital, in sentence case', () => {
    const lowerOk = new Set([COPY.steer, COPY.pitch, COPY.point, COPY.shake, COPY.zones, COPY.offScreen]);
    for (const text of strings) {
      if (lowerOk.has(text as never)) continue;
      expect(text[0], text).toMatch(/[A-Z0-9←]/);
    }
  });
});

describe('the layout passes the protocol check', () => {
  it('for every preset', () => {
    for (const preset of ['wheel', 'remote', 'blank'] as const) {
      const layout = toLayout(presetDesign(preset));
      const result = decode(JSON.stringify({ k: 'layout', layout }));
      expect(result.ok && result.msg.k === 'layout' ? result.msg.layout : null).toEqual(layout);
    }
  });
});
