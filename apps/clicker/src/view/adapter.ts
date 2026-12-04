// The one place the presenter screen touches the deck logic and the PDF code (issue #8).
// Nothing else in view/ may import from ../logic or ../pdf; a test checks that.
//
// Those folders are built on another branch. Vite's glob import returns an empty
// object when a file is not there, so this file type-checks and runs before they
// land, and finds the real modules with no edit once they do. Until then the
// stand-ins in ./stand-in/ fill in. Once issue #8 is on main, replace the lookup
// with plain imports and delete ./stand-in/ (clicker-view tasks.md, task 17).

import { createStandInDeck } from './stand-in/stand-in-deck';
import { standInLogic } from './stand-in/stand-in-logic';

// ---------------------------------------------------------------------------
// Types mirrored from .kiro/specs/clicker-logic/design.md
// ---------------------------------------------------------------------------

export interface Deck {
  readonly pageCount: number;
  readonly index: number;
}

export interface InkPoint {
  readonly x: number;
  readonly y: number;
}

export interface Stroke {
  readonly points: readonly InkPoint[];
}

export interface InkState {
  readonly pageCount: number;
  readonly strokes: Readonly<Record<number, readonly Stroke[]>>;
  readonly open: number | null;
}

export interface Timer {
  readonly running: boolean;
  readonly accumulatedMs: number;
  readonly startedAt: number | null;
}

export interface Notes {
  readonly pageCount: number;
  readonly bySlide: Readonly<Record<number, string>>;
}

export interface NotesStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface RenderBox {
  readonly width: number;
  readonly height: number;
  readonly pixelRatio?: number;
}

export type DeckSource = File | Blob | ArrayBuffer | Uint8Array;

/** An open deck. Same shape as `LoadedPdf` in clicker-logic. */
export interface LoadedDeck {
  readonly pageCount: number;
  /** Identifies the document, for storing notes. */
  readonly hash: string;
  /** Draw slide `index` (0-based) fitted inside `box`; sets the canvas's size. */
  renderPage(index: number, canvas: HTMLCanvasElement, box: RenderBox): Promise<void>;
  /** A small JPEG data URL of slide `index`. */
  renderThumbnail(index: number): Promise<string>;
  destroy(): Promise<void>;
}

export interface LogicApi {
  createDeck(pageCount: number): Deck;
  next(deck: Deck): Deck;
  prev(deck: Deck): Deck;
  goTo(deck: Deck, n: number): Deck;
  createNotes(pageCount: number): Notes;
  setNote(notes: Notes, slide: number, text: string): Notes;
  getNote(notes: Notes, slide: number): string;
  loadNotes(storage: NotesStorage, hash: string, pageCount: number): Notes;
  saveNotes(storage: NotesStorage, hash: string, notes: Notes): boolean;
  createTimer(): Timer;
  startTimer(timer: Timer, now: number): Timer;
  pauseTimer(timer: Timer, now: number): Timer;
  elapsedMs(timer: Timer, now: number): number;
  formatClock(seconds: number): string;
  createInk(pageCount: number): InkState;
  beginStroke(ink: InkState, slide: number, x: number, y: number): InkState;
  extendStroke(ink: InkState, slide: number, x: number, y: number): InkState;
  endStroke(ink: InkState): InkState;
  clearSlide(ink: InkState, slide: number): InkState;
  strokesFor(ink: InkState, slide: number): readonly Stroke[];
}

interface PdfApi {
  loadPdf(source: DeckSource): Promise<LoadedDeck>;
  loadSampleDeck(): Promise<LoadedDeck>;
}

// ---------------------------------------------------------------------------
// Finding the real modules
// ---------------------------------------------------------------------------

const LOGIC_FUNCTIONS: ReadonlyArray<keyof LogicApi> = [
  'createDeck',
  'next',
  'prev',
  'goTo',
  'createNotes',
  'setNote',
  'getNote',
  'loadNotes',
  'saveNotes',
  'createTimer',
  'startTimer',
  'pauseTimer',
  'elapsedMs',
  'formatClock',
  'createInk',
  'beginStroke',
  'extendStroke',
  'endStroke',
  'clearSlide',
  'strokesFor',
];

const logicFiles: Record<string, unknown> = import.meta.glob('../logic/index.ts', { eager: true });
// Lazy, so pdf.js is only downloaded when a deck is opened.
const pdfFiles: Record<string, () => Promise<unknown>> = import.meta.glob('../pdf/index.ts');

function hasFunctions(module: unknown, names: readonly string[]): module is Record<string, unknown> {
  if (typeof module !== 'object' || module === null) return false;
  const record = module as Record<string, unknown>;
  return names.every((name) => typeof record[name] === 'function');
}

function findLogic(): LogicApi | null {
  const module = Object.values(logicFiles)[0];
  return hasFunctions(module, LOGIC_FUNCTIONS) ? (module as unknown as LogicApi) : null;
}

let pdfApi: Promise<PdfApi | null> | null = null;

function findPdf(): Promise<PdfApi | null> {
  pdfApi ??= (async () => {
    const load = Object.values(pdfFiles)[0];
    if (load === undefined) return null;
    const module = await load();
    return hasFunctions(module, ['loadPdf', 'loadSampleDeck']) ? (module as unknown as PdfApi) : null;
  })();
  return pdfApi;
}

const realLogic = findLogic();

/** Deck, notes, timer and ink functions: the real ones when they are in the build. */
export const logic: LogicApi = realLogic ?? standInLogic;

/** True while a stand-in is in use. Shown nowhere; handy in the console and in reviews. */
export const usingStandIn = {
  logic: realLogic === null,
  pdf: Object.keys(pdfFiles).length === 0,
};

if (usingStandIn.logic || usingStandIn.pdf) {
  console.warn('[planchette] Clicker is running on stand-in deck code until issue #8 is in this build.');
}

// ---------------------------------------------------------------------------
// Opening decks
// ---------------------------------------------------------------------------

/** A failure whose message is written for the presenter and safe to show. */
export class DeckOpenError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DeckOpenError';
  }
}

export const MESSAGE_NOT_A_PDF = 'That is not a PDF. Drop a .pdf file, or try the sample deck.';
export const MESSAGE_WOULD_NOT_OPEN = 'That file would not open. Try another PDF, or the sample deck.';
const MESSAGE_NO_READER = 'This build cannot read PDFs yet. Try the sample deck.';

/** Open a PDF the presenter dropped or chose. It is read in this tab and goes nowhere else. */
export async function openDeck(source: DeckSource): Promise<LoadedDeck> {
  const pdf = await findPdf();
  if (pdf === null) throw new DeckOpenError(MESSAGE_NO_READER);
  return pdf.loadPdf(source);
}

/** Open the sample deck that ships with the app. */
export async function openSampleDeck(): Promise<LoadedDeck> {
  const pdf = await findPdf();
  if (pdf === null) return createStandInDeck();
  return pdf.loadSampleDeck();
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
