/** A PDF could not be opened. The message is written for the person, and says what to do next. */
export class PdfLoadError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = 'PdfLoadError';
  }
}

export const MESSAGE_UNREADABLE = 'That file is not a PDF the spirits can read. Try another one.';
export const MESSAGE_LOCKED = 'This PDF is locked. Remove the password and drop it in again.';
export const MESSAGE_EMPTY = 'This PDF has no pages. Try another one.';
export const MESSAGE_SAMPLE_MISSING = 'The sample deck did not come through. Reload the page and try again.';
