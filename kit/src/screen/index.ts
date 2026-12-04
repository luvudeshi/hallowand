// connect(): the one function an app calls. It gives the driver in connect.ts the real
// clock, the real transports and, when there is a page, the overlay and the ghost phone.
// Spec: .kiro/specs/kit-screen/ (requirements 1 and 2).

import type { ConnectOptions, Pad } from '../types';
import { headlessUi, openPad, type ScreenEnv } from './connect';
import { broadcastTransport, loopbackTransport, peerTransport } from './deps';
import { createOverlay } from './overlay';
import { pairOrigin } from './pair-origin';
import { headlessGhost } from './virtual-client';
import { startGhostPhone } from './virtual-phone';

/** The newest Pad drawn in each mount. */
const padOnMount = new WeakMap<object, Pad>();

/**
 * An app that calls connect() again on a mount whose earlier pad gave up has moved on.
 * Close that pad, so its "No answer" screen does not stay behind the new overlay.
 * A pad that is connected or still reconnecting is left alone.
 */
export function retireGaveUp(mount: object, pads: WeakMap<object, Pad> = padOnMount): void {
  const earlier = pads.get(mount);
  if (!earlier || earlier.status !== 'closed') return;
  pads.delete(mount);
  earlier.close();
}

function pageMount(options: ConnectOptions): HTMLElement | null {
  const hasPage = typeof document !== 'undefined' && typeof window !== 'undefined';
  return hasPage ? (options.mount ?? document.body) : null;
}

function pageEnv(mount: HTMLElement | null): ScreenEnv {
  const devTabs = mount !== null && new URLSearchParams(window.location.search).get('dev') === 'tabs';
  return {
    clock: {
      now: () => Date.now(),
      setTimeout: (fn, ms) => globalThis.setTimeout(fn, ms),
      clearTimeout: (id) => globalThis.clearTimeout(id as ReturnType<typeof globalThis.setTimeout>),
    },
    ui: mount ? createOverlay(mount) : headlessUi(),
    makeTransport: () => (devTabs ? broadcastTransport() : peerTransport()),
    makeLoopback: () => loopbackTransport(),
    startGhost: (start) => (mount ? startGhostPhone(start, mount) : headlessGhost(start)),
    origin: mount ? pairOrigin(window.location.origin, import.meta.url) : 'http://localhost',
    devTabs,
  };
}

/**
 * Pair a phone with this page. Shows the pairing overlay in `options.mount` and resolves
 * with a Pad when a phone, or the ghost phone, says hello.
 */
export function connect(options: ConnectOptions): Promise<Pad> {
  try {
    const mount = pageMount(options);
    if (mount) retireGaveUp(mount);
    const pending = openPad(options, pageEnv(mount));
    if (mount) {
      pending.then(
        (pad) => padOnMount.set(mount, pad),
        () => {},
      );
    }
    return pending;
  } catch (error) {
    return Promise.reject(error instanceof Error ? error : new Error('[planchette] connect() failed'));
  }
}
