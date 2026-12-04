// Landing page entry. The words, links and card pictures are plain HTML in
// index.html and its styles are linked there (site/site.css). This file loads
// the fonts and adds the two parts that are built in code: the hero picture
// and the code sample. See .kiro/specs/site/design.md.

import '@fontsource-variable/fraunces/full.css';
import '@fontsource/ibm-plex-sans/400.css';
import '@fontsource/ibm-plex-sans/500.css';
import '@fontsource/ibm-plex-sans/600.css';
import '@fontsource/ibm-plex-mono/400.css';
import '@fontsource/ibm-plex-mono/500.css';

import { mountSeance } from './hero/render';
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
