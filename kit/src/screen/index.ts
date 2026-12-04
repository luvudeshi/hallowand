// connect(): the one function an app calls. It gives the driver in connect.ts the real
// clock, the real transports and, when there is a page, the overlay and the ghost phone.
// Spec: .kiro/specs/kit-screen/ (requirements 1 and 2).

import type { ConnectOptions, Pad } from '../types';
import { headlessUi, openPad, type ScreenEnv } from './connect';
import { broadcastTransport, loopbackTransport, peerTransport } from './deps';
import { createOverlay } from './overlay';
import { headlessGhost } from './virtual-client';
import { startGhostPhone } from './virtual-phone';

function pageEnv(options: ConnectOptions): ScreenEnv {
  const hasPage = typeof document !== 'undefined' && typeof window !== 'undefined';
  const mount = hasPage ? (options.mount ?? document.body) : null;
  const devTabs = hasPage && new URLSearchParams(window.location.search).get('dev') === 'tabs';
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
    origin: hasPage ? window.location.origin : 'http://localhost',
    devTabs,
  };
}

/**
 * Pair a phone with this page. Shows the pairing overlay in `options.mount` and resolves
 * with a Pad when a phone, or the ghost phone, says hello.
 */
export function connect(options: ConnectOptions): Promise<Pad> {
  try {
    return openPad(options, pageEnv(options));
  } catch (error) {
    return Promise.reject(error instanceof Error ? error : new Error('[planchette] connect() failed'));
  }
}
