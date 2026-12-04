import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_ASPECT,
  clamp01,
  fitRect,
  slideUnitToStage,
  stageUnitToSlideUnit,
  unitToStage,
} from '../../apps/clicker/src/view/geometry';
import {
  LASER_FADE_MS,
  LASER_IDLE_MS,
  TRAIL_MAX_POINTS,
  TRAIL_MS,
  laserOpacity,
  laserRadius,
  pruneTrail,
  pushTrail,
  trailAlpha,
  trailSegments,
  type Trail,
} from '../../apps/clicker/src/view/trail';
import { SPOTLIGHT_EASE_MS, SPOTLIGHT_MIN_PX, spotlightAmount, spotlightRadius, stepSpotlightScale } from '../../apps/clicker/src/view/spotlight';
import { LOAD_MARKS, LOAD_STATUS, litMarks, loadPercent, loadProgress } from '../../apps/clicker/src/view/loader';
import {
  COACH_KEY,
  LESSONS,
  cardToShow,
  hintWanted,
  putAwayFrom,
  LESSON_COPY,
  lessonForAction,
  markTaught,
  nextLesson,
  readTaught,
  writeTaught,
  type LessonId,
} from '../../apps/clicker/src/view/coach';
import { INK_MIN_WIDTH, inkRuns, inkWidth } from '../../apps/clicker/src/view/ink-shape';
import { keyAction, zoneAction } from '../../apps/clicker/src/view/actions';
import { NO_HOLDS, applyHold, isInking, isSpotlight, pointAllowed } from '../../apps/clicker/src/view/holds';
import { CLICKER_APP_NAME, CLICKER_LAYOUT, slideLabel, slidePatch } from '../../apps/clicker/src/view/pad-layout';
import { createPhone, type PhoneStatus } from '../../apps/clicker/src/view/phone';
import type { Action } from '../../apps/clicker/src/view/actions';
import type { DisplayPatch, Pad, PadStatus } from 'planchette';
import { CHROME_AWAKE_MS, chromeVisible } from '../../apps/clicker/src/view/presence';
import { HINT_KEY, markHintDone, shouldShowHint } from '../../apps/clicker/src/view/hint';
import { parseHex, toRgba } from '../../apps/clicker/src/view/color';
import { forgetNotes, type KeyedStorage } from '../../apps/clicker/src/view/forget';
import { cobwebPath } from '../../apps/clicker/src/view/decor';
import {
  MESSAGE_NO_READER,
  MESSAGE_WOULD_NOT_OPEN,
  NOTES_KEY_PREFIX,
  DeckOpenError,
  deckErrorMessage,
  logic,
  looksLikePdf,
  phoneThumbnail,
  startingNotes,
} from '../../apps/clicker/src/view/adapter';
import { THUMBNAIL_MAX_CHARS } from '../../apps/clicker/src/pdf/thumbnail-ladder';

describe('geometry', () => {
  it('clamps to 0..1 and treats NaN as 0', () => {
    expect(clamp01(-2)).toBe(0);
    expect(clamp01(0.25)).toBe(0.25);
    expect(clamp01(7)).toBe(1);
    expect(clamp01(NaN)).toBe(0);
    expect(clamp01(Infinity)).toBe(1);
  });

  it('fills a 16:9 stage with a 16:9 slide', () => {
    expect(fitRect({ width: 1280, height: 720 }, 16 / 9)).toEqual({ x: 0, y: 0, width: 1280, height: 720 });
  });

  it('pillarboxes a 4:3 slide on a 16:9 stage', () => {
    const r = fitRect({ width: 1280, height: 720 }, 4 / 3);
    expect(r.height).toBe(720);
    expect(r.width).toBeCloseTo(960, 9);
    expect(r.x).toBeCloseTo(160, 9);
    expect(r.y).toBe(0);
  });

  it('letterboxes a 16:9 slide on a 4:3 stage', () => {
    const r = fitRect({ width: 1024, height: 768 }, 16 / 9);
    expect(r.width).toBe(1024);
    expect(r.height).toBeCloseTo(576, 9);
    expect(r.x).toBe(0);
    expect(r.y).toBeCloseTo(96, 9);
  });

  it('falls back to 16:9 and a 1 px stage for bad input', () => {
    expect(fitRect({ width: 1600, height: 900 }, NaN)).toEqual(fitRect({ width: 1600, height: 900 }, DEFAULT_ASPECT));
    const tiny = fitRect({ width: 0, height: -5 }, 1);
    expect(tiny).toEqual({ x: 0, y: 0, width: 1, height: 1 });
  });

  it('maps a stage point to pixels across the whole stage, bars included', () => {
    expect(unitToStage({ x: 0.5, y: 0.5 }, { width: 1280, height: 720 })).toEqual({ x: 640, y: 360 });
    expect(unitToStage({ x: 2, y: -1 }, { width: 1280, height: 720 })).toEqual({ x: 1280, y: 0 });
  });

  it('keeps ink on the slide when the laser is over a letterbox bar', () => {
    const stage = { width: 1280, height: 720 };
    const slide = fitRect(stage, 4 / 3); // x from 160 to 1120
    expect(stageUnitToSlideUnit({ x: 0, y: 0.5 }, stage, slide)).toEqual({ x: 0, y: 0.5 });
    expect(stageUnitToSlideUnit({ x: 1, y: 0.5 }, stage, slide)).toEqual({ x: 1, y: 0.5 });
    const middle = stageUnitToSlideUnit({ x: 0.5, y: 0.25 }, stage, slide);
    expect(middle.x).toBeCloseTo(0.5, 9);
    expect(middle.y).toBeCloseTo(0.25, 9);
    expect(slideUnitToStage({ x: 0, y: 1 }, slide)).toEqual({ x: slide.x, y: 720 });
  });

  it('maps everything to the corner of a slide with no area', () => {
    const empty = { x: 10, y: 20, width: 0, height: 0 };
    expect(stageUnitToSlideUnit({ x: 0.7, y: 0.7 }, { width: 100, height: 100 }, empty)).toEqual({ x: 0, y: 0 });
  });
});

describe('laser trail', () => {
  it('adds points, clamps them and keeps the newest last', () => {
    let trail: Trail = [];
    trail = pushTrail(trail, { x: 0.1, y: 0.2 }, 100);
    trail = pushTrail(trail, { x: 1.5, y: -3 }, 116);
    expect(trail).toEqual([
      { x: 0.1, y: 0.2, t: 100 },
      { x: 1, y: 0, t: 116 },
    ]);
  });

  it('drops points older than the lifetime', () => {
    let trail: Trail = [];
    trail = pushTrail(trail, { x: 0, y: 0 }, 0);
    trail = pushTrail(trail, { x: 0.5, y: 0.5 }, 200);
    trail = pushTrail(trail, { x: 1, y: 1 }, TRAIL_MS + 1);
    expect(trail.map((p) => p.t)).toEqual([200, TRAIL_MS + 1]);
    expect(pruneTrail(trail, 10_000)).toEqual([]);
    expect(pruneTrail(trail, TRAIL_MS + 1)).toBe(trail);
  });

  it('never holds more than the maximum number of points', () => {
    let trail: Trail = [];
    for (let i = 0; i < 200; i++) trail = pushTrail(trail, { x: 0.5, y: 0.5 }, i);
    expect(trail.length).toBe(TRAIL_MAX_POINTS);
    expect(trail[trail.length - 1]?.t).toBe(199);
  });

  it('ignores bad points and starts again when time runs backwards', () => {
    const trail = pushTrail([], { x: 0.5, y: 0.5 }, 500);
    expect(pushTrail(trail, { x: NaN, y: 0.5 }, 510)).toBe(trail);
    expect(pushTrail(trail, { x: 0.5, y: 0.5 }, NaN)).toBe(trail);
    expect(pushTrail(trail, { x: 0.2, y: 0.2 }, 100)).toEqual([{ x: 0.2, y: 0.2, t: 100 }]);
  });

  it('fades from 1 to 0 over the lifetime', () => {
    expect(trailAlpha(0)).toBe(1);
    expect(trailAlpha(TRAIL_MS / 2)).toBeCloseTo(0.25, 9);
    expect(trailAlpha(TRAIL_MS)).toBe(0);
    expect(trailAlpha(TRAIL_MS * 4)).toBe(0);
    expect(trailAlpha(-50)).toBe(1);
  });

  it('makes one segment per pair of points, strongest at the head', () => {
    let trail: Trail = [];
    trail = pushTrail(trail, { x: 0, y: 0 }, 0);
    trail = pushTrail(trail, { x: 0.5, y: 0 }, 100);
    trail = pushTrail(trail, { x: 1, y: 0 }, 200);
    const segments = trailSegments(trail, 200);
    expect(segments).toHaveLength(2);
    expect(segments[1]?.alpha).toBe(1);
    expect(segments[0]?.alpha).toBeLessThan(1);
    expect(trailSegments([], 0)).toEqual([]);
  });

  it('keeps the dot solid, then fades it when it has not moved', () => {
    expect(laserOpacity(0)).toBe(1);
    expect(laserOpacity(LASER_IDLE_MS)).toBe(1);
    expect(laserOpacity(LASER_IDLE_MS + LASER_FADE_MS / 2)).toBeCloseTo(0.5, 9);
    expect(laserOpacity(LASER_IDLE_MS + LASER_FADE_MS)).toBe(0);
  });

  it('sizes the dot for a laptop and for a projector', () => {
    expect(laserRadius({ width: 1280, height: 720 })).toBeCloseTo(7.92, 9);
    expect(laserRadius({ width: 320, height: 200 })).toBe(6);
    expect(laserRadius({ width: 3840, height: 2160 })).toBe(16);
  });
});

describe('spotlight', () => {
  it('is 22 percent of the shorter side at scale 1', () => {
    expect(spotlightRadius({ width: 1280, height: 720 }, 1)).toBeCloseTo(158.4, 9);
    expect(spotlightRadius({ width: 720, height: 1280 }, 1)).toBeCloseTo(158.4, 9);
  });

  it('stops at half the shorter side and at 48 px', () => {
    expect(spotlightRadius({ width: 1280, height: 720 }, 99)).toBe(360);
    expect(spotlightRadius({ width: 300, height: 200 }, 0.5)).toBe(SPOTLIGHT_MIN_PX);
    expect(spotlightRadius({ width: 60, height: 60 }, 1)).toBe(SPOTLIGHT_MIN_PX);
  });

  it('steps the scale by a quarter and stays in range', () => {
    expect(stepSpotlightScale(1, 1)).toBe(1.25);
    expect(stepSpotlightScale(1, -1)).toBe(0.75);
    expect(stepSpotlightScale(2.5, 1)).toBe(2.5);
    expect(stepSpotlightScale(0.5, -1)).toBe(0.5);
    expect(stepSpotlightScale(NaN, 1)).toBe(1.25);
  });
});

describe('keys', () => {
  it('maps every key of requirement 8.1', () => {
    for (const key of ['ArrowRight', 'ArrowDown', 'PageDown', ' ', 'Enter']) expect(keyAction({ key })).toEqual({ type: 'next' });
    for (const key of ['ArrowLeft', 'ArrowUp', 'PageUp', 'Backspace']) expect(keyAction({ key })).toEqual({ type: 'prev' });
    expect(keyAction({ key: 'Home' })).toEqual({ type: 'first' });
    expect(keyAction({ key: 'End' })).toEqual({ type: 'last' });
    expect(keyAction({ key: 'f' })).toEqual({ type: 'fullscreen' });
    expect(keyAction({ key: 'F' })).toEqual({ type: 'fullscreen' });
    expect(keyAction({ key: 'r' })).toEqual({ type: 'recenter' });
    expect(keyAction({ key: 's' })).toEqual({ type: 'spotlight-toggle' });
    expect(keyAction({ key: 'c' })).toEqual({ type: 'clear-ink' });
    expect(keyAction({ key: 'n' })).toEqual({ type: 'notes' });
    expect(keyAction({ key: 't' })).toEqual({ type: 'timer' });
    expect(keyAction({ key: '[' })).toEqual({ type: 'spotlight-size', direction: -1 });
    expect(keyAction({ key: ']' })).toEqual({ type: 'spotlight-size', direction: 1 });
    expect(keyAction({ key: 'Escape' })).toEqual({ type: 'escape' });
    expect(keyAction({ key: '?' })).toEqual({ type: 'keys' });
    expect(keyAction({ key: '?', inTextField: true })).toBeNull();
    expect(keyAction({ key: '?', repeat: true })).toBeNull();
  });

  it('leaves browser shortcuts and typing alone', () => {
    expect(keyAction({ key: 'r', ctrlKey: true })).toBeNull();
    expect(keyAction({ key: 'f', metaKey: true })).toBeNull();
    expect(keyAction({ key: 'ArrowLeft', altKey: true })).toBeNull();
    expect(keyAction({ key: 's', inTextField: true })).toBeNull();
    expect(keyAction({ key: ' ', inTextField: true })).toBeNull();
    expect(keyAction({ key: 'Escape', inTextField: true })).toEqual({ type: 'escape' });
    expect(keyAction({ key: 'q' })).toBeNull();
    expect(keyAction({ key: '1' })).toBeNull();
  });

  it('repeats slide keys but not toggles', () => {
    expect(keyAction({ key: 'ArrowRight', repeat: true })).toEqual({ type: 'next' });
    expect(keyAction({ key: 's', repeat: true })).toBeNull();
    expect(keyAction({ key: 'f', repeat: true })).toBeNull();
  });

  it('leaves a key alone when something else already took it (8.2)', () => {
    expect(keyAction({ key: 'ArrowRight', handled: true })).toBeNull();
    expect(keyAction({ key: 's', handled: true })).toBeNull();
    expect(keyAction({ key: 'Escape', handled: true })).toBeNull();
    expect(keyAction({ key: 'ArrowRight', handled: false })).toEqual({ type: 'next' });
  });

  it('tells keyAction when the event was already handled', () => {
    const presenter = readFileSync(join(VIEW_DIR, 'presenter.ts'), 'utf8');
    expect(presenter).toMatch(/handled:\s*event\.defaultPrevented/);
  });
});

describe('zones', () => {
  it('maps taps and holds from the phone', () => {
    expect(zoneAction('prev', 'tap')).toEqual({ type: 'prev' });
    expect(zoneAction('next', 'tap')).toEqual({ type: 'next' });
    expect(zoneAction('recenter', 'tap')).toEqual({ type: 'recenter' });
    expect(zoneAction('spotlight', 'down')).toEqual({ type: 'hold', hold: 'spotlight', down: true });
    expect(zoneAction('spotlight', 'up')).toEqual({ type: 'hold', hold: 'spotlight', down: false });
    expect(zoneAction('ink', 'down')).toEqual({ type: 'hold', hold: 'ink', down: true });
    expect(zoneAction('ink', 'up')).toEqual({ type: 'hold', hold: 'ink', down: false });
  });

  it('ignores what it does not know', () => {
    expect(zoneAction('next', 'down')).toBeNull();
    expect(zoneAction('next', 'up')).toBeNull();
    expect(zoneAction('ink', 'tap')).toBeNull();
    expect(zoneAction('gas', 'down')).toBeNull();
    expect(zoneAction('', '')).toBeNull();
  });
});

describe('holds', () => {
  it('inks while either source is down', () => {
    let holds = applyHold(NO_HOLDS, { kind: 'zone', hold: 'ink', down: true });
    holds = applyHold(holds, { kind: 'mouse', down: true });
    holds = applyHold(holds, { kind: 'zone', hold: 'ink', down: false });
    expect(isInking(holds)).toBe(true);
    holds = applyHold(holds, { kind: 'mouse', down: false });
    expect(isInking(holds)).toBe(false);
  });

  it('latches the spotlight with a toggle and holds it with the zone', () => {
    let holds = applyHold(NO_HOLDS, { kind: 'spotlight-toggle' });
    expect(isSpotlight(holds)).toBe(true);
    holds = applyHold(holds, { kind: 'spotlight-toggle' });
    expect(isSpotlight(holds)).toBe(false);
    holds = applyHold(holds, { kind: 'zone', hold: 'spotlight', down: true });
    expect(isSpotlight(holds)).toBe(true);
  });

  it('releases what the phone held when the phone is lost, and nothing else', () => {
    let holds = applyHold(NO_HOLDS, { kind: 'spotlight-toggle' });
    holds = applyHold(holds, { kind: 'zone', hold: 'ink', down: true });
    holds = applyHold(holds, { kind: 'zone', hold: 'spotlight', down: true });
    holds = applyHold(holds, { kind: 'pad-lost' });
    expect(holds).toEqual({ spotlightLatched: true, spotlightZone: false, inkZone: false, inkMouse: false });
  });

  it('returns the same object when nothing changed', () => {
    expect(applyHold(NO_HOLDS, { kind: 'mouse', down: false })).toBe(NO_HOLDS);
    expect(applyHold(NO_HOLDS, { kind: 'pad-lost' })).toBe(NO_HOLDS);
    expect(applyHold(NO_HOLDS, { kind: 'zone', hold: 'ink', down: false })).toBe(NO_HOLDS);
  });
});

describe('pad layout', () => {
  it('is exactly the layout of issue #9', () => {
    expect(CLICKER_APP_NAME).toBe('Clicker');
    expect(CLICKER_LAYOUT.orientation).toBe('portrait');
    expect(CLICKER_LAYOUT.gestures).toEqual(['point']);
    expect(CLICKER_LAYOUT.theme).toBe('spectral');
    expect(CLICKER_LAYOUT.zones.map((z) => [z.id, z.area, z.mode])).toEqual([
      ['prev', 'left', 'tap'],
      ['next', 'right', 'tap'],
      ['spotlight', 'bottom', 'hold'],
      ['ink', 'top', 'hold'],
      ['recenter', 'center', 'tap'],
    ]);
    expect(CLICKER_LAYOUT.display?.map((d) => [d.id, d.kind])).toEqual([
      ['slide', 'text'],
      ['timer', 'text'],
      ['next', 'image'],
      ['notes', 'notes'],
    ]);
  });

  it('gives every zone a label and an action', () => {
    for (const zone of CLICKER_LAYOUT.zones) {
      expect(zone.label.length).toBeGreaterThan(0);
      const phase = zone.mode === 'tap' ? 'tap' : 'down';
      expect(zoneAction(zone.id, phase)).not.toBeNull();
    }
  });

  it('writes the slide number the way a person counts', () => {
    expect(slideLabel(2, 12)).toBe('3 / 12');
    expect(slideLabel(0, 1)).toBe('1 / 1');
    expect(slideLabel(99, 6)).toBe('6 / 6');
    expect(slideLabel(-4, 6)).toBe('1 / 6');
    expect(slideLabel(NaN, NaN)).toBe('1 / 1');
  });

  it('builds the patch for the phone with the ids of the layout', () => {
    const patch = slidePatch({ index: 2, pageCount: 12, note: 'Pause here', nextThumbnail: 'data:image/jpeg;base64,AAAA' });
    expect(patch).toEqual({ slide: '3 / 12', notes: 'Pause here', next: 'data:image/jpeg;base64,AAAA' });
    const displayIds = new Set(CLICKER_LAYOUT.display?.map((d) => d.id));
    for (const id of Object.keys(patch)) expect(displayIds.has(id)).toBe(true);
  });
});

describe('chrome visibility', () => {
  const quiet = { now: 100_000, lastWakeAt: 0, pointerY: null, focusInside: false, panelOpen: false };

  it('hides when nothing is happening', () => {
    expect(chromeVisible(quiet)).toBe(false);
    expect(chromeVisible({ ...quiet, pointerY: 0.5 })).toBe(false);
  });

  it('shows after a wake, at the bottom edge, with focus inside, or with a panel open', () => {
    expect(chromeVisible({ ...quiet, lastWakeAt: quiet.now - 10 })).toBe(true);
    expect(chromeVisible({ ...quiet, lastWakeAt: quiet.now - CHROME_AWAKE_MS })).toBe(false);
    expect(chromeVisible({ ...quiet, pointerY: 0.95 })).toBe(true);
    expect(chromeVisible({ ...quiet, focusInside: true })).toBe(true);
    expect(chromeVisible({ ...quiet, panelOpen: true })).toBe(true);
  });
});

describe('hint', () => {
  it('shows until the first re-centre is recorded', () => {
    const items = new Map<string, string>();
    const storage = {
      getItem: (key: string) => items.get(key) ?? null,
      setItem: (key: string, value: string) => void items.set(key, value),
    };
    expect(shouldShowHint(storage)).toBe(true);
    expect(markHintDone(storage)).toBe(true);
    expect(items.has(HINT_KEY)).toBe(true);
    expect(shouldShowHint(storage)).toBe(false);
  });

  it('works with no storage at all', () => {
    expect(shouldShowHint(null)).toBe(true);
    expect(markHintDone(null)).toBe(false);
  });
});

describe('colour', () => {
  it('parses the hex forms tokens.css uses', () => {
    expect(parseHex('#7dffc8')).toEqual({ r: 125, g: 255, b: 200 });
    expect(parseHex('  #0D0A12 ')).toEqual({ r: 13, g: 10, b: 18 });
    expect(parseHex('#fff')).toEqual({ r: 255, g: 255, b: 255 });
    expect(parseHex('spectral')).toBeNull();
    expect(parseHex('')).toBeNull();
  });

  it('writes rgba strings with a clamped alpha', () => {
    expect(toRgba({ r: 125, g: 255, b: 200 }, 0.5)).toBe('rgba(125, 255, 200, 0.5)');
    expect(toRgba({ r: 13, g: 10, b: 18 }, 4)).toBe('rgba(13, 10, 18, 1)');
    expect(toRgba({ r: 13, g: 10, b: 18 }, -1)).toBe('rgba(13, 10, 18, 0)');
  });
});

// ---------------------------------------------------------------------------
// Source rules (clicker-view 11.1, 12.2, 12.4): read the view's files as text.
// ---------------------------------------------------------------------------

const VIEW_DIR = resolve(import.meta.dirname, '../../apps/clicker/src/view');
const APP_FILES = [resolve(import.meta.dirname, '../../apps/clicker/src/main.ts')];

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name).replaceAll('\\', '/');
    if (entry.isDirectory()) return sourceFiles(path);
    return /\.(ts|css)$/.test(entry.name) ? [path] : [];
  });
}

function offendingLines(files: readonly string[], pattern: RegExp): string[] {
  return files.flatMap((file) =>
    readFileSync(file, 'utf8')
      .split('\n')
      .flatMap((line, i) => (pattern.test(line) ? [`${file}:${i + 1}: ${line.trim()}`] : [])),
  );
}

describe('view source rules', () => {
  const files = [...sourceFiles(VIEW_DIR), ...APP_FILES.map((f) => f.replaceAll('\\', '/'))];

  it('finds the view files', () => {
    expect(files.some((f) => f.endsWith('/geometry.ts'))).toBe(true);
  });

  it('writes no colour outside tokens.ts (color.ts only builds strings from tokens)', () => {
    const colour = /#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?|oklch|oklab)\(/i;
    const checked = files.filter((f) => !f.endsWith('/tokens.ts') && !f.endsWith('/color.ts'));
    expect(offendingLines(checked, colour)).toEqual([]);
  });

  it('imports the deck logic and the PDF code only in adapter.ts', () => {
    const touch = /['"]\.\.\/(?:\.\.\/)?(?:logic|pdf)(?:\/|['"])/;
    const checked = files.filter((f) => !f.endsWith('/view/adapter.ts'));
    expect(offendingLines(checked, touch)).toEqual([]);
  });

  it('reaches the kit only through planchette and its token sheet, and never the other app', () => {
    expect(offendingLines(files, /kit\/src|last-ride/)).toEqual([]);
  });

  it('has no console.log, no ts-ignore and no explicit any', () => {
    const ts = files.filter((f) => f.endsWith('.ts'));
    expect(offendingLines(ts, /console\.log|@ts-ignore|@ts-nocheck|:\s*any\b|<any>|\bas any\b/)).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// Forget my notes (clicker-view 9.7 to 9.9)
// ---------------------------------------------------------------------------

function fakeStorage(entries: Record<string, string>): KeyedStorage & { readonly data: Map<string, string> } {
  const data = new Map(Object.entries(entries));
  return {
    data,
    get length() {
      return data.size;
    },
    key: (index) => [...data.keys()][index] ?? null,
    removeItem: (key) => {
      data.delete(key);
    },
  };
}

describe('forgetNotes', () => {
  it('removes every entry with the prefix and leaves the rest', () => {
    const storage = fakeStorage({
      'planchette.clicker.notes.a1': '{}',
      'planchette.clicker.recentred': '1',
      'planchette.clicker.notes.b2': '{}',
      'someone.else': 'x',
      'planchette.clicker.notes.c3': '{}',
    });
    expect(forgetNotes(storage, 'planchette.clicker.notes.')).toEqual({ removed: 3, ok: true });
    expect([...storage.data.keys()]).toEqual(['planchette.clicker.recentred', 'someone.else']);
  });

  it('removes nothing for an empty prefix, so a mistake cannot wipe the store', () => {
    const storage = fakeStorage({ a: '1', b: '2' });
    expect(forgetNotes(storage, '')).toEqual({ removed: 0, ok: true });
    expect(storage.data.size).toBe(2);
  });

  it('says so when there is no storage or the browser refuses', () => {
    expect(forgetNotes(null, 'planchette.clicker.notes.')).toEqual({ removed: 0, ok: false });
    const refusing: KeyedStorage = {
      length: 1,
      key: () => 'planchette.clicker.notes.a1',
      removeItem: () => {
        throw new Error('blocked');
      },
    };
    expect(forgetNotes(refusing, 'planchette.clicker.notes.')).toEqual({ removed: 0, ok: false });
  });

  it('clears what the deck logic saved', () => {
    const data = new Map<string, string>();
    const storage = {
      get length() {
        return data.size;
      },
      key: (index: number) => [...data.keys()][index] ?? null,
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => {
        data.set(key, value);
      },
      removeItem: (key: string) => {
        data.delete(key);
      },
    };
    const notes = logic.setNote(logic.createNotes(3), 1, 'Say hello.');
    expect(logic.saveNotes(storage, 'abc', notes)).toBe(true);
    expect(logic.getNote(logic.loadNotes(storage, 'abc', 3), 1)).toBe('Say hello.');
    expect(forgetNotes(storage, NOTES_KEY_PREFIX)).toEqual({ removed: 1, ok: true });
    expect(logic.getNote(logic.loadNotes(storage, 'abc', 3), 1)).toBe('');
  });
});

// ---------------------------------------------------------------------------
// Adapter (clicker-view 1.5, 1.6, 6.5, 12.2)
// ---------------------------------------------------------------------------

describe('adapter', () => {
  it('uses the key prefix of the deck logic', () => {
    expect(NOTES_KEY_PREFIX).toBe('planchette.clicker.notes.');
    expect(logic.notesKey('abc').startsWith(NOTES_KEY_PREFIX)).toBe(true);
  });

  it('keeps a thumbnail the phone can take and drops a longer one', () => {
    const fits = 'x'.repeat(THUMBNAIL_MAX_CHARS);
    expect(phoneThumbnail(fits)).toBe(fits);
    expect(phoneThumbnail(`${fits}x`)).toBe('');
    expect(phoneThumbnail('')).toBe('');
  });

  it("shows the loader's own sentence, and a general one for anything else", () => {
    const fromLoader = new Error('This PDF is locked. Remove the password and drop it in again.');
    fromLoader.name = 'PdfLoadError';
    expect(deckErrorMessage(fromLoader)).toBe(fromLoader.message);
    expect(deckErrorMessage(new DeckOpenError(MESSAGE_NO_READER))).toBe(MESSAGE_NO_READER);
    expect(deckErrorMessage(new TypeError('x is undefined'))).toBe(MESSAGE_WOULD_NOT_OPEN);
    expect(deckErrorMessage('nope')).toBe(MESSAGE_WOULD_NOT_OPEN);
  });

  it('recognises a PDF by its type or its name', () => {
    expect(looksLikePdf({ name: 'talk', type: 'application/pdf' })).toBe(true);
    expect(looksLikePdf({ name: 'Talk.PDF', type: '' })).toBe(true);
    expect(looksLikePdf({ name: 'talk.pptx', type: 'application/vnd.ms-powerpoint' })).toBe(false);
  });

  it('starts with saved notes when there are any, and the built-in ones otherwise', () => {
    const empty = logic.createNotes(3);
    const saved = logic.setNote(empty, 2, 'Mine.');
    const withDeck = logic.setNote(empty, 0, 'Welcome.');
    expect(startingNotes(saved, withDeck)).toBe(saved);
    expect(startingNotes(empty, withDeck)).toBe(withDeck);
    expect(startingNotes(empty, null)).toBe(empty);
    expect(startingNotes(saved, null)).toBe(saved);
  });

  it('keeps pdf.js behind a lazy import', () => {
    const code = readFileSync(join(VIEW_DIR, 'adapter.ts'), 'utf8');
    const eager = code.split('\n').filter((line) => /^(?:import|export)\s(?!type\b).*from\s+['"]\.\.\/pdf['"]/.test(line));
    expect(eager).toEqual([]);
    expect(code).toMatch(/await import\('\.\.\/pdf'\)/);
  });
});

// ---------------------------------------------------------------------------
// Start screen decoration (clicker-view 11.3, 11.5)
// ---------------------------------------------------------------------------

describe('cobwebPath', () => {
  it('spins every spoke from the corner and joins neighbours on every ring', () => {
    const path = cobwebPath(240, 6, 5);
    const moves = path.match(/M/g) ?? [];
    expect(moves.length).toBe(6 + 5 * 5);
    expect(path.match(/M240 0L/g)?.length).toBe(6);
    expect(path.match(/Q/g)?.length).toBe(25);
  });

  it('stays inside its box and writes only plain numbers', () => {
    const path = cobwebPath(240, 6, 5);
    const numbers = (path.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);
    expect(numbers.length).toBeGreaterThan(0);
    for (const n of numbers) {
      expect(n).toBeGreaterThanOrEqual(0);
      expect(n).toBeLessThanOrEqual(240);
    }
    expect(path).toMatch(/^[MLQ\d. ]+$/);
  });

  it('still draws something sensible with too few spokes', () => {
    expect(cobwebPath(100, 0, 1).match(/M100 0L/g)?.length).toBe(2);
  });
});

describe('start screen and decoration source rules', () => {
  const css = readFileSync(join(VIEW_DIR, 'clicker.css'), 'utf8');

  it('animates only transform and opacity', () => {
    const frames = [...css.matchAll(/@keyframes[^{]+\{([\s\S]*?\})\s*\}/g)].map((m) => m[1] ?? '');
    expect(frames.length).toBeGreaterThanOrEqual(4);
    for (const body of frames) {
      const properties = [...body.matchAll(/([a-z-]+)\s*:/g)].map((m) => m[1]);
      for (const property of properties) expect(['transform', 'opacity']).toContain(property);
    }
  });

  it('keeps every animation and transition inside prefers-reduced-motion: no-preference', () => {
    const motionStart = css.indexOf('@media (prefers-reduced-motion: no-preference)');
    expect(motionStart).toBeGreaterThan(0);
    const before = css.slice(0, motionStart);
    expect(before).not.toMatch(/^\s*(?:animation|transition)[a-z-]*\s*:/m);
  });

  it('keeps the decoration out of the presenter stage', () => {
    const presenter = readFileSync(join(VIEW_DIR, 'presenter.ts'), 'utf8');
    expect(presenter).not.toMatch(/decor/);
  });
});

// ---------------------------------------------------------------------------
// The phone when a pad gives up (clicker-view 6.12)
// ---------------------------------------------------------------------------

/** A stand-in for the kit's Pad. No network and no page. */
function fakePad() {
  const listeners = new Map<string, Set<(payload: unknown) => void>>();
  const shown: DisplayPatch[] = [];
  let status: PadStatus = 'connected';
  let closes = 0;
  const emit = (event: string, payload: unknown): void => {
    for (const handler of [...(listeners.get(event) ?? [])]) handler(payload);
  };
  const pad: Pad = {
    kind: 'phone',
    get status() {
      return status;
    },
    on(event, handler) {
      const set = listeners.get(event) ?? new Set<(payload: unknown) => void>();
      listeners.set(event, set);
      const entry = handler as (payload: unknown) => void;
      set.add(entry);
      return () => {
        set.delete(entry);
      };
    },
    layout() {},
    display(patch) {
      shown.push(patch);
    },
    vibrate() {},
    recenter() {},
    close() {
      closes++;
    },
  };
  return {
    pad,
    shown,
    emit,
    setStatus(next: PadStatus): void {
      status = next;
      emit('status', next);
    },
    closes: () => closes,
    listening: () => [...listeners.values()].reduce((sum, set) => sum + set.size, 0),
  };
}

function phoneWith(pads: ReadonlyArray<ReturnType<typeof fakePad>>) {
  const statuses: PhoneStatus[] = [];
  const actions: Action[] = [];
  let asked = 0;
  const mount = { hidden: false, replaceChildren() {} } as unknown as HTMLElement;
  const phone = createPhone(
    mount,
    { onAction: (action) => actions.push(action), onPoint: () => {}, onStatus: (status) => statuses.push(status) },
    () => {
      const next = pads[asked++];
      return next ? Promise.resolve(next.pad) : Promise.reject(new Error('no more pads'));
    },
  );
  return { phone, statuses, actions, asked: () => asked };
}

const settled = (): Promise<void> => new Promise((done) => setTimeout(done, 0));

describe('createPhone when a pad gives up', () => {
  it('keeps the pad and its handlers, so the same pad can come back', async () => {
    const first = fakePad();
    const { phone, statuses, actions } = phoneWith([first]);
    phone.summon();
    await settled();
    expect(phone.status).toBe('connected');
    phone.display({ slide: '1 / 3' });

    first.setStatus('closed');
    expect(phone.status).toBe('closed');
    expect(first.closes()).toBe(0);
    expect(first.listening()).toBe(3);

    // The kit's "Scan again" revives the same pad.
    first.setStatus('connected');
    expect(phone.status).toBe('connected');
    first.emit('zone', { id: 'next', phase: 'tap', t: 0 });
    expect(actions).toEqual([{ type: 'next' }]);
    // The read-outs go out again, because the phone may be a fresh page.
    phone.display({ slide: '1 / 3' });
    expect(first.shown).toEqual([{ slide: '1 / 3' }, { slide: '1 / 3' }]);
    expect(statuses).toEqual(['pairing', 'connected', 'closed', 'connected']);
  });

  it('closes a pad that gave up before it asks for a new one', async () => {
    const first = fakePad();
    const second = fakePad();
    const { phone, actions, asked } = phoneWith([first, second]);
    phone.summon();
    await settled();
    first.setStatus('closed');

    phone.summon();
    expect(first.closes()).toBe(1);
    expect(first.listening()).toBe(0);
    expect(asked()).toBe(2);
    expect(phone.status).toBe('pairing');
    await settled();
    expect(phone.status).toBe('connected');

    first.emit('zone', { id: 'next', phase: 'tap', t: 0 });
    expect(actions).toEqual([]);
    second.emit('zone', { id: 'prev', phase: 'tap', t: 0 });
    expect(actions).toEqual([{ type: 'prev' }]);
  });

  it('does not ask again while a pad is connected or calling back', async () => {
    const first = fakePad();
    const { phone, asked } = phoneWith([first, fakePad()]);
    phone.summon();
    await settled();
    phone.summon();
    first.setStatus('reconnecting');
    phone.summon();
    expect(asked()).toBe(1);
    expect(first.closes()).toBe(0);
  });
});

describe('room for the virtual phone (clicker-view 10.6)', () => {
  const css = readFileSync(join(VIEW_DIR, 'clicker.css'), 'utf8');

  it('lifts the virtual phone above the bar and leaves the bar its full width', () => {
    const bar = /\.ck-chrome \{[^}]*min-height:\s*(\d+)px/.exec(css);
    const lift = /\.ck-pairing \{\s*--pl-ghost-bottom:\s*(\d+)px/.exec(css);
    expect(bar).not.toBeNull();
    expect(lift).not.toBeNull();
    expect(Number(lift?.[1])).toBe(Number(bar?.[1]) + 20);
    expect(css).not.toMatch(/\.pl-ghost\)\s*\.ck-chrome/);
  });
});

// ---------------------------------------------------------------------------
// Round 2 (clicker-view 13)
// ---------------------------------------------------------------------------

describe('loader progress (13.1)', () => {
  it('starts each stage where the one before could end, and is done only when done', () => {
    expect(loadProgress('reader', 0)).toBe(0);
    expect(loadProgress('file', 0)).toBeGreaterThanOrEqual(loadProgress('reader', 1e9));
    expect(loadProgress('slide', 0)).toBeGreaterThanOrEqual(loadProgress('file', 1e9));
    expect(loadProgress('slide', 1e9)).toBeLessThan(1);
    expect(loadProgress('done', 0)).toBe(1);
  });

  it('creeps while a stage runs and survives bad clocks', () => {
    expect(loadProgress('file', 800)).toBeGreaterThan(loadProgress('file', 100));
    expect(loadProgress('reader', NaN)).toBe(0);
    expect(loadProgress('reader', -50)).toBe(0);
    expect(loadProgress('reader', Infinity)).toBe(0);
  });

  it('shows 100 percent and a full ring only when the deck is open', () => {
    expect(loadPercent('reader', 0)).toBe(0);
    expect(loadPercent('slide', 1e9)).toBeLessThanOrEqual(99);
    expect(loadPercent('done', 0)).toBe(100);
    expect(litMarks('reader', 0)).toBe(0);
    expect(litMarks('slide', 1e9)).toBe(LOAD_MARKS - 1);
    expect(litMarks('done', 0)).toBe(LOAD_MARKS);
    expect(litMarks('done', 0, 0)).toBe(0);
  });

  it('has one plain line for every stage', () => {
    for (const line of Object.values(LOAD_STATUS)) {
      expect(line).toMatch(/^[A-Z][^!]*\.$/);
    }
  });
});

describe('lesson cards (13.9)', () => {
  const none: ReadonlySet<LessonId> = new Set();

  it('offers the lessons in order and stops when all are done', () => {
    expect(nextLesson(none)).toBe('next');
    expect(nextLesson(new Set<LessonId>(['next']))).toBe('draw');
    expect(nextLesson(new Set<LessonId>(['next', 'spotlight']))).toBe('draw');
    expect(nextLesson(new Set<LessonId>(LESSONS))).toBeNull();
  });

  it('knows which action is which lesson', () => {
    expect(lessonForAction({ type: 'next' })).toBe('next');
    expect(lessonForAction({ type: 'prev' })).toBe('next');
    expect(lessonForAction({ type: 'spotlight-toggle' })).toBe('spotlight');
    expect(lessonForAction({ type: 'hold', hold: 'spotlight', down: true })).toBe('spotlight');
    expect(lessonForAction({ type: 'hold', hold: 'ink', down: true })).toBe('draw');
    expect(lessonForAction({ type: 'hold', hold: 'ink', down: false })).toBeNull();
    expect(lessonForAction({ type: 'notes' })).toBe('notes');
    expect(lessonForAction({ type: 'timer' })).toBeNull();
    expect(lessonForAction({ type: 'keys' })).toBeNull();
  });

  it('marks a lesson once and keeps the same set after that', () => {
    const once = markTaught(none, 'draw');
    expect([...once]).toEqual(['draw']);
    expect(markTaught(once, 'draw')).toBe(once);
    expect(none.size).toBe(0);
  });

  it('remembers lessons in storage and reads rubbish as nothing', () => {
    const data = new Map<string, string>();
    const storage = { getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => void data.set(key, value) };
    expect(writeTaught(storage, new Set<LessonId>(['notes', 'next']))).toBe(true);
    expect(data.get(COACH_KEY)).toBe('next,notes');
    expect([...readTaught(storage)].sort()).toEqual(['next', 'notes']);
    data.set(COACH_KEY, 'next,,bogus, draw ,spotlight');
    expect([...readTaught(storage)].sort()).toEqual(['next', 'spotlight']);
    expect(readTaught(null).size).toBe(0);
    expect(writeTaught(null, none)).toBe(false);
    const broken = {
      getItem: (): string | null => {
        throw new Error('no');
      },
      setItem: (): void => {
        throw new Error('no');
      },
    };
    expect(readTaught(broken).size).toBe(0);
    expect(writeTaught(broken, none)).toBe(false);
  });

  it('writes every lesson in plain sentence case with a key to show', () => {
    for (const id of LESSONS) {
      const copy = LESSON_COPY[id];
      expect(copy.keys.length).toBeGreaterThan(0);
      expect(copy.text).toMatch(/^[A-Z][^!]*\.$/);
    }
  });
});

describe('cards and the ghost phone keep off the slide (14)', () => {
  const none: ReadonlySet<LessonId> = new Set();
  const base = { hintOwed: true, connected: true, virtualPad: false, pairing: false, coachReady: true, keysOpen: false, taught: none };

  it('shows the re-centre hint for a real phone, and never a lesson with it (14.1)', () => {
    expect(hintWanted(base)).toBe(true);
    expect(cardToShow(base)).toBe('hint');
  });

  it('never shows the re-centre hint for the virtual phone (14.4)', () => {
    const ghost = { ...base, virtualPad: true };
    expect(hintWanted(ghost)).toBe(false);
    // The corner goes to the first lesson instead.
    expect(cardToShow(ghost)).toBe('next');
    expect(cardToShow({ ...ghost, coachReady: false })).toBeNull();
  });

  it('shows no card while the keys sheet is open or a phone is pairing', () => {
    const owedNothing = { ...base, hintOwed: false };
    expect(cardToShow(owedNothing)).toBe('next');
    expect(cardToShow({ ...owedNothing, keysOpen: true })).toBeNull();
    expect(cardToShow({ ...owedNothing, connected: false, pairing: true })).toBeNull();
    expect(cardToShow({ ...owedNothing, taught: new Set<LessonId>(LESSONS) })).toBeNull();
  });

  it('puts away the lesson and every one after it on "Got it" (14.3)', () => {
    expect([...putAwayFrom(none, 'next')].sort()).toEqual([...LESSONS].sort());
    const after = putAwayFrom(new Set<LessonId>(['next']), 'draw');
    expect(nextLesson(after)).toBeNull();
    const all: ReadonlySet<LessonId> = new Set(LESSONS);
    expect(putAwayFrom(all, 'notes')).toBe(all);
  });

  it('keeps every lesson short (14.2)', () => {
    for (const id of LESSONS) expect(LESSON_COPY[id].text.length).toBeLessThanOrEqual(40);
  });

  it('fits the slide frame left of the virtual phone and puts cards bottom left (14.2, 14.5)', () => {
    const css = readFileSync(join(VIEW_DIR, 'clicker.css'), 'utf8');
    const presenter = readFileSync(join(VIEW_DIR, 'presenter.ts'), 'utf8');
    expect(css).toMatch(/\.pl-ghost:not\(\[data-pl-min\]\)\) \.ck-frame \{\s*right: 240px;/);
    expect(css).not.toMatch(/\.pl-ghost\) \.ck-coach/);
    expect(css).toMatch(/\.ck-hint,\s*\.ck-coach \{[^}]*left: 16px;/);
    // The slide size and the mouse points are measured on the frame, not the whole stage.
    expect(presenter).toContain('frame.clientWidth');
    expect(presenter).toContain('frame.getBoundingClientRect()');
    expect(presenter).toContain('resizeObserver.observe(frame)');
  });

  it('draws the start screen moon with no hard edge (14.6)', () => {
    const css = readFileSync(join(VIEW_DIR, 'clicker.css'), 'utf8');
    const moon = css.slice(css.indexOf('.ck-moon {'), css.indexOf('}', css.indexOf('.ck-moon {')));
    const stops = [...moon.matchAll(/(\d+)%, transparent\) (\d+)%/g)].map((m) => ({ alpha: Number(m[1]), at: Number(m[2]) }));
    expect(stops.length).toBeGreaterThan(1);
    // No step: between any two stops the glow loses at most a third of a percent of alpha per percent of radius.
    for (let i = 1; i < stops.length; i++) {
      const a = stops[i - 1]!;
      const b = stops[i]!;
      expect((a.alpha - b.alpha) / Math.max(1, b.at - a.at)).toBeLessThanOrEqual(0.34);
    }
  });
});

describe('spotlight ease (13.6)', () => {
  it('leaves from where it is and lands on the target', () => {
    expect(spotlightAmount(0, 1, 0)).toBe(0);
    expect(spotlightAmount(0, 1, SPOTLIGHT_EASE_MS)).toBe(1);
    expect(spotlightAmount(1, 0, SPOTLIGHT_EASE_MS * 3)).toBe(0);
    expect(spotlightAmount(0.4, 1, 0)).toBeCloseTo(0.4, 9);
    expect(spotlightAmount(0, 1, SPOTLIGHT_EASE_MS / 2)).toBeGreaterThan(0.5);
  });

  it('is instant when there was no change to time, and safe with bad numbers', () => {
    expect(spotlightAmount(0, 1, Infinity)).toBe(1);
    expect(spotlightAmount(0, 1, NaN)).toBe(1);
    expect(spotlightAmount(NaN, 1, 0)).toBe(0);
    expect(spotlightAmount(0, 1, -100)).toBe(0);
  });
});

describe('ink taper (13.12)', () => {
  it('is thin at both ends and full in the middle', () => {
    expect(inkWidth(0, 40)).toBeCloseTo(INK_MIN_WIDTH, 9);
    expect(inkWidth(39, 40)).toBeCloseTo(INK_MIN_WIDTH, 9);
    expect(inkWidth(20, 40)).toBe(1);
    expect(inkWidth(3, 40)).toBeGreaterThan(inkWidth(1, 40));
    expect(inkWidth(0, 2)).toBe(1);
    expect(inkWidth(0, 1)).toBe(1);
  });

  it('cuts a stroke into runs that join end to end', () => {
    expect(inkRuns(0)).toEqual([]);
    expect(inkRuns(1)).toEqual([]);
    expect(inkRuns(2)).toEqual([{ from: 0, to: 1, width: 1 }]);
    const runs = inkRuns(60);
    expect(runs[0]?.from).toBe(0);
    expect(runs[runs.length - 1]?.to).toBe(59);
    for (let i = 1; i < runs.length; i++) expect(runs[i]?.from).toBe(runs[i - 1]?.to);
    // The long middle is one run at full width.
    expect(runs.some((run) => run.width === 1 && run.to - run.from > 30)).toBe(true);
    expect(runs.length).toBeLessThan(30);
  });
});

describe('round 2 source rules (13.5, 13.7, 13.13, 13.14)', () => {
  const css = readFileSync(join(VIEW_DIR, 'clicker.css'), 'utf8');
  const presenter = readFileSync(join(VIEW_DIR, 'presenter.ts'), 'utf8');
  const start = readFileSync(join(VIEW_DIR, 'start-screen.ts'), 'utf8');

  it('keeps the labels and hooks other code and scripts use', () => {
    for (const label of ['Previous slide', 'Next slide', 'Spotlight', 'Clear ink', 'Notes', 'Re-centre', 'Full screen', 'Summon a phone', 'Close deck', 'Presenter controls', 'Got it', 'Forget my notes']) {
      expect(presenter).toContain(`'${label}'`);
    }
    for (const text of ['Phone connected', 'Waiting for a phone', 'Calling the phone back', 'No phone found']) expect(presenter).toContain(text);
    for (const label of ['Choose a PDF', 'Try the sample deck', 'Drop a PDF here', 'Open a deck', 'The file never leaves this computer.']) {
      expect(start).toContain(label);
    }
    for (const name of ['ck-stage', 'ck-chrome', 'ck-chrome-tools', 'ck-notes', 'ck-hint', 'ck-pairing', 'ck-skip', 'ck-timer', 'ck-counter', 'ck-phone-text']) {
      expect(presenter).toContain(name);
    }
  });

  it('gives every button a focus ring of 3 px and a pressed state', () => {
    expect(css).toMatch(/:focus-visible \{\s*outline: 3px solid var\(--spectral\);\s*outline-offset: 3px;/);
    expect(css).toMatch(/\.ck-button:active:not\(:disabled\),\s*\.ck-chrome-button:active:not\(:disabled\) \{\s*transform: scale\(0\.97\);/);
    expect(css).toMatch(/\.ck-button,\s*\.ck-chrome-button \{\s*transition: transform 80ms/);
  });

  it('moves slides, panels and cards only where motion is welcome', () => {
    const motion = css.slice(css.indexOf('@media (prefers-reduced-motion: no-preference)'));
    for (const name of ['ck-slide-next', 'ck-slide-prev', 'ck-panel-in', 'ck-panel-out', 'ck-card-in', 'ck-card-out', 'ck-ring-out']) {
      expect(motion).toContain(`@keyframes ${name}`);
      expect(motion).toMatch(new RegExp(`animation: ${name} `));
    }
  });

  it('keeps the bar in three named groups', () => {
    for (const group of ['Slides and time', 'Tools', 'Phone and screen']) expect(presenter).toContain(`'aria-label': '${group}'`);
  });
});

describe('one laser source at a time (13.12)', () => {
  const mouseInk = applyHold(NO_HOLDS, { kind: 'mouse', down: true });
  const zoneInk = applyHold(NO_HOLDS, { kind: 'zone', hold: 'ink', down: true });
  const presenterSource = readFileSync(join(VIEW_DIR, 'presenter.ts'), 'utf8');

  it('lets both sources aim when nobody is drawing with a real phone', () => {
    const context = { holds: NO_HOLDS, virtualPad: false, mouseOnStage: true };
    expect(pointAllowed('mouse', context)).toBe(true);
    expect(pointAllowed('phone', context)).toBe(true);
  });

  it('keeps phone points out of a stroke the mouse is drawing', () => {
    const context = { holds: mouseInk, virtualPad: false, mouseOnStage: true };
    expect(pointAllowed('mouse', context)).toBe(true);
    expect(pointAllowed('phone', context)).toBe(false);
  });

  it('keeps mouse points out of a stroke a real phone is drawing', () => {
    const context = { holds: zoneInk, virtualPad: false, mouseOnStage: true };
    expect(pointAllowed('phone', context)).toBe(true);
    expect(pointAllowed('mouse', context)).toBe(false);
  });

  it('follows the mouse, not its copy, while the virtual phone is connected', () => {
    for (const holds of [NO_HOLDS, mouseInk, zoneInk]) {
      const context = { holds, virtualPad: true, mouseOnStage: true };
      expect(pointAllowed('mouse', context)).toBe(true);
      expect(pointAllowed('phone', context)).toBe(false);
    }
    // Off the stage the virtual phone is the only source left.
    expect(pointAllowed('phone', { holds: NO_HOLDS, virtualPad: true, mouseOnStage: false })).toBe(true);
  });

  it('asks before every point from either source', () => {
    expect(presenterSource).toContain("setLaser(point, 'phone')");
    expect(presenterSource).toContain("setLaser(point, 'mouse')");
    expect(presenterSource).toContain('if (!pointAllowed(source,');
  });
});
