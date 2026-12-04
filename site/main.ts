// Landing page entry. The words, links and card pictures are plain HTML in
// index.html and its styles are linked there (site/site.css). This file loads
// the fonts and adds the parts that are built in code: the hero picture, the
// code sample with its copy button, the Last Ride picture when there is one,
// and the section reveals. See .kiro/specs/site/design.md.

import '@fontsource-variable/fraunces/full.css';
import '@fontsource/ibm-plex-sans/400.css';
import '@fontsource/ibm-plex-sans/500.css';
import '@fontsource/ibm-plex-sans/600.css';
import '@fontsource/ibm-plex-mono/400.css';
import '@fontsource/ibm-plex-mono/500.css';

import { mountSeance } from './hero/render';
import { mountCopy } from './sample/copy';
import { mountSample } from './sample/render';
// The sample is a real, type-checked file. The page shows its text and never runs it.
import sample from './sample/build-your-own.ts?raw';

const byId = (id: string): HTMLElement | null => document.getElementById(id);

const figure = byId('seance');
const stage = byId('seance-stage');
const readout = byId('seance-readout');
if (figure && stage && readout) mountSeance(figure, stage, readout);

const code = byId('sample');
if (code) mountSample(code, sample);

const copy = byId('sample-copy');
if (code && copy instanceof HTMLButtonElement) mountCopy(copy, code);

// The Last Ride picture. Put one file at site/shots/last-ride.png (or .webp,
// .jpg), 1280 x 720, and it takes the place of the drawn picture. With no
// file this list is empty and the drawing stays.
const rideShots = import.meta.glob<string>('./shots/last-ride.{png,webp,jpg}', { eager: true, query: '?url', import: 'default' });
const rideShot = Object.values(rideShots)[0];
const rideSlot = byId('last-ride-shot');
if (rideShot && rideSlot) {
  const picture = document.createElement('img');
  picture.className = 'card-shot';
  picture.src = rideShot;
  picture.width = 1280;
  picture.height = 720;
  picture.alt = 'Last Ride running: the coffin kart on a haunted road under a full moon, with rivals around it.';
  picture.decoding = 'async';
  rideSlot.replaceChildren(picture);
}

// Section reveals. The hidden state exists only under `reveal-on`, so with no
// script the page is whole. If the browser never says what is in view, the
// timer shows everything.
const blocks = [...document.querySelectorAll<HTMLElement>('.reveal')];
if ('IntersectionObserver' in window && blocks.length > 0) {
  const root = document.documentElement;
  let heard = false;
  const observer = new IntersectionObserver(
    (entries) => {
      heard = true;
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        entry.target.classList.add('is-seen');
        observer.unobserve(entry.target);
      }
    },
    { threshold: 0.1 },
  );
  root.classList.add('reveal-on');
  for (const block of blocks) observer.observe(block);
  window.setTimeout(() => {
    if (!heard) root.classList.remove('reveal-on');
  }, 2500);
}

// The tab icon and the browser's toolbar colour, drawn from the tokens so no
// colour is written here. Skipped when the tokens have not loaded.
const tokens = getComputedStyle(document.documentElement);
const token = (name: string): string => tokens.getPropertyValue(name).trim();
const ink = token('--ink');
const bone = token('--bone');
const spectral = token('--spectral');

if (ink && bone && spectral) {
  const icon =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">` +
    `<rect width="64" height="64" rx="14" fill="${ink}"/>` +
    `<path d="M32 8 C38 19 51 31 51 42 A19 19 0 0 1 13 42 C13 31 26 19 32 8 Z" fill="none" stroke="${bone}" stroke-width="3.5" stroke-linejoin="round"/>` +
    `<circle cx="32" cy="41" r="7.5" fill="none" stroke="${spectral}" stroke-width="3.5"/>` +
    `</svg>`;
  document.querySelector<HTMLLinkElement>('link[rel="icon"]')?.setAttribute('href', `data:image/svg+xml,${encodeURIComponent(icon)}`);

  const theme = document.createElement('meta');
  theme.name = 'theme-color';
  theme.content = ink;
  document.head.append(theme);
}
