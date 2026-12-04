// The sample deck for judges and first-time visitors. The file is made by scripts/make-sample-deck.mjs.
//
// It lives in apps/clicker/public/, which is not Vite's publicDir (that is <repo>/public), so it is
// imported as an asset: Vite serves it in dev and hashes it into the build.

import sampleDeckUrl from '../../public/sample-deck.pdf?url';
import { loadPdf, type LoadedPdf } from './load-pdf';
import { MESSAGE_SAMPLE_MISSING, PdfLoadError } from './pdf-load-error';

export const SAMPLE_DECK_URL: string = sampleDeckUrl;

export async function loadSampleDeck(): Promise<LoadedPdf> {
  let bytes: ArrayBuffer;
  try {
    const response = await fetch(SAMPLE_DECK_URL);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    bytes = await response.arrayBuffer();
  } catch (cause) {
    throw new PdfLoadError(MESSAGE_SAMPLE_MISSING, { cause });
  }
  return loadPdf(bytes);
}
