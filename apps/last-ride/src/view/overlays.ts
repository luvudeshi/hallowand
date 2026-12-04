// The screens over the canvas: loader, title, the controller step, the "How to drive"
// card (over the countdown, or with a button when a race is held), paused, finished,
// game over, the small bar of race buttons and the live region.
// The markup is in index.html; this file shows and hides it and fills in the words.
// All copy follows the voice in .kiro/steering/design.md: sentence case, calm, and
// every problem says what to do.

import { formatDistance, formatLap, formatTime, ordinal } from './hud';
import { hudLive } from './hud-live';
import { finishLoader } from './hud-loader';
import { howIcon } from './howto-icons';
import type { RideStanding } from './ride';
import { OVER_LINE, resultLine } from './screens';
import type { Screen } from './screens';
import { HOW_WITH, NO_SETUP, goHint, goLabel, howLines } from './setup';
import type { Controller, Setup } from './setup';

export interface OverlayHandlers {
  /** The title's main button: open the controller step. */
  choose(): void;
  /** The main button of the "How to drive" card: start the race, or carry on. */
  go(): void;
  /** "Change controller", on the how-to card and the end screens. */
  change(): void;
  /** "Drive with the keyboard instead". */
  keysInstead(): void;
  resume(): void;
  pause(): void;
  restart(): void;
  toggleSound(): void;
}

export interface RaceResult {
  place: number;
  time: number;
  best: number | null; // the best time after this race
  newBest: boolean;
  standings: readonly RideStanding[];
}

export interface Overlays {
  readonly canvas: HTMLCanvasElement;
  readonly pairing: HTMLElement; // where the kit draws its pairing overlay
  show(screen: Screen): void;
  /**
   * The first-minute layer over the screen: the controller step or the how-to card.
   * `note` is one more line on the card, for when no phone could be asked for.
   * `quiet` leaves the how-to card undrawn: the race is about to start by itself.
   */
  setSetup(setup: Setup, note?: string, quiet?: boolean): void;
  /** Run once the kit's pairing overlay has lifted ("It moves." has been read), or after a short wait. */
  afterPairing(run: () => void): void;
  /** The how-to lines over the countdown, with no button. `null` fades them out. */
  setCoach(controller: Controller | null): void;
  setResult(result: RaceResult): void;
  setOver(distance: number, lap: number, laps: number): void;
  setSound(on: boolean): void;
  /** A pad is connected: the canvas hints then speak of the phone, not the keys. */
  setPhone(connected: boolean): void;
  /** Show or put away the layer the kit draws in: its pairing overlay, the ghost phone, its notices. */
  setPairing(open: boolean): void;
  /** Put a line in the live region for screen readers. */
  say(text: string): void;
}

const SVG_NS = 'http://www.w3.org/2000/svg';

function find<T extends HTMLElement>(root: ParentNode, id: string, kind: new () => T): T | null {
  const node = root.querySelector(`#${id}`);
  return node instanceof kind ? node : null;
}

/** Wire up the screens. Returns null if index.html is not the page this was written for. */
export function makeOverlays(root: HTMLElement, handlers: OverlayHandlers): Overlays | null {
  const canvas = find(root, 'road', HTMLCanvasElement);
  const pairing = find(root, 'pairing', HTMLElement);
  const say = find(root, 'say', HTMLElement);
  const bar = find(root, 'bar', HTMLElement);
  const panels: Record<Exclude<Screen, 'racing'>, HTMLElement | null> = {
    title: find(root, 'title', HTMLElement),
    paused: find(root, 'paused', HTMLElement),
    finished: find(root, 'finished', HTMLElement),
    over: find(root, 'over', HTMLElement),
  };
  const howto = find(root, 'howto', HTMLElement);
  const howtoWith = find(root, 'howto-with', HTMLElement);
  const howtoNote = find(root, 'howto-note', HTMLElement);
  const howtoLines = find(root, 'howto-lines', HTMLElement);
  const howtoHint = find(root, 'howto-hint', HTMLElement);
  const go = find(root, 'start', HTMLButtonElement);
  const coach = find(root, 'coach', HTMLElement);
  const coachLines = find(root, 'coach-lines', HTMLElement);
  const chooseLine = find(root, 'choose-line', HTMLElement);
  const keysInstead = find(root, 'keys-instead', HTMLButtonElement);
  const soundButtons = [find(root, 'sound', HTMLButtonElement), find(root, 'paused-sound', HTMLButtonElement)];
  const keysToggle = find(root, 'keys-toggle', HTMLButtonElement);
  const keysAll = find(root, 'keys-all', HTMLElement);
  const finishedName = find(root, 'finished-name', HTMLElement);
  const finishedLine = find(root, 'finished-line', HTMLElement);
  const finishedTime = find(root, 'finished-time', HTMLElement);
  const finishedTable = find(root, 'finished-table', HTMLElement);
  const overLine = find(root, 'over-line', HTMLElement);
  if (!canvas || !pairing || !say || !bar || !howto || !go || !panels.title || !panels.paused || !panels.finished || !panels.over) {
    finishLoader(); // never leave the loader over a page that cannot start
    return null;
  }
  // The same three, known to be there, for the functions below.
  const goButton = go;
  const raceBar = bar;
  const howCard = howto;

  const click = (id: string, run: () => void): void => {
    const button = find(root, id, HTMLButtonElement);
    button?.addEventListener('click', () => {
      // Let go of the button, so Space and Enter go to the game and not to it.
      button.blur();
      run();
    });
  };
  click('choose', handlers.choose);
  click('start', handlers.go);
  click('howto-change', handlers.change);
  click('finished-change', handlers.change);
  click('over-change', handlers.change);
  click('keys-instead', handlers.keysInstead);
  click('resume', handlers.resume);
  click('bar-pause', handlers.pause);
  click('bar-again', handlers.restart);
  click('paused-again', handlers.restart);
  click('finished-again', handlers.restart);
  click('over-again', handlers.restart);
  click('sound', handlers.toggleSound);
  click('paused-sound', handlers.toggleSound);

  // "All controls" opens the full list in place and closes it again. Focus stays on the button.
  keysToggle?.addEventListener('click', () => {
    if (!keysAll) return;
    const open = keysAll.hidden;
    keysAll.hidden = !open;
    keysToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    keysToggle.textContent = open ? 'Fewer controls' : 'All controls';
  });

  let screen: Screen = 'title';
  let setup: Setup = NO_SETUP;
  let shownCard = ''; // which how-to card is drawn, so its lines are built once
  let quietCard = false; // the how-to step is passing by: no card, the race is about to start
  let coachGone = 0; // the timer that puts the countdown card away after its fade
  const KIT_WAIT_MS = 2000; // the kit holds "It moves." for about a second, then lifts
  const COACH_FADE_MS = 340;

  /** The lines for a controller: a small drawing and a few words each. */
  function linesFor(controller: Controller): HTMLElement[] {
    return howLines(controller).map((line) => {
      const item = document.createElement('li');
      item.className = 'ride__how-line';
      const icon = document.createElementNS(SVG_NS, 'svg');
      icon.setAttribute('class', 'ride__ico');
      icon.setAttribute('viewBox', '0 0 48 48');
      icon.setAttribute('aria-hidden', 'true');
      icon.innerHTML = howIcon(line.icon); // our own fixed drawings, see howto-icons.ts
      const text = document.createElement('span');
      text.textContent = line.text;
      item.append(icon, text);
      return item;
    });
  }

  /** Put the keyboard button right under the kit's own buttons, so the choices read as one list. */
  function placeChoice(): void {
    if (!keysInstead || keysInstead.hidden) return;
    const row = pairing?.querySelector('.pl-pair__actions');
    const box = row instanceof HTMLElement && !row.hidden ? row.getBoundingClientRect() : null;
    const frame = root.getBoundingClientRect();
    const gap = 12;
    const fits = box !== null && box.width > 0 && box.bottom + gap + keysInstead.offsetHeight <= frame.bottom - 8 && box.left + keysInstead.offsetWidth <= frame.right - 8;
    if (box && fits) {
      keysInstead.style.left = `${Math.round(box.left - frame.left)}px`;
      keysInstead.style.top = `${Math.round(box.bottom - frame.top + gap)}px`;
      keysInstead.dataset.placed = 'row';
    } else {
      // No room under the kit's buttons, or the kit has not drawn them: the bottom edge, in the middle.
      keysInstead.style.left = '';
      keysInstead.style.top = '';
      delete keysInstead.dataset.placed;
    }
  }
  window.addEventListener('resize', placeChoice);

  function drawCard(): void {
    const paused = screen === 'paused';
    goButton.textContent = goLabel(paused);
    if (howtoHint) howtoHint.textContent = goHint(setup.controller, paused);
    if (shownCard === setup.controller) return;
    shownCard = setup.controller;
    if (howtoWith) howtoWith.textContent = HOW_WITH[setup.controller];
    howtoLines?.replaceChildren(...linesFor(setup.controller));
  }

  /** Show the screen, or the layer over it, and move focus to the one main button. */
  function render(focus: boolean): void {
    const layer = setup.step;
    hudLive.screen = screen;
    for (const name of Object.keys(panels) as Exclude<Screen, 'racing'>[]) {
      const panel = panels[name];
      // A screen under the layer is put away, so Tab and screen readers cannot reach it.
      if (panel) panel.hidden = name !== screen || layer !== 'none';
    }
    raceBar.hidden = screen !== 'racing' || layer !== 'none';
    howCard.hidden = layer !== 'howto' || quietCard;
    if (chooseLine) chooseLine.hidden = layer !== 'choose';
    if (keysInstead) keysInstead.hidden = layer !== 'choose';
    if (layer === 'howto' && !quietCard) drawCard();
    if (layer === 'choose') {
      placeChoice();
      // The kit draws its buttons a moment after it is asked, and its overlay eases in.
      window.requestAnimationFrame(placeChoice);
      for (const wait of [120, 450, 1000, 2500]) window.setTimeout(placeChoice, wait);
    }
    if (!focus || (layer === 'howto' && quietCard)) return;
    if (layer === 'choose') {
      // Whoever came here with the keyboard can go on with it: Enter picks the keyboard,
      // and Shift+Tab reaches the kit's own button. Nothing else on this step has focus.
      keysInstead?.focus({ preventScroll: true });
      return;
    }
    const main = layer === 'howto' ? goButton : screen === 'racing' ? null : panels[screen]?.querySelector('.ride__btn--main');
    if (main instanceof HTMLElement) main.focus({ preventScroll: true });
  }

  return {
    canvas,
    pairing,

    show(next) {
      screen = next;
      render(true);
    },

    setSetup(next, note, quiet = false) {
      setup = next;
      quietCard = quiet;
      if (howtoNote) {
        howtoNote.textContent = note ?? '';
        howtoNote.hidden = !note;
      }
      render(true);
    },

    afterPairing(run) {
      const from = performance.now();
      const look = (): void => {
        const kit = pairing.querySelector('.pl-overlay');
        const up = !pairing.hidden && kit instanceof HTMLElement && !kit.hidden;
        if (up && performance.now() - from < KIT_WAIT_MS) window.setTimeout(look, 40);
        else run();
      };
      look();
    },

    setCoach(controller) {
      if (!coach || !coachLines) return;
      window.clearTimeout(coachGone);
      if (controller) {
        coachLines.replaceChildren(...linesFor(controller));
        delete coach.dataset.leaving;
        coach.hidden = false;
        return;
      }
      if (coach.hidden) return;
      coach.dataset.leaving = 'true';
      coachGone = window.setTimeout(() => {
        coach.hidden = true;
        delete coach.dataset.leaving;
      }, COACH_FADE_MS);
    },

    setResult(result) {
      if (finishedName) finishedName.textContent = result.place === 1 ? 'First across the line.' : `You finished ${ordinal(result.place)}.`;
      if (finishedLine) finishedLine.textContent = resultLine(result.place, result.standings.length || 8);
      if (finishedTime) {
        const time = `Time ${formatTime(result.time)}.`;
        const best = result.newBest ? 'A new best time.' : result.best !== null ? `Best ${formatTime(result.best)}.` : '';
        finishedTime.textContent = `${time} ${best}`.trim();
      }
      if (finishedTable) {
        finishedTable.replaceChildren(
          ...result.standings.map((row) => {
            const item = document.createElement('li');
            item.className = 'ride__row';
            if (row.player) item.setAttribute('aria-current', 'true');
            const place = document.createElement('span');
            place.textContent = ordinal(row.place);
            const name = document.createElement('span');
            name.textContent = row.name;
            const time = document.createElement('span');
            time.textContent = row.time === null ? 'still riding' : formatTime(row.time);
            item.append(place, name, time);
            return item;
          }),
        );
      }
    },

    setOver(distance, lap, laps) {
      if (overLine) overLine.textContent = `You made it ${formatDistance(distance)}, lap ${formatLap(lap, laps)}. ${OVER_LINE}`;
    },

    setSound(on) {
      for (const sound of soundButtons) {
        if (!sound) continue;
        sound.textContent = on ? 'Sound on' : 'Sound off';
        sound.setAttribute('aria-pressed', on ? 'true' : 'false');
      }
    },

    setPhone(connected) {
      hudLive.phone = connected;
    },

    setPairing(open) {
      pairing.hidden = !open;
      placeChoice();
    },

    say(text) {
      say.textContent = text;
    },
  };
}
