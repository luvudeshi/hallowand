// The three scenes the hero turns through. Spec: .kiro/specs/site/, requirement 20.
import { readFileSync } from 'node:fs';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { SCENES, SCENE_MS, nextScene } from '../../site/hero/scenes';

const css = readFileSync('site/site.css', 'utf8');
const html = readFileSync('index.html', 'utf8');

describe('hero scenes (20.1 to 20.4)', () => {
  it('has three scenes: the board, the slide deck and the race, each with a label and a dot name', () => {
    expect(SCENES).toHaveLength(3);
    for (const scene of SCENES) {
      expect(scene.label.length).toBeGreaterThan(40);
      expect(scene.dot).toMatch(/^Show the /);
    }
    expect(SCENES[1]?.label).toMatch(/wand/);
    expect(SCENES[2]?.label).toMatch(/track/);
  });

  it('turns every 5 to 10 seconds', () => {
    expect(SCENE_MS).toBeGreaterThanOrEqual(5000);
    expect(SCENE_MS).toBeLessThanOrEqual(10000);
  });

  it('goes to the next scene and back to the first, for any scene', () => {
    expect([0, 1, 2].map((i) => nextScene(i))).toEqual([1, 2, 0]);
    fc.assert(
      fc.property(fc.integer({ min: -1000, max: 1000 }), fc.integer({ min: 1, max: 12 }), (current, count) => {
        const next = nextScene(current, count);
        return Number.isInteger(next) && next >= 0 && next < count;
      }),
      { numRuns: 200 },
    );
  });

  it('shows only the scene in view, and fades it in only when motion is allowed', () => {
    expect(css).toMatch(/\.seance \.scene \{\s*visibility: hidden;/);
    for (const i of [0, 1, 2]) expect(css).toContain(`.seance[data-scene='${i}'] .scene-${i}`);
    const motion = css.slice(css.indexOf('@media (prefers-reduced-motion: no-preference)'));
    expect(motion).toContain('animation: site-scene-in');
    // The spirit board's phone keeps its own tilt animation.
    expect(motion).toContain(".scene-0:not(.phone)");
  });

  it('says the claim with games and apps', () => {
    expect(html).toContain('Turn any phone into a motion controller for any web page, game, or app.');
  });
});
