// Round 2 of the Last Ride HUD and screens (issue #47): worked examples for the hint
// cards, the copy on the end screens, the loader lines, the layout at 1280 by 720 and
// the page's hooks. No browser: the page is read as text.

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { boostWord } from '../../apps/last-ride/src/view/draw-hud';
import { layoutHud } from '../../apps/last-ride/src/view/hud';
import { DIAL_END, DIAL_START, boostFull, dialAngle } from '../../apps/last-ride/src/view/hud-dial';
import { HINT_DONE, HINT_SECONDS, hintCopy, newHints, stepHints } from '../../apps/last-ride/src/view/hud-hints';
import type { HintState, HintWorld } from '../../apps/last-ride/src/view/hud-hints';
import { loaderView } from '../../apps/last-ride/src/view/hud-loader';
import { newRide } from '../../apps/last-ride/src/view/logic';
import { readoutsOf } from '../../apps/last-ride/src/view/readouts';
import type { RideSnapshot } from '../../apps/last-ride/src/view/ride';
import { OVER_LINE, resultBand, resultLine } from '../../apps/last-ride/src/view/screens';

const STRAIGHT: HintWorld = { bend: 0, bendAhead: 0, phone: false };
const base = newRide(7).snapshot;

function at(time: number, part: Partial<RideSnapshot> = {}): RideSnapshot {
  // A race starts with a small boost ready; these examples start from an empty meter.
  return { ...base, countdown: 0, time, distance: 400, speed: 20, maxSpeed: 22, position: 5, boostTier: 0, boostCharge: 0, ...part };
}

/** Sentence case, no shouting, no blame. */
function checkVoice(line: string): void {
  expect(line.length).toBeGreaterThan(0);
  expect(line).not.toMatch(/!/);
  expect(line.charAt(0)).toBe(line.charAt(0).toUpperCase());
  expect(line).not.toMatch(/\b[A-Z]{2,}\b/); // no words in capitals
  expect(line).not.toMatch(/you (failed|lost|crashed|messed)|too slow|your fault/i);
  expect(line).not.toMatch(/—|–/); // no dashes as separators
}

describe('Last Ride view, round 2: hint cards by example', () => {
  it('shows nothing on a straight road, then the drift card in the first bend', () => {
    let hints = stepHints(newHints(base.seed), at(2), STRAIGHT);
    expect(hints.card).toBeNull();
    hints = stepHints(hints, at(3), { ...STRAIGHT, bend: 0.3 });
    expect(hints.card?.key).toBe('drift');
    expect(hints.card?.text).toBe('Hold a hard turn to drift');
    expect(hints.card?.until).toBe(3 + HINT_SECONDS);
  });

  it('puts the drift card away soon after the player drifts, and never shows it again', () => {
    const bend = { ...STRAIGHT, bend: 0.3 };
    let hints = stepHints(newHints(base.seed), at(3), bend);
    hints = stepHints(hints, at(3.5, { drifting: true, driftDir: 1 }), bend);
    expect(hints.card?.until).toBeCloseTo(3.5 + HINT_DONE, 9);
    hints = stepHints(hints, at(4.4), bend);
    expect(hints.card).toBeNull();
    for (let t = 5; t < 30; t += 0.5) {
      hints = stepHints(hints, at(t), bend);
      expect(hints.card).toBeNull();
    }
    expect(hints.shown).toEqual(['drift']);
  });

  it('names Space on the keyboard and a shake on the phone when the boost fills', () => {
    const full = at(3, { boostTier: 1, boostCharge: 0.4 });
    expect(stepHints(newHints(base.seed), full, STRAIGHT).card?.text).toBe('Press Space to spend it');
    expect(stepHints(newHints(base.seed), full, { ...STRAIGHT, phone: true }).card?.text).toBe('Shake to spend it');
  });

  it('warns of a sharp bend ahead only at speed', () => {
    const sharp = { ...STRAIGHT, bendAhead: 0.5 };
    expect(stepHints(newHints(base.seed), at(3, { speed: 5 }), sharp).card).toBeNull();
    const card = stepHints(newHints(base.seed), at(3, { speed: 20 }), sharp).card;
    expect(card?.key).toBe('brake');
    expect(card?.label).toBe('Sharp bend ahead');
  });

  it('names the rival just passed, once for each rival', () => {
    const rivals = base.rivals.map((rival, i) => ({ ...rival, z: i === 1 ? 395 : 500 + i }));
    let hints: HintState = stepHints(newHints(base.seed), at(5, { rivals, position: 5 }), STRAIGHT);
    hints = stepHints(hints, at(5.1, { rivals, position: 4 }), STRAIGHT);
    expect(hints.card?.kind).toBe('pass');
    expect(hints.card?.text).toBe(`Passed ${rivals[1]?.name}`);
    expect(hints.card?.label).toBe('Now 4th of 8');
    // Lose the place and take it back from the same rival: no second card.
    hints = stepHints(hints, at(9, { rivals, position: 5 }), STRAIGHT);
    hints = stepHints(hints, at(9.5, { rivals, position: 4 }), STRAIGHT);
    expect(hints.card).toBeNull();
  });

  it('starts clean for a new race', () => {
    let hints = stepHints(newHints(base.seed), at(3), { ...STRAIGHT, bend: 0.3 });
    expect(hints.shown).toEqual(['drift']);
    hints = stepHints(hints, at(0, { seed: base.seed + 1, countdown: 3 }), STRAIGHT);
    expect(hints.shown).toEqual([]);
    expect(hints.card).toBeNull();
  });

  it('writes every card in our voice', () => {
    for (const kind of ['drift', 'boost', 'brake', 'pass'] as const) {
      for (const phone of [false, true]) {
        const copy = hintCopy(kind, phone, 'Rattle', 3, 8);
        checkVoice(copy.label);
        checkVoice(copy.text);
        expect(copy.text.length).toBeLessThanOrEqual(26);
      }
    }
    expect(hintCopy('pass', false, 'Rattle', 3, 8)).toEqual({ label: 'Now 3rd of 8', text: 'Passed Rattle' });
  });
});

describe('Last Ride view, round 2: the dial by example', () => {
  it('points at the start when parked and at the end at the top of the scale', () => {
    expect(dialAngle(0)).toBe(DIAL_START);
    expect(dialAngle(240 / 3.6)).toBeCloseTo(DIAL_END, 9);
    expect(dialAngle(120 / 3.6)).toBeCloseTo((DIAL_START + DIAL_END) / 2, 9);
  });

  it('says the boost state in words as well as in colour', () => {
    expect(boostWord({ ...base, boostTier: 0, boostCharge: 0.2 })).toBe('');
    expect(boostWord({ ...base, boostTier: 2, boostCharge: 0.7 })).toBe('Tier 2');
    expect(boostWord({ ...base, boostTier: 3, boostCharge: 1 })).toBe('Full');
    expect(boostWord({ ...base, boostTier: 3, boostCharge: 0.5, boosting: true })).toBe('Boosting');
    expect(boostFull(1, 2)).toBe(true);
    expect(boostFull(0.9, 2)).toBe(false);
  });
});

describe('Last Ride view, round 2: layout at 1280 by 720', () => {
  const layout = layoutHud({ width: 1280, height: 720 });

  it('puts the dial bottom right with the boost caption beside it and the hint card under the top row', () => {
    expect(layout.speed).toEqual({ x: 1084, y: 524, w: 176, h: 176 });
    expect(layout.dial.cx).toBe(1172);
    expect(layout.dial.cy).toBe(612);
    expect(layout.boost.x + layout.boost.w).toBe(1072);
    expect(layout.boost.y + layout.boost.h).toBe(700);
    expect(layout.hint).toEqual({ x: 840, y: 98, w: 420, h: 84 });
    expect(layout.hintPx).toBe(22);
    expect(layout.dialPx).toBe(40);
  });
});

describe('Last Ride view, round 2: words on the end screens', () => {
  it('picks a line for first, the podium, mid-pack and the back', () => {
    expect([1, 2, 3, 4, 5, 6, 7, 8].map((place) => resultBand(place, 8))).toEqual(['first', 'podium', 'podium', 'pack', 'pack', 'pack', 'back', 'back']);
    expect(new Set([1, 2, 4, 8].map((place) => resultLine(place, 8))).size).toBe(4);
    expect(resultBand(Number.NaN, 8)).toBe('back');
    expect(resultBand(1, Number.NaN)).toBe('first');
  });

  it('writes every line in our voice', () => {
    for (let place = 1; place <= 8; place += 1) {
      const line = resultLine(place, 8);
      checkVoice(line);
      expect(line.endsWith('.')).toBe(true);
    }
    checkVoice(OVER_LINE);
  });
});

describe('Last Ride view, round 2: the loader by example', () => {
  it('has a line for each stage and a percent', () => {
    expect(loaderView(0).line).toBe('Lighting the candles.');
    expect(loaderView(0.5).line).toBe('Raising the headstones.');
    expect(loaderView(0.9).line).toBe('Waking the riders.');
    expect(loaderView(1).line).toBe('The road is ready.');
    expect(loaderView(0.5).percent).toBe(50);
    expect(loaderView(1).offset).toBe(0);
    expect(loaderView(0.4, 0, ' Hanging the moon. ').line).toBe('Hanging the moon.');
    expect(loaderView(0.2, 0.6).progress).toBe(0.6);
    for (const p of [0, 0.5, 0.9, 1]) checkVoice(loaderView(p).line);
  });
});

describe('Last Ride view, round 2: the page', () => {
  const html = readFileSync('apps/last-ride/index.html', 'utf8');
  const css = readFileSync('apps/last-ride/src/view/last-ride.css', 'utf8');

  // The first minute (issue #57, requirements 21 and 23) took three hooks off the title:
  // `summon` (the main button opens the controller step now), and `phone-line` and
  // `phone-note` (the "How to drive" card says it). Their replacements are checked in
  // last-ride-view-setup.test.ts.
  it('keeps every hook from round 1', () => {
    for (const id of [
      'app',
      'road',
      'say',
      'bar',
      'bar-pause',
      'bar-again',
      'title',
      'title-name',
      'start',
      'sound',
      'paused',
      'resume',
      'paused-again',
      'finished',
      'finished-name',
      'finished-time',
      'finished-table',
      'finished-again',
      'over',
      'over-line',
      'over-again',
      'pairing',
      'keys-instead',
    ]) {
      expect(html).toContain(`id="${id}"`);
    }
    for (const label of ['Start the race', 'Sound on', 'Carry on', 'Ride again', 'Drive with the keyboard instead']) {
      expect(html).toContain(`>${label}<`);
    }
    expect(html).toMatch(/Pause <kbd>P<\/kbd>/);
    expect(html).toContain('aria-label="Last Ride: eight coffin karts racing down a haunted road at night."');
  });

  it('has the loader, one main button on each screen, and the round 2 controls', () => {
    for (const id of ['loader', 'loader-ring', 'loader-line', 'loader-percent', 'keys', 'keys-toggle', 'keys-all', 'paused-sound', 'finished-line']) {
      expect(html).toContain(`id="${id}"`);
    }
    for (const id of ['title', 'howto', 'paused', 'finished', 'over']) {
      const section = html.slice(html.indexOf(`<section id="${id}"`), html.indexOf('</section>', html.indexOf(`<section id="${id}"`)));
      expect(section.match(/ride__btn--main/g)?.length).toBe(1);
    }
    expect(html).not.toMatch(/<[^>]*!<|[a-z]!\s*</); // no exclamation marks in the copy
  });

  it('writes no colour outside the tokens and moves only transform and opacity, opt-in', () => {
    const body = css.replace(/\/\*[\s\S]*?\*\//g, '');
    expect(body).not.toMatch(/#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?|oklch|oklab)\(/i);
    const calm = body.slice(0, body.indexOf('@media (prefers-reduced-motion: no-preference)'));
    expect(calm).not.toMatch(/\btransition\b|\banimation\b/);
    const transitions = body.match(/transition:[^;]+;/g) ?? [];
    expect(transitions.length).toBeGreaterThan(0);
    for (const rule of transitions) expect(rule).toMatch(/^transition: (scale|opacity|transform|translate) /);
    for (const frames of body.match(/@keyframes[\s\S]*?\n}\n/g) ?? []) {
      const moved = (frames.match(/^\s+([a-z-]+):/gm) ?? []).map((line) => line.trim().replace(':', ''));
      for (const property of moved) expect(['opacity', 'transform']).toContain(property);
    }
    expect(body).toMatch(/\.ride__btn:focus-visible\s*{\s*outline: 3px solid var\(--spectral\);\s*outline-offset: 3px;/);
    expect(body).toMatch(/\.ride__btn:active\s*{\s*scale: 0\.97;/);
  });
});

describe('Last Ride view, round 2: the phone read-outs', () => {
  it('keep their ids and formats', () => {
    const ride = newRide(7);
    expect(Object.keys(readoutsOf(ride.snapshot, 'racing'))).toEqual(['place', 'lap', 'speed', 'boost', 'status']);
    const moving = { ...ride.snapshot, countdown: 0, position: 3, lap: 2, speed: 39.5, boostCharge: 0.52, boostTier: 1 as const };
    expect(readoutsOf(moving, 'racing')).toEqual({ place: '3rd of 8', lap: 'Lap 2 / 3', speed: '142 km/h', boost: 0.5, status: 'Shake to boost.' });
  });
});
