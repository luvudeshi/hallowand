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

/** Scans only the added lines of a unified diff, reporting new-file line numbers. Never throws. */
export function scanDiff(diff: string): Finding[];

/** All string values (not keys) anywhere inside a JSON value, depth first, in order. */
export function collectStrings(value: unknown): string[];

/** Scans every string in `event.tool_input`. The file label is its `path` when it has one. Never throws. */
export function scanHookEvent(event: unknown): Finding[];

/** True when the tool input is a shell command that runs `git commit`. */
export function isCommitCommand(event: unknown): boolean;

export type Mode = 'hook' | 'changed' | 'staged';

export interface RunIo {
  /** Whole standard input. Only called in 'hook' mode. */
  readonly stdin: () => Promise<string>;
  /** Runs `git <args>` without a shell and returns stdout. Throws when git fails. */
  readonly git: (args: readonly string[]) => string;
  /** Untracked, regular, non-binary files under 1 MB. */
  readonly readUntracked: () => Array<{ file: string; text: string }>;
  readonly stderr: (line: string) => void;
}

/** Runs one mode and returns the exit code: 0 clean, 2 findings in 'hook', 1 findings elsewhere or on an internal error. */
export function run(mode: Mode, io: RunIo): Promise<number>;
