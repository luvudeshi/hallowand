import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { decode } from '../../kit/src/protocol';
import { readLayoutLiteral, writeCode } from '../../kit/src/workshop/codegen';
import { starterScript, writeStarter } from '../../kit/src/workshop/starter';
import { EMPTY_LOG, LOG_SIZE, logEvent, type LoggedEvent } from '../../kit/src/workshop/log';
import { SETTLED, SETTLE_FRAMES, holdChanged, settleStep, startSettle } from '../../kit/src/workshop/hold';
import { NO_GHOST_INPUT, freshGhost, ghostFrame } from '../../kit/src/screen/virtual-model';
import { DEFAULT_TUNING } from '../../kit/src/types';
import {
  AREAS,
  KINDS,
  MAX_LABEL,
  MAX_READOUTS,
  MAX_ZONES,
  MODES,
  MOTIONS,
  presetDesign,
  reduceDesign,
  sidewaysAllowed,
  toLayout,
  type Design,
  type DesignAction,
  type PresetId,
} from '../../kit/src/workshop/model';

// Property tests for the Workshop's pure pieces. Spec: .kiro/specs/kit-workshop/design.md.

const RUNS = { numRuns: 300 };
const ID = /^[a-z0-9]+(-[a-z0-9]+)*$/;

const preset = fc.constantFrom<PresetId>('wheel', 'remote', 'blank');
const index = fc.oneof(fc.integer({ min: -2, max: 8 }), fc.constant(1.5), fc.constant(Number.NaN));
const label = fc.oneof(
  fc.string({ maxLength: 30 }),
  fc.constantFrom('', '   ', 'Gas', 'gas', 'GAS!', 'Re-centre', "it's", '☕☕', ' x\n\ty', 'a'.repeat(40), 'Soul boost'),
);

const action: fc.Arbitrary<DesignAction> = fc.oneof(
  preset.map((p) => ({ type: 'preset', preset: p }) as const),
  label.map((name) => ({ type: 'app', name }) as const),
  fc.constantFrom('portrait', 'landscape').map((value) => ({ type: 'orientation', value }) as const),
  fc.constantFrom('ember', 'spectral').map((value) => ({ type: 'theme', value }) as const),
  fc.record({ motion: fc.constantFrom(...MOTIONS), on: fc.boolean() }).map((r) => ({ type: 'motion', ...r }) as const),
  fc.constant({ type: 'add-zone' } as const),
  fc.constant({ type: 'add-zone' } as const),
  index.map((i) => ({ type: 'remove-zone', index: i }) as const),
  fc.record({ index, label }).map((r) => ({ type: 'zone-label', ...r }) as const),
  fc.record({ index, area: fc.constantFrom(...AREAS) }).map((r) => ({ type: 'zone-area', ...r }) as const),
  fc.record({ index, mode: fc.constantFrom(...MODES) }).map((r) => ({ type: 'zone-mode', ...r }) as const),
  fc.constant({ type: 'add-readout' } as const),
  index.map((i) => ({ type: 'remove-readout', index: i }) as const),
  fc.record({ index, label }).map((r) => ({ type: 'readout-label', ...r }) as const),
  fc.record({ index, kind: fc.constantFrom(...KINDS) }).map((r) => ({ type: 'readout-kind', ...r }) as const),
);

const design: fc.Arbitrary<Design> = fc
  .tuple(preset, fc.array(action, { maxLength: 40 }))
  .map(([start, actions]) => actions.reduce(reduceDesign, presetDesign(start)));

const isSubsequence = (list: readonly string[], of: readonly string[]): boolean => {
  let at = 0;
  for (const item of list) {
    at = of.indexOf(item, at);
    if (at === -1) return false;
    at++;
  }
  return true;
};

describe('kit-workshop properties', () => {
  // Property 1 (kit-workshop 2.4, 2.5, 2.6, 2.7): any sequence of edits gives a valid layout.
  it('Property 1: always a valid layout', () => {
    fc.assert(
      fc.property(design, (d) => {
        const layout = toLayout(d);
        const result = decode(JSON.stringify({ k: 'layout', layout }));
        expect(result.ok && result.msg.k === 'layout' ? result.msg.layout : null).toEqual(layout);
        const zoneIds = layout.zones.map((z) => z.id);
        const readIds = (layout.display ?? []).map((s) => s.id);
        expect(new Set(zoneIds).size).toBe(zoneIds.length);
        expect(new Set(readIds).size).toBe(readIds.length);
        for (const id of [...zoneIds, ...readIds]) expect(id).toMatch(ID);
        for (const text of [...layout.zones.map((z) => z.label), ...(layout.display ?? []).map((s) => s.label ?? 'x')]) {
          expect([...text].length).toBeGreaterThan(0);
          expect([...text].length).toBeLessThanOrEqual(MAX_LABEL);
          expect(text).toBe(text.trim());
        }
        expect(layout.zones.length).toBeLessThanOrEqual(MAX_ZONES);
        expect((layout.display ?? []).length).toBeLessThanOrEqual(MAX_READOUTS);
        expect(isSubsequence(layout.gestures, MOTIONS)).toBe(true);
        expect(layout.title).toBe(d.app);
        expect(d.app.length).toBeGreaterThan(0);
      }),
      RUNS,
    );
  });

  // Property 2 (kit-workshop 6.1, 6.2): the layout literal in the code reads back to exactly the layout.
  it('Property 2: the code holds the layout', () => {
    fc.assert(
      fc.property(design, (d) => {
        const code = writeCode(d);
        const literal = readLayoutLiteral(code);
        expect(literal).not.toBeNull();
        expect(new Function(`return (${literal ?? ''});`)()).toEqual(toLayout(d));
        expect(code).toContain('const pad = await connect({');
      }),
      RUNS,
    );
  });

  // Property 3 (kit-workshop 6.3): a handler for every chosen motion and button, and none for the rest.
  it('Property 3: handlers match the design', () => {
    fc.assert(
      fc.property(design, (d) => {
        const code = writeCode(d);
        for (const motion of MOTIONS) {
          expect(code.includes(`pad.on('${motion}'`)).toBe(d.gestures.includes(motion));
        }
        expect(code.includes("pad.on('zone'")).toBe(d.zones.length > 0);
        const named = new Set([...code.matchAll(/if \(id === '((?:[^'\\]|\\.)*)'/g)].map((m) => m[1]));
        expect(named).toEqual(new Set(d.zones.map((z) => z.id)));
        for (const zone of d.zones) {
          const phases = [...code.matchAll(new RegExp(`id === '${zone.id}' && phase === '(\\w+)'`, 'g'))].map((m) => m[1]);
          expect(phases).toEqual(zone.mode === 'hold' ? ['down', 'up'] : ['tap']);
        }
      }),
      RUNS,
    );
  });

  // Property 4 (kit-workshop 2.2, 2.3): an edit to one button or read-out leaves the others alone.
  it('Property 4: edits stay local', () => {
    const edit = fc.oneof(
      fc.record({ index: fc.nat(7), label }).map((r) => ({ type: 'zone-label', ...r }) as const),
      fc.record({ index: fc.nat(7), area: fc.constantFrom(...AREAS) }).map((r) => ({ type: 'zone-area', ...r }) as const),
      fc.record({ index: fc.nat(7), mode: fc.constantFrom(...MODES) }).map((r) => ({ type: 'zone-mode', ...r }) as const),
      fc.record({ index: fc.nat(7), label }).map((r) => ({ type: 'readout-label', ...r }) as const),
      fc.record({ index: fc.nat(7), kind: fc.constantFrom(...KINDS) }).map((r) => ({ type: 'readout-kind', ...r }) as const),
    );
    fc.assert(
      fc.property(design, edit, (d, e) => {
        const after = reduceDesign(d, e);
        const zoneEdit = e.type.startsWith('zone-');
        after.zones.forEach((z, i) => {
          if (!(zoneEdit && i === e.index)) expect(z).toEqual(d.zones[i]);
        });
        after.display.forEach((s, i) => {
          if (!(!zoneEdit && i === e.index)) expect(s).toEqual(d.display[i]);
        });
        expect(after.zones.length).toBe(d.zones.length);
        expect(after.display.length).toBe(d.display.length);
        expect(after.gestures).toEqual(d.gestures);
        expect(after.app).toBe(d.app);
      }),
      RUNS,
    );
  });

  // Property 5 (kit-workshop 5.3): the event list holds at most five lines, newest first.
  it('Property 5: the event list stays short and in order', () => {
    const event: fc.Arbitrary<LoggedEvent> = fc.oneof(
      fc.record({ steer: fc.double({ min: -1, max: 1, noNaN: true }), pitch: fc.double({ min: -1, max: 1, noNaN: true }) }).map(
        (p) => ({ event: 'tilt', payload: { ...p, t: 0 } }) as const,
      ),
      fc.record({ x: fc.double({ min: 0, max: 1, noNaN: true }), y: fc.double({ min: 0, max: 1, noNaN: true }), onScreen: fc.boolean() }).map(
        (p) => ({ event: 'point', payload: { ...p, t: 0 } }) as const,
      ),
      fc.double({ min: 0, max: 1, noNaN: true }).map((strength) => ({ event: 'shake', payload: { strength, t: 0 } }) as const),
      fc.record({ id: fc.string({ maxLength: 8 }), phase: fc.constantFrom('down', 'up', 'tap') as fc.Arbitrary<'down' | 'up' | 'tap'> }).map(
        (p) => ({ event: 'zone', payload: { ...p, t: 0 } }) as const,
      ),
      fc.constantFrom('connected', 'reconnecting', 'closed').map((s) => ({ event: 'status', payload: s }) as const),
    );
    fc.assert(
      fc.property(fc.array(fc.tuple(event, fc.double({ min: 0, max: 1e6, noNaN: true })), { maxLength: 60 }), (steps) => {
        let log = EMPTY_LOG;
        let added = 0;
        for (const [e, now] of steps) {
          const before = log;
          log = logEvent(log, e, now);
          if (log !== before) added++;
          if (e.event !== 'tilt' && e.event !== 'point') expect(log).not.toBe(before);
        }
        expect(log.lines.length).toBe(Math.min(LOG_SIZE, added));
        const ids = log.lines.map((l) => l.id);
        expect([...ids].sort((a, b) => b - a)).toEqual(ids);
      }),
      RUNS,
    );
  });
});

describe('Property 6: the starter page always runs as written', () => {
  it('parses, carries the layout, and keeps one script tag', () => {
    const AsyncFunction = Object.getPrototypeOf(async () => {}).constructor as new (body: string) => unknown;
    fc.assert(
      fc.property(design, (d) => {
        const script = starterScript(d, 'https://hallowand.vercel.app/kit/hallowand.js');
        new AsyncFunction(script.replace(/^import \{ connect \} from .*;$/m, 'const connect = null;'));
        const start = script.indexOf('const layout = ') + 'const layout = '.length;
        const literal = script.slice(start, script.indexOf(';\n\nconst wisp'));
        expect(new Function(`return (${literal});`)()).toEqual(toLayout(d));
        expect(writeStarter(d, 'https://x.test/kit/hallowand.js').match(/<\/script/gi)).toHaveLength(1);
      }),
      RUNS,
    );
  });
});

describe('Property 8: pasted code never ends its own script tag', () => {
  it('holds no closing script tag or comment opener, parses, and keeps the layout', () => {
    const AsyncFunction = Object.getPrototypeOf(async () => {}).constructor as new (body: string) => unknown;
    const hardText = fc.constantFrom('</script>', '</SCRIPT', '</ScRiPt >', '<!--', '<!-- </script>', "'</script>'", '\\</script>', '<\\/script>');
    const hardAction: fc.Arbitrary<DesignAction> = fc.oneof(
      hardText.map((name) => ({ type: 'app', name }) as const),
      fc.record({ index, label: hardText }).map((r) => ({ type: 'zone-label', ...r }) as const),
      fc.record({ index, label: hardText }).map((r) => ({ type: 'readout-label', ...r }) as const),
    );
    const hardDesign = fc
      .tuple(preset, fc.array(fc.oneof(action, hardAction), { maxLength: 40 }))
      .map(([start, actions]) => actions.reduce(reduceDesign, presetDesign(start)));
    fc.assert(
      fc.property(hardDesign, fc.boolean(), (d, anyPage) => {
        const code = anyPage ? writeCode(d, { kitImport: 'https://hallowand.vercel.app/kit/hallowand.js' }) : writeCode(d);
        expect(code).not.toMatch(/<\/script/i);
        expect(code).not.toContain('<!--');
        new AsyncFunction(code.replace(/^import \{ connect \} from .*;$/m, 'const connect = null;'));
        const literal = readLayoutLiteral(code);
        expect(literal).not.toBeNull();
        expect(new Function(`return (${literal ?? ''});`)()).toEqual(toLayout(d));
      }),
      RUNS,
    );
  });
});

describe('Property 9: the hold names the pose, and the preview re-centres once per change', () => {
  it('two layouts give the same resting pose exactly when the hold did not change', () => {
    fc.assert(
      fc.property(design, design, (a, b) => {
        const [la, lb] = [toLayout(a), toLayout(b)];
        const rest = (layout: typeof la) => ghostFrame(freshGhost(), NO_GHOST_INPUT, layout, DEFAULT_TUNING, 0);
        const [fa, fb] = [rest(la), rest(lb)];
        const same = fa.alpha === fb.alpha && fa.beta === fb.beta && fa.gamma === fb.gamma;
        expect(holdChanged(la, lb)).toBe(!same);
      }),
      RUNS,
    );
  });

  it('says re-centre once for each change followed by three frames, on the third, and never otherwise', () => {
    // true: the hold changed. false: a frame arrived.
    fc.assert(
      fc.property(fc.array(fc.boolean(), { maxLength: 60 }), (steps) => {
        let state = SETTLED;
        let sinceChange = Number.POSITIVE_INFINITY;
        for (const changed of steps) {
          if (changed) {
            state = startSettle();
            sinceChange = 0;
            continue;
          }
          const [next, recenter] = settleStep(state);
          state = next;
          sinceChange++;
          expect(recenter).toBe(sinceChange === SETTLE_FRAMES);
        }
      }),
      RUNS,
    );
  });
});

// Property 10 (kit-workshop 15.1 to 15.3): no reachable design is sideways with Point.
describe('Property 10: no reachable design is sideways with Point', () => {
  const pointing = (d: Design): boolean => d.gestures.includes('point');

  it('holds for every preset and every run of edits', () => {
    fc.assert(
      fc.property(preset, fc.array(action, { maxLength: 60 }), (start, actions) => {
        let d = presetDesign(start);
        for (const a of actions) {
          d = reduceDesign(d, a);
          expect(pointing(d) && d.orientation === 'landscape').toBe(false);
          expect(sidewaysAllowed(d)).toBe(!pointing(d));
        }
      }),
      RUNS,
    );
  });

  it('Point on always gives an upright pad, and with Point off an orientation edit is applied as given', () => {
    fc.assert(
      fc.property(design, fc.constantFrom('portrait', 'landscape'), (d, value) => {
        const on = reduceDesign(d, { type: 'motion', motion: 'point', on: true });
        expect(on.orientation).toBe('portrait');
        expect(on.zones).toEqual(d.zones);
        expect(on.display).toEqual(d.display);
        const off = reduceDesign(d, { type: 'motion', motion: 'point', on: false });
        expect(off.orientation).toBe(d.orientation);
        expect(reduceDesign(off, { type: 'orientation', value }).orientation).toBe(value);
      }),
      RUNS,
    );
  });
});
