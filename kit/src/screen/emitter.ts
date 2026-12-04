// Typed handler lists for PadEvents. Pure: no DOM, no timers.
// Spec: .kiro/specs/kit-screen/ (requirement 7.1, 7.2, 7.9; property 10).

import type { PadEvents } from '../types';

type Handler<E extends keyof PadEvents> = (payload: PadEvents[E]) => void;

interface Entry {
  readonly call: (payload: never) => void;
  live: boolean;
}

export interface Emitter {
  /** Subscribe. Returns the function that unsubscribes. */
  on<E extends keyof PadEvents>(event: E, handler: Handler<E>): () => void;
  emit<E extends keyof PadEvents>(event: E, payload: PadEvents[E]): void;
  /** Drop every handler and refuse new ones. Nothing is called after this. */
  seal(): void;
}

export function createEmitter(warn: (line: string) => void = (line) => console.warn(line)): Emitter {
  const lists = new Map<keyof PadEvents, Entry[]>();
  let sealed = false;

  return {
    on(event, handler) {
      if (sealed || typeof handler !== 'function') return () => {};
      const entry: Entry = { call: handler as (payload: never) => void, live: true };
      lists.set(event, [...(lists.get(event) ?? []), entry]);
      return () => {
        if (!entry.live) return;
        entry.live = false;
        const current = lists.get(event);
        if (current) lists.set(event, current.filter((e) => e !== entry));
      };
    },
    emit(event, payload) {
      const list = lists.get(event);
      if (!list) return;
      // The list is replaced, never changed in place, so this loop sees the handlers
      // that were subscribed when the emit began. `live` skips ones removed since.
      for (const entry of list) {
        if (!entry.live) continue;
        try {
          entry.call(payload as never);
        } catch {
          warn(`[planchette] a "${event}" handler threw`);
        }
      }
    },
    seal() {
      sealed = true;
      for (const list of lists.values()) for (const entry of list) entry.live = false;
      lists.clear();
    },
  };
}
