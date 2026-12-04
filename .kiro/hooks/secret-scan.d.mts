// Types for secret-scan.mjs so that tests can import it under `strict`.

export interface Rule {
  readonly id: string;
  readonly description: string;
  /** Global flag set. If it has a capture group, group 1 is the secret part. */
  readonly pattern: RegExp;
  /** Extra test on the secret part. Returning false drops the match. */
  readonly accept?: (secret: string) => boolean;
}

export interface Finding {
  readonly rule: string;
  readonly description: string;
  /** Empty when scanning text that has no file. */
  readonly file: string;
  /** 1-based. */
  readonly line: number;
  /** `redact(secret)`; never the full value. */
  readonly preview: string;
}

export const ALLOW_MARKER: 'secret-scan:allow';
export const RULES: readonly Rule[];

/** First 4 characters, an ellipsis and the length. Values of 8 characters or fewer show no characters. */
export function redact(value: string): string;

/** Scans every line. Never throws. Findings are ordered by line, then column. */
export function scanText(text: string, file?: string): Finding[];

/** One line per finding, then a hint. Empty string when there are no findings. */
export function formatFindings(findings: readonly Finding[]): string;
