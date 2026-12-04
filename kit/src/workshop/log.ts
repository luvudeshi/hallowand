// The last few events, as short mono lines. Pure: no DOM.
// Spec: .kiro/specs/kit-workshop/ (requirement 5.3; property 5).

import type { PadEvents, PadLayout, PadStatus } from '../types';

export type LoggedEvent =
  | { event: 'tilt'; payload: PadEvents['tilt'] }
  | { event: 'point'; payload: PadEvents['point'] }
  | { event: 'shake'; payload: PadEvents['shake'] }
  | { event: 'zone'; payload: PadEvents['zone'] }
  | { event: 'status'; payload: PadStatus };

export interface LogLine {
  readonly id: number;
  readonly text: string;
  readonly event: LoggedEvent['event'];
  /** For a zone line: the button it came from. */
  readonly zone?: string;
}

export interface EventLog {
  readonly lines: readonly LogLine[];
  /** When a line of each streaming kind was last added. */
  readonly lastAt: Readonly<Record<string, number>>;
  /** The last line added of each streaming kind. */
  readonly lastText: Readonly<Record<string, string>>;
  readonly next: number;
}

export const LOG_SIZE = 5;
/** Tilt and point stream at up to 60 a second. One line per this many ms is enough to read. */
export const STREAM_GAP_MS = 250;

export const EMPTY_LOG: EventLog = { lines: [], lastAt: {}, lastText: {}, next: 1 };

/** Two decimals, a sign on negatives only, and never "-0.00". */
export function num(value: number): string {
  if (!Number.isFinite(value)) return '0.00';
  const text = value.toFixed(2);
  return text === '-0.00' ? '0.00' : text;
}

export function eventLine(e: LoggedEvent): string {
  switch (e.event) {
    case 'tilt':
      return `tilt { steer: ${num(e.payload.steer)}, pitch: ${num(e.payload.pitch)} }`;
    case 'point':
      return `point { x: ${num(e.payload.x)}, y: ${num(e.payload.y)}, onScreen: ${String(e.payload.onScreen)} }`;
    case 'shake':
      return `shake { strength: ${num(e.payload.strength)} }`;
    case 'zone':
      return `zone { id: '${e.payload.id}', phase: '${e.payload.phase}' }`;
    case 'status':
      return `status '${e.payload}'`;
  }
}

/**
 * Add an event, newest first. Tilt and point stream all the time, so their lines are
 * thinned to one per STREAM_GAP_MS, and a line that says the same as the last one of its
 * kind is left out: a phone held still does not fill the list.
 */
export function logEvent(log: EventLog, e: LoggedEvent, now: number): EventLog {
  const streaming = e.event === 'tilt' || e.event === 'point';
  const t = Number.isFinite(now) ? now : 0;
  const text = eventLine(e);
  if (streaming) {
    const last = log.lastAt[e.event];
    if (last !== undefined && t - last < STREAM_GAP_MS && t >= last) return log;
    if (log.lastText[e.event] === text) return log;
  }
  const line: LogLine = e.event === 'zone' ? { id: log.next, text, event: e.event, zone: e.payload.id } : { id: log.next, text, event: e.event };
  return {
    lines: [line, ...log.lines].slice(0, LOG_SIZE),
    lastAt: streaming ? { ...log.lastAt, [e.event]: t } : log.lastAt,
    lastText: streaming ? { ...log.lastText, [e.event]: text } : log.lastText,
    next: log.next + 1,
  };
}

/**
 * The log for a new layout: lines the layout can no longer send are dropped (a motion that
 * is off, a button that is gone), so the list never shows an event the design cannot make.
 */
export function logForLayout(log: EventLog, layout: Pick<PadLayout, 'gestures' | 'zones'>): EventLog {
  const zones = new Set(layout.zones.map((z) => z.id));
  const keep = (line: LogLine): boolean =>
    line.event === 'status' ||
    (line.event === 'zone' ? zones.has(line.zone ?? '') : layout.gestures.includes(line.event));
  const lines = log.lines.filter(keep);
  if (lines.length === log.lines.length) return log;
  // Forget a motion that is off, so its first line after it comes back is not held back.
  const on = ([kind]: [string, unknown]): boolean => layout.gestures.some((g) => g === kind);
  const lastAt = Object.fromEntries(Object.entries(log.lastAt).filter(on));
  const lastText = Object.fromEntries(Object.entries(log.lastText).filter(on));
  return { ...log, lines, lastAt, lastText };
}
