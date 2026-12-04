// The one place the presenter screen touches the deck logic and the PDF code (issue #8).
// Nothing else in view/ may import from ../logic or ../pdf; a test checks that.
//
// The logic folder is pure and small, so it is imported directly. The pdf barrel
// pulls in pdf.js, so it stays behind a lazy import() and is only downloaded
// when a deck is opened.

import { notesKey, type Notes } from '../logic';
import type { LoadedPdf, PdfSource } from '../pdf';
// A pure file with no pdf.js in it, so this import does not defeat the lazy one below.
import { THUMBNAIL_MAX_CHARS } from '../pdf/thumbnail-ladder';
import type { LoadStage } from './loader';

/** Deck, notes, timer and ink functions. */
export * as logic from '../logic';
export type { Deck, InkPoint, InkState, Notes, NotesStorage, Stroke, Timer } from '../logic';

/** An open deck: page count, a hash for storing notes, and the two render calls. */
export type LoadedDeck = LoadedPdf;
export type DeckSource = PdfSource;

/** A failure whose message is written for the presenter and safe to show. */
export class DeckOpenError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DeckOpenError';
  }
}

export const MESSAGE_NOT_A_PDF = 'That is not a PDF. Drop a .pdf file, or try the sample deck.';
export const MESSAGE_WOULD_NOT_OPEN = 'That file would not open. Try another PDF, or the sample deck.';
export const MESSAGE_NO_READER = 'The PDF reader did not load. Reload the page and try again.';

/** Told when opening moves on: first the reader code loads, then the file is read. */
export type StageListener = (stage: LoadStage) => void;
const noStage: StageListener = () => undefined;

async function pdfCode(): Promise<typeof import('../pdf')> {
  try {
    return await import('../pdf');
  } catch {
    throw new DeckOpenError(MESSAGE_NO_READER);
  }
}

/** Open a PDF the presenter dropped or chose. It is read in this tab and goes nowhere else. */
export async function openDeck(source: DeckSource, onStage: StageListener = noStage): Promise<LoadedDeck> {
  onStage('reader');
  const pdf = await pdfCode();
  onStage('file');
  return pdf.loadPdf(source);
}

const builtIn = new WeakMap<LoadedDeck, Notes>();

/** Open the sample deck that ships with the app. It comes with speaker notes. */
export async function openSampleDeck(onStage: StageListener = noStage): Promise<LoadedDeck> {
  onStage('reader');
  const pdf = await pdfCode();
  onStage('file');
  const deck = await pdf.loadSampleDeck();
  builtIn.set(deck, pdf.sampleDeckNotes());
  return deck;
}

/** The notes that came with a deck, or null. Only the sample deck has any. */
export function builtInNotes(deck: LoadedDeck): Notes | null {
  return builtIn.get(deck) ?? null;
}

/** The notes to open a deck with: the presenter's own saved notes win over the built-in ones. */
export function startingNotes(saved: Notes, withDeck: Notes | null): Notes {
  if (withDeck === null || Object.keys(saved.bySlide).length > 0) return saved;
  return withDeck;
}

/** One sentence for the start screen: the loader's own words when it has them. */
export function deckErrorMessage(error: unknown): string {
  if (error instanceof Error && (error.name === 'PdfLoadError' || error.name === 'DeckOpenError') && error.message !== '') {
    return error.message;
  }
  return MESSAGE_WOULD_NOT_OPEN;
}

/** True when a dropped file is worth handing to the PDF reader. */
export function looksLikePdf(file: { readonly name: string; readonly type: string }): boolean {
  return file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
}

/**
 * The thumbnail to send to the phone, or '' when it is too long to send.
 * One message that is too big closes the connection, so a missing picture is the better fault.
 */
export function phoneThumbnail(url: string): string {
  return url.length <= THUMBNAIL_MAX_CHARS ? url : '';
}

/** Every stored set of notes has a key that starts with this. */
export const NOTES_KEY_PREFIX = notesKey('');
