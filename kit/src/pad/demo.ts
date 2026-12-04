// A small stand-in screen that lives in the phone page, for /kit/pad/?demo=last-ride and
// ?demo=clicker. It speaks the real protocol over a loopback channel, so the page can be
// looked at and prodded with no second device. It is not the kit's screen side and not
// either app: just enough to make every part of the pad show something.
// Spec: .kiro/specs/kit-pad/ (requirement 12.5).

import { PROTOCOL_VERSION, decode, encode, type ScreenMessage } from '../protocol';
import type { Channel, DisplayPatch, PadLayout } from '../types';
import { loopbackPair, type TransportFactory } from './kit-adapter';
import type { DemoName } from './query';
import { CLICKER_LAYOUT, LAST_RIDE_LAYOUT } from './sample-layouts';

const TICK_MS = 100;
/** m/s², the kit's default shake threshold (DEFAULT_TUNING.shakeThreshold). */
const SHAKE = 14;
const LAPS = 3;
const LAP_LENGTH = 1500;

const NOTES: readonly string[] = [
  'Open with the table. One phone, one screen, nothing to install.',
  'Hold the phone like a remote. The dot follows where you point.',
  'Hold Spotlight to dim the room around the dot. Hold Ink to draw.',
  'If the dot drifts, point at the middle of the screen and tap Recenter.',
  'Last slide. Thank the spirits and put the phone down.\n\nThese notes scroll, so a long one is fine. Drag here with a thumb and the buttons below stay where they are.\n\nNothing on this page leaves the phone except motion and taps.',
];

/** A picture drawn here, so the "next slide" read-out has something to show. */
function slideThumb(n: number): string {
  const css = getComputedStyle(document.documentElement);
  const token = (name: string): string => css.getPropertyValue(name).trim();
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 90">` +
    `<rect width="160" height="90" fill="${token('--ink-3')}"/>` +
    `<rect x="14" y="16" width="70" height="8" rx="4" fill="${token('--bone')}"/>` +
    `<rect x="14" y="34" width="110" height="5" rx="2.5" fill="${token('--bone-dim')}"/>` +
    `<rect x="14" y="46" width="92" height="5" rx="2.5" fill="${token('--bone-dim')}"/>` +
    `<text x="146" y="80" text-anchor="end" font-family="monospace" font-size="20" fill="${token('--spectral')}">${n}</text>` +
    `</svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

function clock(ms: number): string {
  const s = Math.floor(ms / 1000);
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

/** Runs the screen end of a linked pair until that end closes. */
function runScreen(end: Channel, name: DemoName): void {
  const layout: PadLayout = name === 'last-ride' ? LAST_RIDE_LAYOUT : CLICKER_LAYOUT;
  const app = name === 'last-ride' ? 'Last Ride' : 'Clicker';
  const send = (msg: ScreenMessage): void => end.send(encode(msg));
  const held = new Set<string>();
  let greeted = false;
  let speed = 0;
  let boost = 0;
  let boostFlash = 0;
  let distance = 0;
  let slide = 1;
  let elapsed = 0;
  let shown: DisplayPatch = {};

  const show = (patch: DisplayPatch): void => {
    const changed: DisplayPatch = {};
    let any = false;
    for (const [id, value] of Object.entries(patch)) {
      if (shown[id] !== value) {
        changed[id] = value;
        any = true;
      }
    }
    if (!any) return;
    shown = { ...shown, ...changed };
    send({ k: 'display', patch: changed });
  };

  const showAll = (): void => {
    if (name === 'last-ride') {
      const place = speed >= 110 ? '1st' : speed >= 80 ? '2nd' : speed >= 40 ? '3rd' : '5th';
      const lap = 1 + (Math.floor(distance / LAP_LENGTH) % LAPS);
      const status =
        boostFlash > 0
          ? 'Soul boost.'
          : held.has('brake')
            ? 'Braking.'
            : boost >= 1
              ? 'Boost is full. Shake to spend it.'
              : held.has('gas')
                ? 'Rolling.'
                : 'Hold Gas to roll.';
      show({
        place: `${place} of 8`,
        lap: `Lap ${lap} / ${LAPS}`,
        speed: `${Math.round(speed)} mph`,
        boost: Math.round(boost * 100) / 100,
        status,
      });
    } else {
      show({
        slide: `${slide} / ${NOTES.length}`,
        timer: clock(elapsed),
        next: slide < NOTES.length ? slideThumb(slide + 1) : '',
        notes: NOTES[slide - 1] ?? '',
      });
    }
  };

  const timer = setInterval(() => {
    if (!greeted) return;
    elapsed += TICK_MS;
    if (name === 'last-ride') {
      const push = held.has('brake') ? -6 : held.has('gas') ? 2.5 : -0.8;
      // Top speed is 120; a spent boost can carry it past that for a moment.
      speed = Math.max(0, speed > 120 ? speed - 1.5 : Math.min(120, speed + push));
      if (held.has('gas')) boost = Math.min(1, boost + 0.012);
      boostFlash = Math.max(0, boostFlash - TICK_MS);
      distance += speed * (TICK_MS / 1000);
    }
    showAll();
  }, TICK_MS);

  /** A shake, or a click on the meter, empties the boost. A full one gives a push. */
  const spendBoost = (): void => {
    if (!greeted || boost <= 0) return;
    if (boost >= 1) {
      speed = Math.min(160, speed + 40);
      boostFlash = 2000;
      send({ k: 'vibrate', pattern: [30, 30, 60] });
    }
    boost = 0;
    showAll();
  };
  const onPoke = (event: Event): void => {
    if (event.target instanceof Element && event.target.closest('[data-display="boost"]') !== null) spendBoost();
  };
  if (name === 'last-ride') document.addEventListener('pointerdown', onPoke);

  end.onClose(() => {
    clearInterval(timer);
    document.removeEventListener('pointerdown', onPoke);
  });
  end.onMessage((text) => {
    const result = decode(text);
    if (!result.ok) return;
    const msg = result.msg;
    if (msg.k === 'hello') {
      greeted = true;
      shown = {};
      send({ k: 'welcome', v: PROTOCOL_VERSION, app, layout });
      showAll();
    } else if (msg.k === 'motion') {
      const { ax, ay, az } = msg.frame;
      if (name === 'last-ride' && Math.hypot(ax, ay, az) >= SHAKE) spendBoost();
    } else if (msg.k === 'zone') {
      if (msg.phase === 'down') {
        held.add(msg.id);
        send({ k: 'vibrate', pattern: 15 });
      } else if (msg.phase === 'up') {
        held.delete(msg.id);
      } else if (msg.id === 'next') {
        slide = Math.min(NOTES.length, slide + 1);
      } else if (msg.id === 'prev') {
        slide = Math.max(1, slide - 1);
      } else if (msg.id === 'recenter') {
        send({ k: 'vibrate', pattern: [20, 40, 20] });
      }
      showAll();
    }
  });
}

/** A transport whose `join` always finds the in-page screen. */
export function demoTransport(name: DemoName): TransportFactory {
  return () => ({
    host: () => Promise.reject(new Error('[planchette] the demo transport only joins')),
    join: () => {
      const [screenEnd, phoneEnd] = loopbackPair();
      runScreen(screenEnd, name);
      return Promise.resolve(phoneEnd);
    },
  });
}
