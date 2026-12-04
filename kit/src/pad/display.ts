// Read-out values and how each kind is shown. Pure.
// Spec: .kiro/specs/kit-pad/ (requirement 6).

import type { DisplayPatch, DisplaySpec } from '../types';

/** Display id → latest value. Only ids of the current layout are kept. */
export type DisplayValues = Readonly<Record<string, string | number>>;

export const NO_VALUES: DisplayValues = Object.freeze({});

function own(values: DisplayValues, key: string): string | number | undefined {
  return Object.hasOwn(values, key) ? values[key] : undefined;
}

/** The value of one read-out, or undefined when none has arrived. */
export function valueOf(values: DisplayValues, id: string): string | number | undefined {
  return own(values, id);
}

/** On a new layout, keep the values of read-outs whose id and kind did not change. */
export function keepValues(
  values: DisplayValues,
  before: readonly DisplaySpec[],
  after: readonly DisplaySpec[],
): DisplayValues {
  const kept: Array<[string, string | number]> = [];
  for (const spec of after) {
    const value = own(values, spec.id);
    const was = before.find((b) => b.id === spec.id);
    if (value !== undefined && was !== undefined && was.kind === spec.kind) kept.push([spec.id, value]);
  }
  // fromEntries defines own properties, so an id such as "__proto__" stays plain data.
  return kept.length === 0 ? NO_VALUES : Object.fromEntries(kept);
}

/** Apply a `display` message. Keys that are not read-outs of this layout are ignored. */
export function applyPatch(values: DisplayValues, specs: readonly DisplaySpec[], patch: DisplayPatch): DisplayValues {
  const next: Array<[string, string | number]> = [];
  let changed = false;
  for (const spec of specs) {
    const incoming = Object.hasOwn(patch, spec.id) ? patch[spec.id] : undefined;
    const current = own(values, spec.id);
    const usable = typeof incoming === 'string' || (typeof incoming === 'number' && Number.isFinite(incoming));
    if (usable && incoming !== undefined && incoming !== current) {
      next.push([spec.id, incoming]);
      changed = true;
    } else if (current !== undefined) {
      next.push([spec.id, current]);
    }
  }
  return changed ? Object.fromEntries(next) : values;
}

/** A meter is a fraction of full. Anything that is not a finite number reads as empty. */
export function meterFraction(value: string | number | undefined): number {
  const n = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
  if (typeof n !== 'number' || !Number.isFinite(n)) return 0;
  return Math.min(1, Math.max(0, n));
}

/** Pictures arrive as data URLs. Anything else is refused, so the phone never loads an address. */
export function safeImageSrc(value: string | number | undefined): string | null {
  return typeof value === 'string' && value.startsWith('data:image/') ? value : null;
}

/** Text for `text`, `number` and `notes` read-outs. */
export function readoutText(value: string | number | undefined): string {
  if (value === undefined) return '';
  return typeof value === 'number' ? String(value) : value;
}

export function displayLabel(spec: DisplaySpec): string {
  return spec.label !== undefined && spec.label.trim() !== '' ? spec.label : spec.id;
}
