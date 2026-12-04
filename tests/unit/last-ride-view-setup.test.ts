// The first minute of Last Ride (issue #57): worked examples for the setup layer, the
// words and drawings of the "How to drive" card, and the page's hooks. No browser: the
// page is read as text.

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { howIcon } from '../../apps/last-ride/src/view/howto-icons';
import { RIDE_LAYOUT } from '../../apps/last-ride/src/view/readouts';
import {
  CONTROLLERS,
  COACH_AFTER_GO,
  HOW_WITH,
  MAX_HOW_WORDS,
  MAX_LINE_WORDS,
  NO_PHONE_LINE,
  NO_SETUP,
  goHint,
  goLabel,
  howLines,
  reduceSetup,
} from '../../apps/last-ride/src/view/setup';
import type { Setup, SetupAction } from '../../apps/last-ride/src/view/setup';

function run(actions: readonly SetupAction[], from: Setup = NO_SETUP): Setup {
  return actions.reduce(reduceSetup, from);
}

/** Sentence case, no shouting, no blame. */
function checkVoice(line: string): void {
  expect(line.length).toBeGreaterThan(0);
  expect(line).not.toMatch(/!/);
  expect(line.charAt(0)).toBe(line.charAt(0).toUpperCase());
  expect(line).not.toMatch(/\b[A-Z]{2,}\b/); // no words in capitals
  expect(line).not.toMatch(/you (failed|lost|crashed|messed)|too slow|your fault/i);
  expect(line).toMatch(/[.]$/); // a whole sentence
}

/** How many words a line has. */
function words(line: string): number {
  return line.trim().split(/\s+/).length;
}

/** The text a person reads in a piece of the page: no tags, one space between words. */
function plain(html: string): string {
  return html
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

describe('Last Ride view, first minute: the steps by example', () => {
  it('goes title, choice, keyboard lines, race: the last step takes no press', () => {
    const chosen = run([{ type: 'open' }]);
    expect(chosen.step).toBe('choose');
    const card = reduceSetup(chosen, { type: 'keys' });
    expect(card).toEqual({ step: 'howto', controller: 'keys' });
    expect(reduceSetup(card, { type: 'go' })).toEqual({ step: 'none', controller: 'keys' });
  });

  it('shows the phone card when a phone joins, and the ghost card for the ghost phone', () => {
    expect(run([{ type: 'open' }, { type: 'pad', kind: 'phone' }])).toEqual({ step: 'howto', controller: 'phone' });
    expect(run([{ type: 'open' }, { type: 'pad', kind: 'virtual' }])).toEqual({ step: 'howto', controller: 'ghost' });
  });

  it('swaps the keyboard card for the phone card if a phone joins while it is read', () => {
    expect(run([{ type: 'open' }, { type: 'keys' }, { type: 'pad', kind: 'phone' }])).toEqual({ step: 'howto', controller: 'phone' });
  });

  it('skips the choice for someone who is already paired', () => {
    expect(run([{ type: 'open', paired: 'phone' }])).toEqual({ step: 'howto', controller: 'phone' });
  });

  it('opens the choice again on "Change controller" and when the phone is lost', () => {
    const racing = run([{ type: 'open' }, { type: 'pad', kind: 'phone' }, { type: 'go' }]);
    expect(reduceSetup(racing, { type: 'change' }).step).toBe('choose');
    expect(reduceSetup(racing, { type: 'lost' }).step).toBe('choose');
  });

  it('does not put a card over a race when a phone comes back by itself', () => {
    const racing = run([{ type: 'open' }, { type: 'pad', kind: 'phone' }, { type: 'go' }]);
    expect(reduceSetup(racing, { type: 'pad', kind: 'phone' }).step).toBe('none');
  });

  it('falls back to the keyboard card when no phone can be asked for', () => {
    expect(run([{ type: 'open' }, { type: 'failed' }])).toEqual({ step: 'howto', controller: 'keys' });
    expect(reduceSetup(NO_SETUP, { type: 'failed' })).toEqual(NO_SETUP);
  });
});

describe('Last Ride view, first minute: the words of the how-to card', () => {
  it('keeps every line in the house voice, three at most', () => {
    for (const controller of CONTROLLERS) {
      const lines = howLines(controller);
      expect(lines.length).toBeLessThanOrEqual(3);
      for (const line of lines) {
        checkVoice(line.text);
        expect(words(line.text)).toBeLessThanOrEqual(MAX_HOW_WORDS); // read during the countdown
      }
      checkVoice(HOW_WITH[controller]);
      expect(words(HOW_WITH[controller])).toBeLessThanOrEqual(MAX_LINE_WORDS);
      for (const paused of [false, true]) {
        checkVoice(goHint(controller, paused));
        expect(words(goHint(controller, paused))).toBeLessThanOrEqual(MAX_LINE_WORDS);
      }
    }
    checkVoice(NO_PHONE_LINE);
    expect(words(NO_PHONE_LINE)).toBeLessThanOrEqual(MAX_LINE_WORDS);
    expect(MAX_LINE_WORDS).toBe(12);
    expect(MAX_HOW_WORDS).toBe(4);
    // The card stays a second or two after "Go", no longer.
    expect(COACH_AFTER_GO).toBeGreaterThanOrEqual(1);
    expect(COACH_AFTER_GO).toBeLessThanOrEqual(2);
    expect(goLabel(false)).toBe('Start the race');
    expect(goLabel(true)).toBe('Carry on');
  });

  it('describes the phone the way the pad is laid out', () => {
    // The words must match what the app asks the phone to draw.
    expect(RIDE_LAYOUT.orientation).toBe('landscape');
    expect(RIDE_LAYOUT.gestures).toEqual(['tilt', 'shake']);
    const gas = RIDE_LAYOUT.zones.find((zone) => zone.id === 'gas');
    const brake = RIDE_LAYOUT.zones.find((zone) => zone.id === 'brake');
    expect(gas).toMatchObject({ label: 'Gas', area: 'right', mode: 'hold' });
    expect(brake).toMatchObject({ label: 'Brake', area: 'left', mode: 'hold' });

    const phone = howLines('phone')
      .map((line) => line.text)
      .join(' ');
    expect(phone).toMatch(/Tilt like a wheel/);
    expect(phone).toMatch(/Right thumb holds gas/);
    expect(phone).toMatch(/Shake to boost/);
  });

  it('gives the ghost phone the number keys in the order of the zones', () => {
    // The kit's ghost phone presses zones with the number keys, in layout order.
    const key = (id: string): number => RIDE_LAYOUT.zones.findIndex((zone) => zone.id === id) + 1;
    const ghost = howLines('ghost')
      .map((line) => line.text)
      .join(' ');
    expect(ghost).toContain(`Hold ${key('gas')} for gas`);
    expect(ghost).toMatch(/Arrow keys steer/);
    expect(ghost).toMatch(/Space to boost/);
    expect(goHint('ghost', false)).toContain(`hold ${key('gas')}`);
  });

  it('writes the pedals in sentence case on every card and hint (#100)', () => {
    // "Gas" and "Brake" are button names on the pad; mid-sentence on the card they are plain words.
    for (const controller of CONTROLLERS) {
      for (const paused of [false, true]) {
        const card = [...howLines(controller).map((line) => line.text), goHint(controller, paused)].join(' ');
        // A capital after a word, not after a full stop, is a capital mid-sentence.
        expect(card).not.toMatch(/[a-z0-9,]\s+(Gas|Brake)\b/);
      }
    }
    expect(goHint('phone', false)).toBe('Or hold gas on the phone to start.');
    expect(goHint('phone', true)).toBe('Or hold gas on the phone.');
  });

  it('names the keys the game listens to', () => {
    const keys = howLines('keys')
      .map((line) => line.text)
      .join(' ');
    for (const word of ['A and D steer', 'Hold W for gas', 'Space to boost']) expect(keys).toContain(word);
  });

  it('names Kiro once on the card, whichever controller it is for', () => {
    for (const controller of CONTROLLERS) {
      const card = [HOW_WITH[controller], ...howLines(controller).map((line) => line.text), goHint(controller, false), NO_PHONE_LINE].join(' ');
      expect(card.match(/\bKiro\b/g)?.length).toBe(1);
    }
  });

  it('draws every icon with the five classes and no colour of its own', () => {
    const icons = new Set(CONTROLLERS.flatMap((controller) => howLines(controller).map((line) => line.icon)));
    expect(icons.size).toBe(8);
    for (const icon of icons) {
      const drawing = howIcon(icon);
      expect(drawing.length).toBeGreaterThan(20);
      for (const used of drawing.match(/class="([^"]+)"/g) ?? []) {
        expect(used).toMatch(/^class="ride__ico-(line|dim|fill|fill-line|text)"$/);
      }
      expect(drawing).not.toMatch(/#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?)\(|fill="|stroke="|style=|<script|on[a-z]+=/i);
    }
  });
});

describe('Last Ride view, first minute: the page', () => {
  const html = readFileSync('apps/last-ride/index.html', 'utf8');
  const css = readFileSync('apps/last-ride/src/view/last-ride.css', 'utf8');
  const section = (id: string): string => {
    const from = html.indexOf(`<section id="${id}"`);
    expect(from).toBeGreaterThan(-1);
    return html.slice(from, html.indexOf('</section>', from));
  };

  it('opens the controller step from the title, not the race', () => {
    const title = section('title');
    expect(title).toContain('<button id="choose" class="ride__btn ride__btn--main" type="button">Choose your controller</button>');
    expect(title).not.toContain('Start the race');
    expect(title.match(/ride__btn--main/g)?.length).toBe(1);
    const steps = title.slice(title.indexOf('<ol class="ride__steps"'), title.indexOf('</ol>'));
    expect(steps.match(/<li>/g)?.length).toBe(3);
    expect(steps).toMatch(/<b>Scan<\/b>[\s\S]*<b>Hold<\/b>[\s\S]*<b>Race\.<\/b>/);
    expect(title).toContain('No phone? Borrow a ghost one, or use the keyboard.');
  });

  it('keeps every line of the first minute short: twelve words at most', () => {
    const title = section('title');
    const lines = [
      /<p class="ride__lead">([\s\S]*?)<\/p>/.exec(title)?.[1] ?? '',
      /<p class="ride__note">([\s\S]*?)<\/p>/.exec(title)?.[1] ?? '',
      /<p id="choose-line"[^>]*>([\s\S]*?)<\/p>/.exec(html)?.[1] ?? '',
      ...[...title.slice(title.indexOf('<ol class="ride__steps"'), title.indexOf('</ol>')).matchAll(/<li>([\s\S]*?)<\/li>/g)].map((found) => found[1] ?? ''),
    ].map(plain);
    expect(lines.length).toBe(6);
    for (const line of lines) {
      checkVoice(line);
      expect(words(line)).toBeLessThanOrEqual(MAX_LINE_WORDS);
    }
  });

  it('names Kiro once on a screen at most, and never the old product name in new words', () => {
    for (const id of ['title', 'howto', 'paused', 'finished', 'over']) {
      expect((plain(section(id)).match(/\bKiro\b/g) ?? []).length).toBeLessThanOrEqual(1);
    }
    expect(plain(section('title'))).toContain('You are Kiro, the ghost in the coffin kart.');
    for (const id of ['title', 'howto', 'finished', 'over']) expect(plain(section(id))).not.toMatch(/Planchette/);
  });

  it('keeps the keyboard in plain sight on the controller step', () => {
    expect(html).toContain('<button id="keys-instead" class="ride__btn ride__skip" type="button" hidden>Drive with the keyboard instead</button>');
    expect(html).toMatch(/<p id="choose-line"[^>]*>Choose your controller: a phone, a ghost phone, or the keyboard\.<\/p>/);
    // Both come after the kit's layer, so they are drawn over it and Tab reaches them after it.
    expect(html.indexOf('id="choose-line"')).toBeGreaterThan(html.indexOf('id="pairing"'));
    expect(html.indexOf('id="keys-instead"')).toBeGreaterThan(html.indexOf('id="pairing"'));
  });

  it('has the how-to lines over the countdown, with nothing to press', () => {
    const from = html.indexOf('<aside id="coach"');
    expect(from).toBeGreaterThan(-1);
    const coach = html.slice(from, html.indexOf('</aside>', from));
    expect(coach).toContain('class="ride__coach"');
    expect(coach).toContain('hidden');
    expect(coach).toContain('<ol id="coach-lines" class="ride__how-lines"></ol>');
    expect(coach).not.toMatch(/<button|<a /);
    // It never takes a click from the race under it, and it only fades and slides.
    const rule = /\.ride__coach\s*{([^}]*)}/.exec(css)?.[1] ?? '';
    expect(rule).toContain('pointer-events: none;');
    expect(rule).not.toMatch(/animation|transition/);
    const asked = css.slice(css.indexOf('@media (prefers-reduced-motion: no-preference)'));
    expect(asked).toMatch(/\.ride__coach\s*{\s*animation: ride-panel-in 260ms var\(--ease\);/);
    expect(asked).toMatch(/\.ride__coach\[data-leaving\]\s*{\s*transition: opacity 320ms var\(--ease\);/);
    // Big enough to read at a glance: the root is 18 px.
    expect(/\.ride__coach \.ride__how-line\s*{[^}]*font-size: ([\d.]+)rem;/.exec(css)?.[1]).toBe('1.5');
  });

  it('starts the race by itself once a controller is chosen', () => {
    const app = readFileSync('apps/last-ride/src/view/app.ts', 'utf8');
    const body = (name: string): string => {
      const from = app.indexOf(`function ${name}(`);
      expect(from).toBeGreaterThan(-1);
      return app.slice(from, app.indexOf('\n  }\n', from));
    };
    expect(body('keysInstead')).toContain('begin();');
    expect(body('choose')).toContain('begin();');
    // A phone waits for the kit's "It moves." to lift, so the countdown is not hidden under it.
    expect(app).toContain("else if (setup.step === 'howto') ui.afterPairing(begin);");
    expect(body('go')).toContain('ui.setCoach(controller);');
    // A race that is held is not started over: it keeps the card with "Carry on".
    expect(body('begin')).toContain("screen !== 'paused'");
    expect(body('applySetup')).toContain("screen !== 'paused' && !note");
  });

  it('has one how-to card with one main button and a way back to the choice', () => {
    const card = section('howto');
    for (const id of ['howto-name', 'howto-with', 'howto-note', 'howto-lines', 'howto-hint', 'start', 'howto-change']) {
      expect(card).toContain(`id="${id}"`);
    }
    expect(card).toContain('>How to drive<');
    expect(card).toContain('<button id="start" class="ride__btn ride__btn--main" type="button">Start the race</button>');
    expect(card).toContain('>Change controller<');
    expect(card.match(/ride__btn--main/g)?.length).toBe(1);
  });

  it('offers ride again, change controller, Clicker and home on both end screens', () => {
    for (const id of ['finished', 'over']) {
      const end = section(id);
      expect(end.match(/ride__btn--main/g)?.length).toBe(1);
      expect(end).toContain(`<button id="${id}-again" class="ride__btn ride__btn--main" type="button">Ride again</button>`);
      expect(end).toContain(`<button id="${id}-change" class="ride__btn ride__btn--quiet" type="button">Change controller</button>`);
      expect(end).toContain('<a class="ride__link" href="/apps/clicker/">Try Clicker next</a>');
      expect(end).toContain('<a class="ride__link" href="/">Home</a>');
    }
  });

  it('marks the player in the results from the row, not from the name in it', () => {
    const overlays = readFileSync('apps/last-ride/src/view/overlays.ts', 'utf8');
    expect(overlays).toContain("if (row.player) item.setAttribute('aria-current', 'true');");
    expect(overlays).not.toMatch(/row\.name\s*===|=== 'You'|=== 'Kiro'/);
  });

  it('puts the three steps away while "All controls" is open, so the title fits', () => {
    expect(css).toMatch(/\.ride__col:has\(\.ride__all:not\(\[hidden\]\)\) \.ride__steps,\s*\.ride__col:has\(\.ride__all:not\(\[hidden\]\)\) \.ride__note\s*{\s*display: none;/);
  });

  it('lists the C and V keys under "All controls"', () => {
    const all = html.slice(html.indexOf('<dl id="keys-all"'), html.indexOf('</dl>'));
    expect(all).toMatch(/<dt><kbd>C<\/kbd><\/dt>\s*<dd>View: /);
    expect(all).toMatch(/<dt><kbd>V<\/kbd><\/dt>\s*<dd>Night look: /);
    for (const key of ['Enter', 'P', 'R', 'M', 'Space']) expect(all).toContain(`<kbd>${key}</kbd>`);
  });

  it('sets the how-to text and the steps at 18 px or more', () => {
    // The page's root size is 18 px, so 1rem is 18 px.
    expect(css).toMatch(/html,\s*body\s*{[^}]*font-size: 18px;/);
    const size = (selector: string): number => {
      const rule = new RegExp(`${selector.replace(/[.]/g, '\\.')}\\s*{([^}]*)}`).exec(css)?.[1] ?? '';
      const found = /font-size: ([\d.]+)rem;/.exec(rule);
      return found ? Number(found[1]) : 1; // no size of its own: it takes the root's
    };
    for (const selector of ['.ride__how-line', '.ride__steps', '.ride__link', '.ride__choose-line', '.ride__note']) {
      expect(size(selector)).toBeGreaterThanOrEqual(1);
    }
  });
});
