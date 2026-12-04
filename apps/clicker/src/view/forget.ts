// "Forget my notes": remove every set of speaker notes this app has stored in the browser.
// The presenter may be on someone else's computer, so one control clears them all.
// Pure: the storage is passed in.

/** The part of `localStorage` this needs. */
export interface KeyedStorage {
  readonly length: number;
  key(index: number): string | null;
  removeItem(key: string): void;
}

export interface ForgetResult {
  /** How many stored entries were removed. */
  readonly removed: number;
  /** False when the browser refused; some notes may still be stored. */
  readonly ok: boolean;
}

/**
 * Remove every entry whose key starts with `prefix`. Other keys are left alone.
 * Never throws. An empty prefix removes nothing, so a mistake cannot wipe the whole store.
 */
export function forgetNotes(storage: KeyedStorage | null, prefix: string): ForgetResult {
  if (storage === null) return { removed: 0, ok: false };
  if (prefix === '') return { removed: 0, ok: true };
  let removed = 0;
  try {
    // List first, then remove: removing while counting would skip keys.
    const keys: string[] = [];
    for (let i = 0; i < storage.length; i++) {
      const key = storage.key(i);
      if (key !== null && key.startsWith(prefix)) keys.push(key);
    }
    for (const key of keys) {
      storage.removeItem(key);
      removed++;
    }
    return { removed, ok: true };
  } catch {
    return { removed, ok: false };
  }
}
