// Clicker: a presentation remote built on the Planchette kit.
// This file only loads the fonts and styles and switches between the two screens.

import '@fontsource-variable/fraunces/index.css';
import '@fontsource/ibm-plex-sans/400.css';
import '@fontsource/ibm-plex-sans/500.css';
import '@fontsource/ibm-plex-mono/400.css';
import '@fontsource/ibm-plex-mono/500.css';
import '../../../kit/styles/tokens.css';
import './view/clicker.css';

import type { LoadedDeck } from './view/adapter';
import { openPresenter } from './view/presenter';
import { openStartScreen } from './view/start-screen';

const root = document.getElementById('app');

function showStart(app: HTMLElement): void {
  const start = openStartScreen({
    root: app,
    onDeck: (deck: LoadedDeck) => {
      start.close();
      openPresenter({ root: app, deck, onClose: () => showStart(app) });
    },
  });
}

// A file dropped anywhere but the start screen must not make the browser leave the page.
for (const type of ['dragover', 'drop'] as const) {
  window.addEventListener(type, (event) => {
    if (event.dataTransfer?.types.includes('Files') === true) event.preventDefault();
  });
}

if (root !== null) showStart(root);
