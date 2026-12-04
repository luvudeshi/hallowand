// Open a PDF in the browser with pdf.js, draw its pages, and make small pictures of them.
// The bytes never leave the page: they are parsed by a worker that Vite bundles with the app.

import { getDocument, GlobalWorkerOptions, PasswordException, RenderingCancelledException } from 'pdfjs-dist';
import type { PDFDocumentProxy, PDFPageProxy, RenderTask } from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { hashBytes } from '../logic/notes-storage';
import { fitBox } from './fit';
import {
  MESSAGE_EMPTY,
  MESSAGE_LOCKED,
  MESSAGE_UNREADABLE,
  PdfLoadError,
} from './pdf-load-error';
import { THUMBNAIL_LADDER, THUMBNAIL_MAX_CHARS } from './thumbnail-ladder';

export type PdfSource = File | Blob | ArrayBuffer | Uint8Array;

export interface RenderBox {
  /** Space available, in CSS pixels. */
  readonly width: number;
  readonly height: number;
  /** Device pixels per CSS pixel, for example `window.devicePixelRatio`. Default 1. */
  readonly pixelRatio?: number;
}

export interface LoadedPdf {
  readonly pageCount: number;
  /** Identifies this document's bytes, for storing notes. See `hashBytes`. */
  readonly hash: string;
  /** Draw page `index` (0-based) onto `canvas`, fitted inside `box`. Rejects with RangeError for a bad index. */
  renderPage(index: number, canvas: HTMLCanvasElement, box: RenderBox): Promise<void>;
  /** A JPEG data URL of page `index`, at most THUMBNAIL_MAX_CHARS long. Rejects with RangeError for a bad index. */
  renderThumbnail(index: number): Promise<string>;
  /** Release the document and its worker. */
  destroy(): Promise<void>;
}

async function toBytes(source: PdfSource): Promise<Uint8Array> {
  if (source instanceof Uint8Array) return source;
  if (source instanceof ArrayBuffer) return new Uint8Array(source);
  return new Uint8Array(await source.arrayBuffer());
}

function isCancelled(error: unknown): boolean {
  return error instanceof RenderingCancelledException || (error instanceof Error && error.name === 'RenderingCancelledException');
}

export async function loadPdf(source: PdfSource): Promise<LoadedPdf> {
  if (GlobalWorkerOptions.workerSrc === '') GlobalWorkerOptions.workerSrc = workerUrl;

  let bytes: Uint8Array;
  try {
    bytes = await toBytes(source);
  } catch (cause) {
    throw new PdfLoadError(MESSAGE_UNREADABLE, { cause });
  }
  const hash = hashBytes(bytes);

  // pdf.js takes ownership of the buffer it is given, so hand it a copy.
  const task = getDocument({ data: bytes.slice() });
  let doc: PDFDocumentProxy;
  try {
    doc = await task.promise;
  } catch (cause) {
    await task.destroy().catch(() => undefined);
    const locked = cause instanceof PasswordException || (cause instanceof Error && cause.name === 'PasswordException');
    throw new PdfLoadError(locked ? MESSAGE_LOCKED : MESSAGE_UNREADABLE, { cause });
  }
  if (doc.numPages < 1) {
    await task.destroy().catch(() => undefined);
    throw new PdfLoadError(MESSAGE_EMPTY);
  }

  const pageCount = doc.numPages;
  const running = new WeakMap<HTMLCanvasElement, RenderTask>();
  const latest = new WeakMap<HTMLCanvasElement, number>();
  let counter = 0;

  function checkIndex(index: number): void {
    if (!Number.isInteger(index) || index < 0 || index >= pageCount) {
      throw new RangeError(`Slide ${index} is outside this deck (0 to ${pageCount - 1}).`);
    }
  }

  async function renderPage(index: number, canvas: HTMLCanvasElement, box: RenderBox): Promise<void> {
    checkIndex(index);
    const ticket = ++counter;
    latest.set(canvas, ticket);

    const page = await doc.getPage(index + 1);
    if (latest.get(canvas) !== ticket) return; // a newer request replaced this one

    const natural = page.getViewport({ scale: 1 });
    const fit = fitBox(natural.width, natural.height, box.width, box.height, box.pixelRatio ?? 1);

    running.get(canvas)?.cancel();
    canvas.width = fit.pixelWidth;
    canvas.height = fit.pixelHeight;
    canvas.style.width = `${fit.cssWidth}px`;
    canvas.style.height = `${fit.cssHeight}px`;

    const renderTask = page.render({ canvas, viewport: page.getViewport({ scale: fit.scale }) });
    running.set(canvas, renderTask);
    try {
      await renderTask.promise;
    } catch (error) {
      if (!isCancelled(error)) throw error;
    } finally {
      if (running.get(canvas) === renderTask) running.delete(canvas);
    }
  }

  async function drawThumbnailSource(page: PDFPageProxy, width: number): Promise<HTMLCanvasElement> {
    const natural = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale: width / natural.width });
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(viewport.width));
    canvas.height = Math.max(1, Math.round(viewport.height));
    await page.render({ canvas, viewport }).promise;
    return canvas;
  }

  function scaled(from: HTMLCanvasElement, width: number): HTMLCanvasElement {
    if (width >= from.width) return from;
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(width));
    canvas.height = Math.max(1, Math.round((from.height * canvas.width) / from.width));
    const context = canvas.getContext('2d');
    if (context === null) return from;
    context.imageSmoothingQuality = 'high';
    context.drawImage(from, 0, 0, canvas.width, canvas.height);
    return canvas;
  }

  async function renderThumbnail(index: number): Promise<string> {
    checkIndex(index);
    const page = await doc.getPage(index + 1);
    const first = THUMBNAIL_LADDER[0];
    if (first === undefined) throw new RangeError('The thumbnail ladder is empty.');
    const source = await drawThumbnailSource(page, first.width);

    let url = '';
    for (const step of THUMBNAIL_LADDER) {
      url = scaled(source, step.width).toDataURL('image/jpeg', step.quality);
      if (url.length <= THUMBNAIL_MAX_CHARS) break;
    }
    return url;
  }

  return {
    pageCount,
    hash,
    renderPage,
    renderThumbnail,
    destroy: () => task.destroy(),
  };
}
