// Entry point of Last Ride. Loads the styles and fonts, then starts the game.
import './view/last-ride.css';
import { startApp } from './view/app';
import { FONTS } from './view/palette';

const root = document.getElementById('app');

if (root) {
  // The HUD is drawn on a canvas, which does not ask for fonts by itself the way
  // page text does. Ask for them now; the HUD falls back until they arrive.
  if ('fonts' in document) {
    for (const font of [`700 60px ${FONTS.display}`, `500 18px ${FONTS.ui}`, `500 30px ${FONTS.mono}`]) {
      void document.fonts.load(font).catch(() => undefined);
    }
  }
  startApp(root);
} else {
  console.warn('[planchette] Last Ride: no #app element on the page, so the game cannot start.');
}
