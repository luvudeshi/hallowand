// Which screen the game is on. A pure reducer; app.ts acts on the changes.
// The countdown is part of 'racing': the snapshot says how long is left.

export type Screen = 'title' | 'racing' | 'paused' | 'finished' | 'over';

export const SCREENS: readonly Screen[] = ['title', 'racing', 'paused', 'finished', 'over'];

export type ScreenAction = 'start' | 'pause' | 'resume' | 'toggle-pause' | 'blur' | 'finish' | 'gameover';

/** An end screen ignores `start` for this long, so a held gas cannot skip the result. */
export const END_HOLD = 0.8;

/**
 * The screen after an action. `sinceShown` is how many seconds the current screen
 * has been up. `start` on the title or on an end screen begins a new race.
 */
export function reduceScreen(screen: Screen, action: ScreenAction, sinceShown = Number.POSITIVE_INFINITY): Screen {
  switch (action) {
    case 'start':
      if (screen === 'title') return 'racing';
      if (screen === 'finished' || screen === 'over') return sinceShown >= END_HOLD ? 'racing' : screen;
      return screen;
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

/** True when going from `before` to `after` means a fresh race must be made. */
export function startsNewRace(before: Screen, after: Screen): boolean {
  return after === 'racing' && (before === 'title' || before === 'finished' || before === 'over');
}
