// The first-time "aim at the centre and tap re-centre" hint. Pure: storage is passed in.

/** The part of `localStorage` the hint uses. */
export interface HintStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export const HINT_KEY = 'planchette.clicker.recentred';
const DONE = '1';

/** True until a re-centre has been recorded in this browser. Never throws. */
export function shouldShowHint(storage: HintStorage | null): boolean {
  if (storage === null) return true;
  try {
    return storage.getItem(HINT_KEY) !== DONE;
  } catch {
    return true;
  }
}

/** Record that the presenter has re-centred. Returns false if storage refused. Never throws. */
export function markHintDone(storage: HintStorage | null): boolean {
  if (storage === null) return false;
  try {
    storage.setItem(HINT_KEY, DONE);
    return true;
  } catch {
    return false;
  }
}
