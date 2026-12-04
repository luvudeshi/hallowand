// The two-player screens as a pure reducer: pairing, racing, paused, results.
// Each seat has a controller; the race starts only when both are ready. start.ts acts on it.

import type { Seat } from '../../race';

export type Controller = 'none' | 'asking' | 'keys' | 'phone' | 'failed';
export type DuelScreen = 'pairing' | 'racing' | 'paused' | 'results';

export interface DuelFlow {
  readonly screen: DuelScreen;
  readonly controllers: readonly [Controller, Controller];
  /** When the current screen opened, in seconds on any clock the caller keeps. */
  readonly shownAt: number;
}

export type PhoneStatus = 'connected' | 'reconnecting' | 'closed' | 'failed';

export type FlowAction =
  | { readonly type: 'keys'; readonly seat: Seat }
  | { readonly type: 'summon'; readonly seat: Seat }
  | { readonly type: 'phone'; readonly seat: Seat; readonly status: PhoneStatus }
  | { readonly type: 'start' }
  | { readonly type: 'pause' }
  | { readonly type: 'resume' }
  | { readonly type: 'over' }
  | { readonly type: 'again' };

/** The results ignore "Race again" for this long, so a key held from the race cannot skip them. */
export const RESULTS_HOLD = 0.8;

export function newFlow(now = 0): DuelFlow {
  return { screen: 'pairing', controllers: ['none', 'none'], shownAt: now };
}

/** A seat is ready when its keys were chosen or its phone is connected. */
export function isReady(controller: Controller): boolean {
  return controller === 'keys' || controller === 'phone';
}

export function canStart(flow: DuelFlow): boolean {
  return flow.screen === 'pairing' && isReady(flow.controllers[0]) && isReady(flow.controllers[1]);
}

function withController(flow: DuelFlow, seat: Seat, next: Controller): DuelFlow {
  if (flow.controllers[seat] === next) return flow;
  const controllers: readonly [Controller, Controller] = seat === 0 ? [next, flow.controllers[1]] : [flow.controllers[0], next];
  return { ...flow, controllers };
}

function show(flow: DuelFlow, screen: DuelScreen, now: number): DuelFlow {
  return { ...flow, screen, shownAt: now };
}

/** The flow after `action`, at `now` seconds. Returns the same object when nothing changes. */
export function reduceFlow(flow: DuelFlow, action: FlowAction, now: number): DuelFlow {
  const t = Number.isFinite(now) ? now : flow.shownAt;
  switch (action.type) {
    case 'keys':
      // A connected phone is already a wheel; the keys drive that seat as well in any case.
      return flow.controllers[action.seat] === 'phone' ? flow : withController(flow, action.seat, 'keys');
    case 'summon': {
      const c = flow.controllers[action.seat];
      return c === 'phone' || c === 'asking' ? flow : withController(flow, action.seat, 'asking');
    }
    case 'phone': {
      const c = flow.controllers[action.seat];
      if (action.status === 'connected') return withController(flow, action.seat, 'phone');
      if (action.status === 'failed') return c === 'asking' ? withController(flow, action.seat, 'failed') : flow;
      // Reconnecting or closed: the kit shows its own notice. Hold the race so nobody crashes blind.
      return flow.screen === 'racing' ? show(flow, 'paused', t) : flow;
    }
    case 'start':
      return canStart(flow) ? show(flow, 'racing', t) : flow;
    case 'pause':
      return flow.screen === 'racing' ? show(flow, 'paused', t) : flow;
    case 'resume':
      return flow.screen === 'paused' ? show(flow, 'racing', t) : flow;
    case 'over':
      return flow.screen === 'racing' || flow.screen === 'paused' ? show(flow, 'results', t) : flow;
    case 'again':
      return flow.screen === 'results' && t - flow.shownAt >= RESULTS_HOLD ? show(flow, 'racing', t) : flow;
  }
}

/** What the start button says while it waits. */
export function waitingFor(flow: DuelFlow): string {
  const [a, b] = [isReady(flow.controllers[0]), isReady(flow.controllers[1])];
  if (a && b) return 'Both wheels are ready.';
  if (!a && !b) return 'Waiting for both players.';
  return a ? 'Waiting for Player 2.' : 'Waiting for Player 1.';
}
