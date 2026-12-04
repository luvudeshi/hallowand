// The screens over the canvas: title, paused, finished, game over, the small
// bar of race buttons and the live region. The markup is in index.html; this
// file shows and hides it and fills in the words. All copy follows the voice in
// .kiro/steering/design.md: sentence case, calm, and every problem says what to do.

import { formatDistance, formatLap, formatTime, ordinal } from './hud';
import type { RideStanding } from './ride';
import type { Screen } from './screens';

export interface OverlayHandlers {
  start(): void;
  resume(): void;
  pause(): void;
  restart(): void;
  toggleSound(): void;
  summon(): void;
  keysInstead(): void;
}

export interface RaceResult {
  place: number;
  time: number;
  best: number | null; // the best time after this race
  newBest: boolean;
  standings: readonly RideStanding[];
}

export type PhoneState = 'none' | 'asking' | 'connected' | 'lost' | 'failed';

export interface Overlays {
  readonly canvas: HTMLCanvasElement;
  readonly pairing: HTMLElement; // where the kit draws its pairing overlay
  show(screen: Screen): void;
  setResult(result: RaceResult): void;
  setOver(distance: number, lap: number, laps: number): void;
  setSound(on: boolean): void;
  setPhone(state: PhoneState): void;
  /**
   * 'asking': the kit's pairing overlay is up, with a way back to the keyboard.
   * 'live': a pad is connected; the layer stays for the ghost phone and notices.
   * 'closed': the layer is put away.
   */
  setPairing(mode: 'closed' | 'asking' | 'live'): void;
  /** Put a line in the live region for screen readers. */
  say(text: string): void;
}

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
  const sound = find(root, 'sound', HTMLButtonElement);
  const summon = find(root, 'summon', HTMLButtonElement);
  const keysInstead = find(root, 'keys-instead', HTMLButtonElement);
  const phoneLine = find(root, 'phone-line', HTMLElement);
  const phoneNote = find(root, 'phone-note', HTMLElement);
  const finishedName = find(root, 'finished-name', HTMLElement);
  const finishedTime = find(root, 'finished-time', HTMLElement);
  const finishedTable = find(root, 'finished-table', HTMLElement);
  const overLine = find(root, 'over-line', HTMLElement);
  if (!canvas || !pairing || !say || !bar || !panels.title || !panels.paused || !panels.finished || !panels.over) return null;

  const click = (id: string, run: () => void): void => {
    const button = find(root, id, HTMLButtonElement);
    button?.addEventListener('click', () => {
      // Let go of the button, so Space and Enter go to the game and not to it.
      button.blur();
      run();
    });
  };
  click('start', handlers.start);
  click('resume', handlers.resume);
  click('bar-pause', handlers.pause);
  click('bar-again', handlers.restart);
  click('paused-again', handlers.restart);
  click('finished-again', handlers.restart);
  click('over-again', handlers.restart);
  click('sound', handlers.toggleSound);
  click('summon', handlers.summon);
  click('keys-instead', handlers.keysInstead);

  let pairingOpen = false;

  return {
    canvas,
    pairing,

    show(screen) {
      for (const name of Object.keys(panels) as Exclude<Screen, 'racing'>[]) {
        const panel = panels[name];
        if (panel) panel.hidden = name !== screen;
      }
      bar.hidden = screen !== 'racing';
      if (screen === 'racing' || pairingOpen) return;
      // Move focus to the screen's main button, so Enter does the obvious thing.
      const main = panels[screen]?.querySelector('.ride__btn--main');
      if (main instanceof HTMLElement) main.focus({ preventScroll: true });
    },

    setResult(result) {
      if (finishedName) finishedName.textContent = result.place === 1 ? 'First across the line.' : `You finished ${ordinal(result.place)}.`;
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
      if (overLine) overLine.textContent = `You made it ${formatDistance(distance)}, lap ${formatLap(lap, laps)}. Light them again and ride.`;
    },

    setSound(on) {
      if (!sound) return;
      sound.textContent = on ? 'Sound on' : 'Sound off';
      sound.setAttribute('aria-pressed', on ? 'true' : 'false');
    },

    setPhone(state) {
      if (phoneLine) phoneLine.hidden = state !== 'connected';
      if (summon) {
        summon.hidden = state === 'connected';
        summon.textContent = state === 'lost' ? 'Summon your phone again' : 'Summon your phone';
      }
      if (!phoneNote) return;
      const notes: Record<PhoneState, string> = {
        none: '',
        asking: '',
        connected: 'Hold gas on the phone to start.',
        lost: 'The phone has gone quiet. Arrow keys or WASD will drive, or summon it again.',
        failed: 'No phone at the table yet. Arrow keys or WASD will drive.',
      };
      phoneNote.textContent = notes[state];
      phoneNote.hidden = notes[state] === '';
    },

    setPairing(mode) {
      pairingOpen = mode === 'asking';
      pairing.hidden = mode === 'closed';
      if (keysInstead) keysInstead.hidden = mode !== 'asking';
    },

    say(text) {
      say.textContent = text;
    },
  };
}
