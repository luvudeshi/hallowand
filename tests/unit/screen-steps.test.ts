import { describe, expect, it } from 'vitest';
import { COPY } from '../../kit/src/screen/copy';
import { motionStep, stepMark, stepStates } from '../../kit/src/screen/steps';

// Spec: .kiro/specs/kit-screen/ (requirements 11.1, 11.4, 13.1).

describe('step 2 names the real motion (13.1)', () => {
  const line = (gestures: Parameters<typeof motionStep>[0]): string => {
    const step = motionStep(gestures);
    return `${step.name} ${step.does}`;
  };

  it('says tilt for a layout with tilt, first of all', () => {
    expect(line(['tilt', 'shake'])).toBe('Tilt the phone in your hand.');
    expect(line(['shake', 'point', 'tilt'])).toBe('Tilt the phone in your hand.');
  });

  it('says point when there is no tilt, then shake', () => {
    expect(line(['point'])).toBe('Point the phone at the screen.');
    expect(line(['shake', 'point'])).toBe('Point the phone at the screen.');
    expect(line(['shake'])).toBe('Shake the phone in your hand.');
  });

  it('says "Move the phone." with no motion', () => {
    expect(line([])).toBe('Move the phone.');
  });
});

describe('scan, tilt, done', () => {
  it('has the person on "scan" while the code is up, and after a give-up', () => {
    expect(stepStates('pairing')).toEqual(['now', 'next', 'next']);
    expect(stepStates('lost')).toEqual(['now', 'next', 'next']);
  });

  it('ticks "scan" and moves to "tilt" the moment a phone joins', () => {
    expect(stepStates('linked')).toEqual(['done', 'now', 'next']);
  });

  it('always has exactly one current step', () => {
    for (const state of ['pairing', 'linked', 'lost'] as const) {
      expect(stepStates(state).filter((step) => step === 'now').length).toBe(1);
    }
  });

  it('marks a step with its number, or a tick once it is done', () => {
    expect([0, 1, 2].map((index) => stepMark('next', index))).toEqual(['1', '2', '3']);
    expect(stepMark('now', 1)).toBe('2');
    expect(stepMark('done', 0)).toBe('✓');
  });
});

describe('round 2 copy', () => {
  it('names the three steps scan, tilt, done, each with one short line', () => {
    expect(COPY.steps.map((step) => step.name)).toEqual(['Scan', 'Tilt', 'Done.']);
    for (const step of COPY.steps) {
      expect(step.does.length).toBeGreaterThan(0);
      expect(step.does.length).toBeLessThanOrEqual(40);
    }
  });

  it('keeps the voice: no exclamation marks except "It moves.", and no developer words', () => {
    const lines: string[] = Object.values(COPY).flatMap((value) =>
      typeof value === 'string' ? [value] : value.flatMap((item) => (typeof item === 'string' ? [item] : [item.name, item.does])),
    );
    expect(lines.length).toBeGreaterThan(20);
    for (const line of lines) {
      expect(line).not.toContain('!');
      expect(line).not.toMatch(/\b(?:error|peer|socket|timeout|null|undefined|failed|loading)\b/i);
    }
  });

  it('says what to do in every line that reports trouble', () => {
    expect(COPY.gaveUp).toMatch(/Scan again/);
    expect(COPY.droppedNext).toBe('Keep the phone page open.');
    expect(COPY.qrFailed).toEqual(['No code to scan.', 'Type the room code.']);
  });
});
