import { describe, expect, it } from 'vitest';
import {
  BARS,
  BPM,
  FINISH_PHRASE,
  GAMEOVER_PHRASE,
  HOOK_BAR,
  LOOP_STEPS,
  MUSIC_CEILING,
  MUSIC_LEVEL,
  SECTION_BARS,
  START,
  STEPS_PER_BAR,
  STEP_SECONDS,
  STINGER_SECONDS,
  barsDiffer,
  due,
  follow,
  hz,
  inScale,
  jumpTo,
  loopNotes,
  louder,
  notesAt,
  worstCase,
} from '../../apps/last-ride/src/audio/score';
import type { Follow, Signal } from '../../apps/last-ride/src/audio/score';
import { WAIL_GAP, WAIL_RANGES, wailAllowed, wailShape } from '../../apps/last-ride/src/audio/wail';

function run(signals: readonly (readonly [number, Signal | null])[]): Follow {
  return signals.reduce<Follow>((f, [t, s]) => follow(f, s, t), START);
}

describe('the loop (Req 1)', () => {
  it('is 32 bars of 8 eighth-note steps at 84 bpm, about 91 s', () => {
    expect(BARS).toBe(32);
    expect(STEPS_PER_BAR).toBe(8);
    expect(LOOP_STEPS).toBe(256);
    expect(BPM).toBe(84);
    expect(LOOP_STEPS * STEP_SECONDS).toBeCloseTo(91.43, 1);
  });

  it('has a theme and a variation that differ bar for bar (Req 1.1)', () => {
    for (let bar = 0; bar < SECTION_BARS; bar += 1) expect(barsDiffer(bar, bar + SECTION_BARS)).toBe(true);
  });

  it('has every layer (Req 1.3)', () => {
    const layers = new Set(loopNotes().map((n) => n.layer));
    expect([...layers].sort()).toEqual(['box', 'lead', 'organ', 'pulse', 'tick']);
  });

  it('plays the lead only now and then', () => {
    const leadBars = new Set<number>();
    for (let k = 0; k < LOOP_STEPS; k += 1) {
      if (notesAt(k).some((n) => n.layer === 'lead')) leadBars.add(Math.floor(k / STEPS_PER_BAR));
    }
    expect(leadBars.size).toBe(16);
  });

  it('starts on a D minor chord and knows its scale', () => {
    const organ = notesAt(0).filter((n) => n.layer === 'organ').map((n) => n.midi);
    expect(organ).toEqual([62, 65, 69]);
    expect(inScale(62)).toBe(true); // D
    expect(inScale(73)).toBe(true); // C sharp
    expect(inScale(66)).toBe(false); // F sharp
    expect(hz(69)).toBe(440);
  });

  it('keeps the stingers in range, the finish lifting to D major', () => {
    for (const n of [...FINISH_PHRASE, ...GAMEOVER_PHRASE]) {
      expect(hz(n.midi)).toBeGreaterThan(30);
      expect(hz(n.midi)).toBeLessThan(2000);
    }
    expect(FINISH_PHRASE.some((n) => n.midi === 66)).toBe(true);
  });
});

describe('the hook (Req 2.1, 2.3)', () => {
  it('starts on wake and after go with the theremin within 3 s', () => {
    for (const now of [0, 0.4, 123.45]) {
      const { origin, next } = jumpTo(HOOK_BAR, now);
      expect(origin + next * STEP_SECONDS).toBeCloseTo(now + 0.1, 9);
      const first = due(next, origin, now, 0.3).steps[0] ?? -1;
      expect(first).toBe(next);
      const lead = notesAt(next).find((n) => n.layer === 'lead');
      expect(lead).toBeDefined();
      expect(origin + next * STEP_SECONDS - now).toBeLessThan(3);
    }
  });
});

describe('levels (Req 4)', () => {
  it('keeps every state under the ceiling and the ceiling under the master level', () => {
    for (const s of ['title', 'race', 'last', 'end'] as const) expect(worstCase(s) * MUSIC_LEVEL).toBeLessThanOrEqual(MUSIC_CEILING);
    expect(MUSIC_CEILING).toBeLessThan(0.7);
    expect(worstCase('title')).toBeLessThan(worstCase('race'));
    expect(worstCase('race')).toBeLessThan(worstCase('last'));
  });
});

describe('the scheduler (Req 3)', () => {
  it('hands out the steps in the look-ahead window, then carries on', () => {
    const a = due(0, 0, 0, 1);
    expect(a.steps).toEqual([0, 1, 2]);
    const b = due(a.next, 0, 0.05, 1);
    expect(b.steps).toEqual([]);
    const c = due(b.next, 0, 0.4, 1);
    expect(c.steps).toEqual([3]);
  });

  it('skips steps that are already late instead of bursting them', () => {
    const r = due(0, 0, 10, 0.3);
    expect(r.steps[0]).toBe(Math.ceil((10 - STEP_SECONDS / 2) / STEP_SECONDS));
    expect(r.steps.length).toBe(1);
  });

  it('ignores a clock that is not a number', () => {
    expect(due(5, 0, Number.NaN, 0.3)).toEqual({ steps: [], next: 5 });
  });
});

describe('following the race (Req 2)', () => {
  it('goes title, race, last lap, end, title over a whole race', () => {
    let f = follow(START, { kind: 'wake' }, 0);
    expect(f.state).toBe('title');
    f = follow(f, { kind: 'event', type: 'countdown' }, 1);
    f = follow(f, { kind: 'engine', on: false }, 1.5);
    expect(f.state).toBe('title');
    f = follow(f, { kind: 'event', type: 'go' }, 4);
    expect(f.state).toBe('race');
    f = follow(f, { kind: 'engine', on: true }, 4.1);
    f = follow(f, { kind: 'event', type: 'lap', lap: 2 }, 24);
    expect(f.state).toBe('race');
    f = follow(f, { kind: 'event', type: 'lap', lap: 3 }, 44);
    expect(f.state).toBe('last');
    f = follow(f, { kind: 'event', type: 'finish' }, 64);
    expect(f.state).toBe('end');
    f = follow(f, { kind: 'engine', on: false }, 65);
    expect(f.state).toBe('end');
    f = follow(f, null, 64 + STINGER_SECONDS);
    expect(f.state).toBe('title');
  });

  it('falls back to the title on a pause and returns to the last lap after it', () => {
    const f = run([
      [0, { kind: 'event', type: 'go' }],
      [1, { kind: 'event', type: 'lap', lap: 3 }],
      [2, { kind: 'engine', on: false }],
      [3, { kind: 'engine', on: false }],
    ]);
    expect(f.state).toBe('last');
    const paused = follow(f, { kind: 'engine', on: false }, 3.6);
    expect(paused.state).toBe('title');
    expect(follow(paused, { kind: 'engine', on: true }, 9).state).toBe('last');
  });

  it('forgets the last lap on a new countdown, and plays the falling phrase on a game over', () => {
    const f = run([
      [0, { kind: 'event', type: 'go' }],
      [1, { kind: 'event', type: 'lap', lap: 3 }],
      [2, { kind: 'event', type: 'countdown' }],
    ]);
    expect(f).toEqual(START);
    expect(follow(f, { kind: 'event', type: 'gameover' }, 3).state).toBe('end');
  });

  it('lets the louder state win when two synths share the music', () => {
    expect(louder('title', 'race')).toBe('race');
    expect(louder('last', 'race')).toBe('last');
    expect(louder('end', 'last')).toBe('end');
  });
});

describe('the ghost wail (Req 5)', () => {
  it('stays in its ranges at the edges of the random source', () => {
    for (const r of [0, 1, 0.5, Number.NaN, 7, -3]) {
      const w = wailShape(() => r);
      expect(w.seconds).toBeGreaterThanOrEqual(WAIL_RANGES.seconds[0]);
      expect(w.seconds).toBeLessThanOrEqual(WAIL_RANGES.seconds[1]);
      expect(w.detune.length === 2 || w.detune.length === 3).toBe(true);
    }
  });

  it('lets one wail through per gap', () => {
    expect(wailAllowed(null, 3)).toBe(true);
    expect(wailAllowed(3, 3 + WAIL_GAP / 2)).toBe(false);
    expect(wailAllowed(3, 3 + WAIL_GAP)).toBe(true);
  });
});
