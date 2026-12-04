import { describe, expect, it } from 'vitest';
import { COPY } from '../../kit/src/workshop/copy';
import { presetDesign, reduceDesign, sidewaysAllowed, type Design, type DesignAction } from '../../kit/src/workshop/model';

// A design with Point is upright. Spec: .kiro/specs/kit-workshop/ (requirement 15, issue #106).

const run = (start: Design, ...actions: DesignAction[]): Design => actions.reduce(reduceDesign, start);
const pointOn: DesignAction = { type: 'motion', motion: 'point', on: true };
const pointOff: DesignAction = { type: 'motion', motion: 'point', on: false };
const sideways: DesignAction = { type: 'orientation', value: 'landscape' };
const upright: DesignAction = { type: 'orientation', value: 'portrait' };

describe('a design with Point is upright (15)', () => {
  it('the presets already fit the rule', () => {
    expect(presetDesign('wheel').orientation).toBe('landscape');
    expect(presetDesign('wheel').gestures).not.toContain('point');
    expect(presetDesign('remote').orientation).toBe('portrait');
    expect(presetDesign('remote').gestures).toContain('point');
  });

  it('switching Point on in a sideways design makes it upright and keeps the rest (15.2)', () => {
    const before = presetDesign('wheel');
    const after = run(before, pointOn);
    expect(after.orientation).toBe('portrait');
    expect(after.gestures).toEqual(['tilt', 'point', 'shake']);
    expect(after.zones).toEqual(before.zones);
    expect(after.display).toEqual(before.display);
    expect(after.app).toBe(before.app);
    expect(after.theme).toBe(before.theme);
  });

  it('refuses Sideways while Point is on, and gives the same design back (15.3)', () => {
    const pointing = presetDesign('remote');
    expect(reduceDesign(pointing, sideways)).toBe(pointing);
    expect(run(presetDesign('blank'), pointOn, sideways).orientation).toBe('portrait');
  });

  it('allows Sideways again once Point is off (15.3)', () => {
    const after = run(presetDesign('remote'), pointOff, sideways);
    expect(after.orientation).toBe('landscape');
    expect(after.gestures).not.toContain('point');
  });

  it('other motions never turn the pad', () => {
    const wheel = presetDesign('wheel');
    expect(run(wheel, { type: 'motion', motion: 'shake', on: false }).orientation).toBe('landscape');
    expect(run(wheel, { type: 'motion', motion: 'tilt', on: false }, { type: 'motion', motion: 'tilt', on: true }).orientation).toBe('landscape');
    expect(run(wheel, pointOff).orientation).toBe('landscape');
  });

  it('Upright can always be picked', () => {
    expect(run(presetDesign('wheel'), upright).orientation).toBe('portrait');
    expect(run(presetDesign('remote'), upright).orientation).toBe('portrait');
  });

  it('sidewaysAllowed follows Point', () => {
    expect(sidewaysAllowed(presetDesign('wheel'))).toBe(true);
    expect(sidewaysAllowed(presetDesign('blank'))).toBe(true);
    expect(sidewaysAllowed(presetDesign('remote'))).toBe(false);
    expect(sidewaysAllowed(run(presetDesign('wheel'), pointOn))).toBe(false);
    expect(sidewaysAllowed(run(presetDesign('remote'), pointOff))).toBe(true);
  });

  it('the line that says why is short, plain and names both things', () => {
    expect(COPY.pointUpright).toMatch(/Point/);
    expect(COPY.pointUpright).toMatch(/upright/);
    expect(COPY.pointUpright.length).toBeLessThanOrEqual(70);
    expect(COPY.pointUpright).not.toMatch(/[!—]/);
  });
});
