// The Design column: presets, name, how the phone is held, accent, motions, and the
// buttons and read-outs as chips with one small editor under each list. DOM only; every
// rule about what is allowed is in model.ts.
// Spec: .kiro/specs/kit-workshop/ (requirements 1 and 2).

import type { DisplaySpec, ZoneSpec } from '../types';
import { COPY } from './copy';
import {
  AREAS,
  KINDS,
  MAX_APP,
  MAX_LABEL,
  MAX_READOUTS,
  MAX_ZONES,
  MOTIONS,
  sidewaysAllowed,
  type Design,
  type DesignAction,
  type PresetId,
} from './model';

export interface DesignForm {
  readonly element: HTMLElement;
  render(design: Design): void;
}

type Pick = { list: 'zone' | 'readout'; index: number } | null;

const PRESETS: readonly PresetId[] = ['wheel', 'remote', 'blank'];

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function button(className: string, text: string, onClick: () => void): HTMLButtonElement {
  const b = el('button', className, text);
  b.type = 'button';
  b.addEventListener('click', onClick);
  return b;
}

/** A row of buttons where one is chosen. */
export function segmented<T extends string>(
  name: string,
  options: readonly T[],
  words: Record<T, string>,
  onPick: (value: T) => void,
): { element: HTMLElement; set(value: T): void } {
  const group = el('div', 'ws-seg');
  group.setAttribute('role', 'group');
  group.setAttribute('aria-label', name);
  const buttons = options.map((value) => {
    const b = button('ws-seg__opt', words[value], () => onPick(value));
    b.dataset.value = value;
    group.append(b);
    return b;
  });
  return {
    element: group,
    set(value) {
      for (const b of buttons) b.setAttribute('aria-pressed', String(b.dataset.value === value));
    },
  };
}

function select<T extends string>(id: string, options: readonly T[], onPick: (value: T) => void): HTMLSelectElement {
  const s = el('select', 'ws-select');
  s.id = id;
  for (const value of options) {
    const o = document.createElement('option');
    o.value = value;
    o.textContent = value;
    s.append(o);
  }
  s.addEventListener('change', () => onPick(s.value as T));
  return s;
}

function field(labelText: string, control: HTMLElement, id: string): HTMLElement {
  const row = el('div', 'ws-field');
  const label = el('label', 'ws-field__name', labelText);
  label.htmlFor = id;
  control.id = id;
  row.append(label, control);
  return row;
}

function sectionHead(title: string, extra?: HTMLElement): HTMLElement {
  const head = el('div', 'ws-group__head');
  head.append(el('h3', 'ws-group__title', title));
  if (extra) head.append(extra);
  return head;
}

/**
 * Whether an editor must be drawn again. `drawnFor` is the item it was last drawn for:
 * null before the first draw, '' for "no item picked". The first draw always runs, so an
 * editor with nothing picked is hidden from the start instead of showing as an empty box.
 */
export function editorNeedsRedraw(drawnFor: string | null, key: string): boolean {
  return drawnFor !== key;
}

export function createDesignForm(dispatch: (action: DesignAction) => void, start: PresetId = 'wheel'): DesignForm {
  let design: Design | null = null;
  let pick: Pick = null;
  let preset: PresetId | null = start;
  /** Set when an add should focus the new item's label once it is drawn. */
  let focusNew = false;

  const element = el('div', 'ws-form');

  // Start from
  const presetRow = el('div', 'ws-chips ws-presets');
  presetRow.setAttribute('role', 'group');
  presetRow.setAttribute('aria-label', COPY.startFrom);
  const presetButtons = PRESETS.map((id) => {
    const b = button('ws-chip ws-chip--preset', COPY.presets[id], () => {
      preset = id;
      pick = null;
      dispatch({ type: 'preset', preset: id });
    });
    b.dataset.preset = id;
    presetRow.append(b);
    return b;
  });
  const presetGroup = el('section', 'ws-group');
  presetGroup.append(sectionHead(COPY.startFrom), presetRow);

  // App name
  const appInput = el('input', 'ws-input ws-input--app');
  appInput.type = 'text';
  appInput.maxLength = MAX_APP;
  appInput.autocomplete = 'off';
  appInput.spellcheck = false;
  appInput.addEventListener('input', () => {
    preset = null;
    dispatch({ type: 'app', name: appInput.value });
  });
  appInput.addEventListener('blur', () => {
    if (design) appInput.value = design.app;
  });
  const appRow = field(COPY.appName, appInput, 'ws-app');

  // Held and accent
  const held = segmented('Held', ['portrait', 'landscape'] as const, COPY.heldOptions, (value) => {
    if (value === 'landscape' && design && !sidewaysAllowed(design)) return; // the note under Motions says why
    preset = null;
    dispatch({ type: 'orientation', value });
  });
  const accent = segmented('Accent', ['ember', 'spectral'] as const, COPY.accentOptions, (value) => {
    preset = null;
    dispatch({ type: 'theme', value });
  });
  accent.element.classList.add('ws-seg--accent');
  const look = el('div', 'ws-pair');
  const heldBox = el('div', 'ws-pair__part');
  heldBox.append(el('span', 'ws-field__name', COPY.held), held.element);
  const accentBox = el('div', 'ws-pair__part');
  accentBox.append(el('span', 'ws-field__name', COPY.accent), accent.element);
  look.append(heldBox, accentBox);

  // Motions
  const motionRow = el('div', 'ws-chips');
  motionRow.setAttribute('role', 'group');
  motionRow.setAttribute('aria-label', COPY.motions);
  const motionButtons = MOTIONS.map((motion) => {
    const b = button('ws-chip ws-chip--toggle', COPY.motionNames[motion], () => {
      preset = null;
      dispatch({ type: 'motion', motion, on: b.getAttribute('aria-pressed') !== 'true' });
    });
    b.dataset.motion = motion;
    motionRow.append(b);
    return b;
  });
  // Says why Sideways is off while Point is on. The Sideways option points at it.
  const motionNote = el('p', 'ws-note');
  motionNote.id = 'ws-point-upright';
  motionNote.setAttribute('role', 'status');
  motionNote.hidden = true;
  const sidewaysOption = held.element.querySelector<HTMLButtonElement>('[data-value="landscape"]');
  const motionGroup = el('section', 'ws-group');
  motionGroup.append(sectionHead(COPY.motions), motionRow, motionNote);

  const basics = el('section', 'ws-group ws-group--basics');
  basics.append(appRow, look);

  // Buttons
  const addZone = button('ws-add', COPY.addButton, () => {
    if (!design || design.zones.length >= MAX_ZONES) return;
    preset = null;
    pick = { list: 'zone', index: design.zones.length };
    focusNew = true;
    dispatch({ type: 'add-zone' });
  });
  const zoneChips = el('div', 'ws-chips ws-items');
  const zoneEditor = el('div', 'ws-editor');
  zoneEditor.hidden = true;
  const zoneNote = el('p', 'ws-note');
  const zoneGroup = el('section', 'ws-group');
  zoneGroup.append(sectionHead(COPY.buttons, addZone), zoneChips, zoneNote, zoneEditor);

  // Read-outs
  const addReadout = button('ws-add', COPY.addReadout, () => {
    if (!design || design.display.length >= MAX_READOUTS) return;
    preset = null;
    pick = { list: 'readout', index: design.display.length };
    focusNew = true;
    dispatch({ type: 'add-readout' });
  });
  const readChips = el('div', 'ws-chips ws-items');
  const readEditor = el('div', 'ws-editor');
  readEditor.hidden = true;
  const readNote = el('p', 'ws-note');
  const readGroup = el('section', 'ws-group');
  readGroup.append(sectionHead(COPY.readouts, addReadout), readChips, readNote, readEditor);

  element.append(presetGroup, basics, motionGroup, zoneGroup, readGroup);

  // --- the editors -------------------------------------------------------------

  /** Which item each editor was drawn for, so it is only rebuilt when that changes. */
  let zoneEditorFor: string | null = null;
  let readEditorFor: string | null = null;

  function labelInput(id: string, value: string, onInput: (text: string) => void): HTMLInputElement {
    const input = el('input', 'ws-input');
    input.type = 'text';
    input.id = id;
    input.maxLength = MAX_LABEL;
    input.autocomplete = 'off';
    input.spellcheck = false;
    input.value = value;
    input.addEventListener('input', () => {
      preset = null;
      onInput(input.value);
    });
    return input;
  }

  function drawZoneEditor(zone: ZoneSpec | undefined, index: number): void {
    const key = zone ? `${index}` : '';
    if (!editorNeedsRedraw(zoneEditorFor, key)) {
      // Same item: refresh values, but never under the caret.
      if (!zone) return;
      const input = zoneEditor.querySelector<HTMLInputElement>('input');
      if (input && document.activeElement !== input) input.value = zone.label;
      const place = zoneEditor.querySelector<HTMLSelectElement>('select');
      if (place) place.value = zone.area;
      zoneEditor.querySelectorAll<HTMLButtonElement>('.ws-seg__opt').forEach((b) => {
        b.setAttribute('aria-pressed', String(b.dataset.value === zone.mode));
      });
      return;
    }
    zoneEditorFor = key;
    zoneEditor.replaceChildren();
    zoneEditor.hidden = !zone;
    if (!zone) return;
    const input = labelInput('ws-zone-label', zone.label, (text) => dispatch({ type: 'zone-label', index, label: text }));
    input.addEventListener('blur', () => {
      if (design?.zones[index]) input.value = design.zones[index].label;
    });
    const place = select('ws-zone-place', AREAS, (area) => {
      preset = null;
      dispatch({ type: 'zone-area', index, area });
    });
    place.value = zone.area;
    const mode = segmented('Kind', ['tap', 'hold'] as const, { tap: 'Tap', hold: 'Hold' }, (value) => {
      preset = null;
      dispatch({ type: 'zone-mode', index, mode: value });
    });
    mode.set(zone.mode);
    const remove = button('ws-remove', COPY.remove, () => {
      preset = null;
      pick = null;
      dispatch({ type: 'remove-zone', index });
    });
    remove.setAttribute('aria-label', `${COPY.remove} ${zone.label}`);
    const top = el('div', 'ws-editor__row');
    top.append(field(COPY.label, input, 'ws-zone-label'));
    const bottom = el('div', 'ws-editor__row');
    bottom.append(field(COPY.place, place, 'ws-zone-place'), mode.element, remove);
    zoneEditor.append(top, bottom);
  }

  function drawReadEditor(spec: DisplaySpec | undefined, index: number): void {
    const key = spec ? `${index}` : '';
    if (!editorNeedsRedraw(readEditorFor, key)) {
      if (!spec) return;
      const input = readEditor.querySelector<HTMLInputElement>('input');
      if (input && document.activeElement !== input) input.value = spec.label ?? '';
      const kind = readEditor.querySelector<HTMLSelectElement>('select');
      if (kind) kind.value = spec.kind;
      return;
    }
    readEditorFor = key;
    readEditor.replaceChildren();
    readEditor.hidden = !spec;
    if (!spec) return;
    const input = labelInput('ws-read-label', spec.label ?? '', (text) => dispatch({ type: 'readout-label', index, label: text }));
    input.addEventListener('blur', () => {
      const now = design?.display[index];
      if (now) input.value = now.label ?? '';
    });
    const kind = select('ws-read-kind', KINDS, (value) => {
      preset = null;
      dispatch({ type: 'readout-kind', index, kind: value });
    });
    kind.value = spec.kind;
    const remove = button('ws-remove', COPY.remove, () => {
      preset = null;
      pick = null;
      dispatch({ type: 'remove-readout', index });
    });
    remove.setAttribute('aria-label', `${COPY.remove} ${spec.label ?? spec.id}`);
    const top = el('div', 'ws-editor__row');
    top.append(field(COPY.label, input, 'ws-read-label'));
    const bottom = el('div', 'ws-editor__row');
    bottom.append(field(COPY.kind, kind, 'ws-read-kind'), remove);
    readEditor.append(top, bottom);
  }

  function chip(text: string, meta: string, chosen: boolean, onClick: () => void): HTMLButtonElement {
    const b = el('button', 'ws-chip ws-chip--item');
    b.type = 'button';
    b.append(el('span', 'ws-chip__name', text), el('span', 'ws-chip__meta', meta));
    b.setAttribute('aria-expanded', String(chosen));
    b.addEventListener('click', onClick);
    return b;
  }

  // --- render ----------------------------------------------------------------

  return {
    element,
    render(next) {
      design = next;
      for (const b of presetButtons) b.setAttribute('aria-pressed', String(b.dataset.preset === preset));
      if (document.activeElement !== appInput) appInput.value = next.app;
      held.set(next.orientation);
      accent.set(next.theme);
      for (const b of motionButtons) b.setAttribute('aria-pressed', String(next.gestures.includes(b.dataset.motion as never)));
      // Kept focusable, so a keyboard or screen reader user can find it and hear why it is off.
      const sideways = sidewaysAllowed(next);
      if (sidewaysOption) {
        if (sideways) {
          sidewaysOption.removeAttribute('aria-disabled');
          sidewaysOption.removeAttribute('aria-describedby');
        } else {
          sidewaysOption.setAttribute('aria-disabled', 'true');
          sidewaysOption.setAttribute('aria-describedby', motionNote.id);
        }
      }
      motionNote.textContent = sideways ? '' : COPY.pointUpright;
      motionNote.hidden = sideways;

      if (pick?.list === 'zone' && pick.index >= next.zones.length) pick = null;
      if (pick?.list === 'readout' && pick.index >= next.display.length) pick = null;

      zoneChips.replaceChildren(
        ...next.zones.map((zone, index) =>
          chip(zone.label, `${zone.area} · ${zone.mode}`, pick?.list === 'zone' && pick.index === index, () => {
            pick = pick?.list === 'zone' && pick.index === index ? null : { list: 'zone', index };
            if (design) this.render(design);
          }),
        ),
      );
      addZone.disabled = next.zones.length >= MAX_ZONES;
      zoneNote.textContent = next.zones.length === 0 ? COPY.noButtons : next.zones.length >= MAX_ZONES ? COPY.full : '';
      zoneNote.hidden = zoneNote.textContent === '';

      readChips.replaceChildren(
        ...next.display.map((spec, index) =>
          chip(spec.label ?? spec.id, spec.kind, pick?.list === 'readout' && pick.index === index, () => {
            pick = pick?.list === 'readout' && pick.index === index ? null : { list: 'readout', index };
            if (design) this.render(design);
          }),
        ),
      );
      addReadout.disabled = next.display.length >= MAX_READOUTS;
      readNote.textContent = next.display.length === 0 ? COPY.noReadouts : next.display.length >= MAX_READOUTS ? COPY.full : '';
      readNote.hidden = readNote.textContent === '';

      const zoneIndex = pick?.list === 'zone' ? pick.index : -1;
      const readIndex = pick?.list === 'readout' ? pick.index : -1;
      drawZoneEditor(next.zones[zoneIndex], zoneIndex);
      drawReadEditor(next.display[readIndex], readIndex);

      if (focusNew) {
        focusNew = false;
        const input = (pick?.list === 'zone' ? zoneEditor : readEditor).querySelector<HTMLInputElement>('input');
        input?.focus();
        input?.select();
      }
    },
  };
}
