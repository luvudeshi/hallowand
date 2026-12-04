// Which screen the game is on. A pure reducer; app.ts acts on the changes.
// The countdown is part of 'racing': the snapshot says how long is left.

export type Screen = 'title' | 'racing' | 'paused' | 'finished' | 'over';

export const SCREENS: readonly Screen[] = ['title', 'racing', 'paused', 'finished', 'over'];

export type ScreenAction = 'start' | 'restart' | 'pause' | 'resume' | 'toggle-pause' | 'blur' | 'finish' | 'gameover';

/** An end screen ignores `start` for this long, so a held gas cannot skip the result. */
export const END_HOLD = 0.8;

/**
 * The screen after an action. `sinceShown` is how many seconds the current screen
 * has been up. `start` on the title or on an end screen begins a new race.
 * `restart` (ride again) begins a new race from any screen but the title.
 */
export function reduceScreen(screen: Screen, action: ScreenAction, sinceShown = Number.POSITIVE_INFINITY): Screen {
  switch (action) {
    case 'start':
      if (screen === 'title') return 'racing';
      if (screen === 'finished' || screen === 'over') return sinceShown >= END_HOLD ? 'racing' : screen;
      return screen;
    case 'restart':
      return screen === 'title' ? screen : 'racing';
    case 'pause':
    case 'blur':
      return screen === 'racing' ? 'paused' : screen;
    case 'resume':
      return screen === 'paused' ? 'racing' : screen;
    case 'toggle-pause':
      return screen === 'racing' ? 'paused' : screen === 'paused' ? 'racing' : screen;
    case 'finish':
      return screen === 'racing' || screen === 'paused' ? 'finished' : screen;
    case 'gameover':
      return screen === 'racing' || screen === 'paused' ? 'over' : screen;
  }
}

/**
 * True when going from `before` to `after` means a fresh race must be made.
 * A `restart` always makes one, except on the title.
 */
export function startsNewRace(before: Screen, after: Screen, action?: ScreenAction): boolean {
  if (after !== 'racing') return false;
  if (action === 'restart') return before !== 'title';
  return before === 'title' || before === 'finished' || before === 'over';
}

// ---------- round 2: the words on the end screens ----------

export type ResultBand = 'first' | 'podium' | 'pack' | 'back';

/** Which line fits a finishing place among `racers`. */
export function resultBand(place: number, racers = 8): ResultBand {
  const total = Number.isFinite(racers) ? Math.max(1, Math.round(racers)) : 8;
  const p = Number.isFinite(place) ? Math.min(total, Math.max(1, Math.round(place))) : total;
  if (p === 1) return 'first';
  if (p <= 3) return 'podium';
  return p <= Math.max(3, total - 2) ? 'pack' : 'back';
}

const RESULT_LINES: Readonly<Record<ResultBand, string>> = {
  first: 'Nobody ahead of you but the fog.',
  podium: 'Close enough to smell their candle smoke.',
  pack: 'Mid-pack, in good company. The front is one clean drift away.',
  back: 'The others have had a few centuries of practice. The road is still open.',
};

/** One line in our voice for a finishing place: dry, kind, and it never blames. */
export function resultLine(place: number, racers = 8): string {
  return RESULT_LINES[resultBand(place, racers)];
}

/** The line that follows the distance on the game over screen. */
export const OVER_LINE = 'Light them again and ride.';
