import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { previewDisplay, sampleDisplay, writeCode } from '../../kit/src/workshop/codegen';
import { pressHint } from '../../kit/src/workshop/copy';
import { EMPTY_LOG, logEvent, logForLayout, type EventLog, type LoggedEvent } from '../../kit/src/workshop/log';
import { presetDesign, reduceDesign, toLayout } from '../../kit/src/workshop/model';
import { starterScript } from '../../kit/src/workshop/starter';

// First-look fixes from issue #95. Spec: .kiro/specs/kit-workshop/ (requirement 12).

const KIT = 'https://hallowand.vercel.app/kit/hallowand.js';

describe('read-out samples (12.1, 12.2)', () => {
  it('gives each preset text read-out its own short sample', () => {
    expect(sampleDisplay(presetDesign('wheel'))).toEqual({ place: '1st', lap: '1/3', speed: '88 km/h', boost: 0.5, status: 'Tilt to steer.' });
    expect(sampleDisplay(presetDesign('remote'))).toEqual({ slide: '2/6', timer: '4:20', next: '', notes: 'Notes for this moment.' });
  });

  it('never repeats one text sample across the presets', () => {
    for (const preset of ['wheel', 'remote'] as const) {
      const design = presetDesign(preset);
      const texts = design.display.filter((d) => d.kind === 'text').map((d) => sampleDisplay(design)[d.id]);
      expect(new Set(texts).size).toBe(texts.length);
    }
  });

  it('keeps a neutral sample for a read-out the user adds', () => {
    const design = reduceDesign(presetDesign('blank'), { type: 'add-readout' });
    expect(Object.values(sampleDisplay(design))).toEqual(['Go']);
  });

  it('puts the same values in the copied code and the starter page', () => {
    const design = presetDesign('wheel');
    for (const text of ["place: '1st'", "lap: '1/3'", "speed: '88 km/h'", "status: 'Tilt to steer.'"]) {
      expect(writeCode(design)).toContain(text);
    }
    expect(starterScript(design, KIT)).toContain(JSON.stringify(sampleDisplay(design)));
  });

  it('shows a picture in every picture read-out of the preview, and nothing else changes', () => {
    const design = presetDesign('remote');
    const picture = 'data:image/svg+xml,x';
    expect(previewDisplay(design, picture)).toEqual({ ...sampleDisplay(design), next: picture });
  });
});

describe('"Last events" after a design change (12.3)', () => {
  const add = (log: EventLog, e: LoggedEvent, at: number): EventLog => logEvent(log, e, at);
  let log = EMPTY_LOG;
  log = add(log, { event: 'tilt', payload: { steer: 0.5, pitch: 0, t: 0 } }, 0);
  log = add(log, { event: 'zone', payload: { id: 'gas', phase: 'down', t: 0 } }, 10);
  log = add(log, { event: 'shake', payload: { strength: 0.7, t: 0 } }, 20);
  log = add(log, { event: 'status', payload: 'connected' }, 30);

  it('drops the motion and button lines Blank cannot send', () => {
    const next = logForLayout(log, toLayout(presetDesign('blank')));
    expect(next.lines.map((l) => l.text)).toEqual(["status 'connected'"]);
    // Tilt comes back fresh: its first line after it is turned on again is not held back.
    const again = logEvent(next, { event: 'tilt', payload: { steer: 0.5, pitch: 0, t: 0 } }, 40);
    expect(again.lines[0]?.text).toBe('tilt { steer: 0.50, pitch: 0.00 }');
  });

  it('keeps every line the new layout can still send', () => {
    expect(logForLayout(log, toLayout(presetDesign('wheel')))).toBe(log);
  });
});

describe('the key hint (12.4)', () => {
  it('follows the number of buttons', () => {
    expect(pressHint(0)).toBe('');
    expect(pressHint(1)).toBe('Click the button, or press 1.');
    expect(pressHint(2)).toBe('Click a button, or press 1 or 2.');
    expect(pressHint(5)).toBe('Click a button, or press 1 to 5.');
  });
});

describe('columns (12.5)', () => {
  it('sets the column widths once, the same on both tabs', () => {
    const css = readFileSync(resolve(process.cwd(), 'kit/styles/workshop.css'), 'utf8');
    expect(css.match(/--ws-design-w:/g)).toHaveLength(1);
    expect(css.match(/--ws-gets-w:/g)).toHaveLength(1);
  });
});
