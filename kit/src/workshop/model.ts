// What the person is designing in the Workshop, and every edit they can make. Pure: no DOM.
// Whatever the edits, toLayout() gives a layout the kit accepts.
// Spec: .kiro/specs/kit-workshop/ (requirements 1 and 2; properties 1 and 4).

import type { DisplaySpec, PadLayout, ZoneSpec } from '../types';
import { CLICKER_LAYOUT, LAST_RIDE_LAYOUT } from '../pad/sample-layouts';

export type Motion = 'tilt' | 'point' | 'shake';
export type PresetId = 'wheel' | 'remote' | 'blank';
export type Theme = 'ember' | 'spectral';

export interface Design {
  readonly app: string;
  readonly orientation: PadLayout['orientation'];
  readonly theme: Theme;
  readonly gestures: readonly Motion[];
  readonly zones: readonly ZoneSpec[];
  readonly display: readonly DisplaySpec[];
}

export type DesignAction =
  | { type: 'preset'; preset: PresetId }
  | { type: 'app'; name: string }
  | { type: 'orientation'; value: PadLayout['orientation'] }
  | { type: 'theme'; value: Theme }
  | { type: 'motion'; motion: Motion; on: boolean }
  | { type: 'add-zone' }
  | { type: 'remove-zone'; index: number }
  | { type: 'zone-label'; index: number; label: string }
  | { type: 'zone-area'; index: number; area: ZoneSpec['area'] }
  | { type: 'zone-mode'; index: number; mode: ZoneSpec['mode'] }
  | { type: 'add-readout' }
  | { type: 'remove-readout'; index: number }
  | { type: 'readout-label'; index: number; label: string }
  | { type: 'readout-kind'; index: number; kind: DisplaySpec['kind'] };

export const MAX_ZONES = 6;
export const MAX_READOUTS = 6;
export const MAX_LABEL = 16;
export const MAX_APP = 24;
const MAX_ID = 16;

export const MOTIONS: readonly Motion[] = ['tilt', 'point', 'shake'];
export const AREAS: readonly ZoneSpec['area'][] = ['left', 'right', 'top', 'bottom', 'center', 'full'];
export const MODES: readonly ZoneSpec['mode'][] = ['tap', 'hold'];
export const KINDS: readonly DisplaySpec['kind'][] = ['text', 'number', 'meter', 'image', 'notes'];

export const DEFAULT_APP = 'My app';
export const DEFAULT_ZONE_LABEL = 'Button';
export const DEFAULT_READOUT_LABEL = 'Read-out';
const ZONE_FALLBACK_ID = 'button';
const READOUT_FALLBACK_ID = 'readout';

/** Where a new button goes: the first free place in this order, else the right. */
const NEW_ZONE_AREAS: readonly ZoneSpec['area'][] = ['right', 'left', 'bottom', 'top', 'center'];

function fromLayout(app: string, layout: PadLayout): Design {
  return {
    app,
    orientation: layout.orientation,
    theme: layout.theme ?? 'ember',
    gestures: MOTIONS.filter((m) => layout.gestures.includes(m)),
    zones: layout.zones.map((z) => ({ ...z })),
    display: (layout.display ?? []).map((d) => ({ ...d })),
  };
}

/**
 * The preset to open on, from the page address: `?start=wheel`, `?start=remote` or
 * `?start=blank`. No value or any other value opens on Racing wheel.
 */
export function startPreset(search: string): PresetId {
  const value = new URLSearchParams(search).get('start');
  return value === 'remote' || value === 'blank' ? value : 'wheel';
}

export function presetDesign(preset: PresetId): Design {
  if (preset === 'wheel') return fromLayout(LAST_RIDE_LAYOUT.title ?? 'Last Ride', LAST_RIDE_LAYOUT);
  if (preset === 'remote') return fromLayout(CLICKER_LAYOUT.title ?? 'Clicker', CLICKER_LAYOUT);
  return {
    app: DEFAULT_APP,
    orientation: 'portrait',
    theme: 'ember',
    gestures: [],
    zones: [{ id: ZONE_FALLBACK_ID, label: DEFAULT_ZONE_LABEL, area: 'center', mode: 'tap' }],
    display: [],
  };
}

/** The layout the kit is given. `display` is left out when there are no read-outs. */
export function toLayout(design: Design): PadLayout {
  const layout: PadLayout = {
    orientation: design.orientation,
    gestures: [...design.gestures],
    title: design.app,
    theme: design.theme,
    zones: design.zones.map((z) => ({ id: z.id, label: z.label, area: z.area, mode: z.mode })),
  };
  if (design.display.length > 0) {
    layout.display = design.display.map((d) => {
      const spec: DisplaySpec = { id: d.id, kind: d.kind };
      if (d.label !== undefined) spec.label = d.label;
      return spec;
    });
  }
  return layout;
}

/** Visible text only: no control characters, single spaces, trimmed, cut to `max` characters. */
export function cleanText(text: unknown, max: number, fallback: string): string {
  const raw = typeof text === 'string' ? text : '';
  // Control characters out, runs of white space to one space.
  const flat = [...raw]
    .map((ch) => {
      const code = ch.codePointAt(0) ?? 0;
      return code < 32 || (code >= 127 && code < 160) ? ' ' : ch;
    })
    .join('')
    .replace(/\s+/g, ' ')
    .trim();
  const cut = [...flat].slice(0, max).join('').trim();
  return cut === '' ? fallback : cut;
}

/** A short lowercase id from a label, not in `taken`. */
export function slugFor(label: string, taken: readonly string[], fallback: string): string {
  const base =
    label
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, MAX_ID)
      .replace(/-+$/g, '') || fallback;
  if (!taken.includes(base)) return base;
  for (let n = 2; ; n++) {
    const suffix = `-${n}`;
    const id = `${base.slice(0, MAX_ID - suffix.length).replace(/-+$/g, '')}${suffix}`;
    if (!taken.includes(id)) return id;
  }
}

const isIndex = (index: unknown, length: number): index is number =>
  typeof index === 'number' && Number.isInteger(index) && index >= 0 && index < length;

function replaceAt<T>(list: readonly T[], index: number, item: T): T[] {
  return list.map((old, i) => (i === index ? item : old));
}

function others<T extends { id: string }>(list: readonly T[], index: number): string[] {
  return list.filter((_, i) => i !== index).map((item) => item.id);
}

function newZoneArea(zones: readonly ZoneSpec[]): ZoneSpec['area'] {
  return NEW_ZONE_AREAS.find((area) => !zones.some((z) => z.area === area)) ?? 'right';
}

/**
 * Whether the design may be held sideways. Point is for a phone held like a remote, top edge
 * towards the screen (sensors.md), and a sideways pad is held like a wheel, so a design with
 * Point stays upright.
 */
export function sidewaysAllowed(design: Pick<Design, 'gestures'>): boolean {
  return !design.gestures.includes('point');
}

/** One edit. Never throws: an edit that makes no sense gives the design back unchanged. */
export function reduceDesign(design: Design, action: DesignAction): Design {
  switch (action.type) {
    case 'preset':
      return action.preset === 'wheel' || action.preset === 'remote' || action.preset === 'blank' ? presetDesign(action.preset) : design;
    case 'app':
      return { ...design, app: cleanText(action.name, MAX_APP, DEFAULT_APP) };
    case 'orientation':
      if (action.value !== 'portrait' && action.value !== 'landscape') return design;
      if (action.value === 'landscape' && !sidewaysAllowed(design)) return design;
      return { ...design, orientation: action.value };
    case 'theme':
      return action.value === 'ember' || action.value === 'spectral' ? { ...design, theme: action.value } : design;
    case 'motion': {
      if (!MOTIONS.includes(action.motion)) return design;
      const on = new Set(design.gestures);
      if (action.on) on.add(action.motion);
      else on.delete(action.motion);
      const gestures = MOTIONS.filter((m) => on.has(m));
      // Point is held like a remote, so the pad turns upright with it.
      return gestures.includes('point') ? { ...design, gestures, orientation: 'portrait' } : { ...design, gestures };
    }
    case 'add-zone': {
      if (design.zones.length >= MAX_ZONES) return design;
      const id = slugFor(DEFAULT_ZONE_LABEL, design.zones.map((z) => z.id), ZONE_FALLBACK_ID);
      const zone: ZoneSpec = { id, label: DEFAULT_ZONE_LABEL, area: newZoneArea(design.zones), mode: 'tap' };
      return { ...design, zones: [...design.zones, zone] };
    }
    case 'remove-zone':
      return isIndex(action.index, design.zones.length) ? { ...design, zones: design.zones.filter((_, i) => i !== action.index) } : design;
    case 'zone-label': {
      const zone = isIndex(action.index, design.zones.length) ? design.zones[action.index] : undefined;
      if (!zone) return design;
      const label = cleanText(action.label, MAX_LABEL, DEFAULT_ZONE_LABEL);
      const id = slugFor(label, others(design.zones, action.index), ZONE_FALLBACK_ID);
      return { ...design, zones: replaceAt(design.zones, action.index, { ...zone, label, id }) };
    }
    case 'zone-area': {
      const zone = isIndex(action.index, design.zones.length) ? design.zones[action.index] : undefined;
      if (!zone || !AREAS.includes(action.area)) return design;
      return { ...design, zones: replaceAt(design.zones, action.index, { ...zone, area: action.area }) };
    }
    case 'zone-mode': {
      const zone = isIndex(action.index, design.zones.length) ? design.zones[action.index] : undefined;
      if (!zone || !MODES.includes(action.mode)) return design;
      return { ...design, zones: replaceAt(design.zones, action.index, { ...zone, mode: action.mode }) };
    }
    case 'add-readout': {
      if (design.display.length >= MAX_READOUTS) return design;
      const id = slugFor(DEFAULT_READOUT_LABEL, design.display.map((d) => d.id), READOUT_FALLBACK_ID);
      return { ...design, display: [...design.display, { id, kind: 'text', label: DEFAULT_READOUT_LABEL }] };
    }
    case 'remove-readout':
      return isIndex(action.index, design.display.length)
        ? { ...design, display: design.display.filter((_, i) => i !== action.index) }
        : design;
    case 'readout-label': {
      const spec = isIndex(action.index, design.display.length) ? design.display[action.index] : undefined;
      if (!spec) return design;
      const label = cleanText(action.label, MAX_LABEL, DEFAULT_READOUT_LABEL);
      const id = slugFor(label, others(design.display, action.index), READOUT_FALLBACK_ID);
      return { ...design, display: replaceAt(design.display, action.index, { ...spec, label, id }) };
    }
    case 'readout-kind': {
      const spec = isIndex(action.index, design.display.length) ? design.display[action.index] : undefined;
      if (!spec || !KINDS.includes(action.kind)) return design;
      return { ...design, display: replaceAt(design.display, action.index, { ...spec, kind: action.kind }) };
    }
    default:
      return design;
  }
}
