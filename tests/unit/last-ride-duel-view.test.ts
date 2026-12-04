// Example tests for the two-player view (#53 parts 2 and 3), .kiro/specs/last-ride-view/ requirements 21 to 26.
import { describe, expect, it } from 'vitest';
import { createDuel, stepDuel } from '../../apps/last-ride/src/race';
import type { DuelState, RaceInput } from '../../apps/last-ride/src/race';
import { leaderLine, seatEvents, seatSnapshot } from '../../apps/last-ride/src/view/duel/adapter';
import { canStart, newFlow, reduceFlow, waitingFor } from '../../apps/last-ride/src/view/duel/flow';
import { layoutDuelHud, waitLines } from '../../apps/last-ride/src/view/duel/hud';
import { NO_SEAT_KEYS, applySeatKey, seatKeyFor } from '../../apps/last-ride/src/view/duel/keys';
import { onePlayerHref, wantsTwoPlayers } from '../../apps/last-ride/src/view/duel/mode';
import { duelSounds } from '../../apps/last-ride/src/view/duel/sounds';
import { newRide } from '../../apps/last-ride/src/view/logic';

describe('two players: mode', () => {
  it('starts two players only for players=2', () => {
    expect(wantsTwoPlayers('?players=2')).toBe(true);
    expect(wantsTwoPlayers('?flat=1&players=2')).toBe(true);
    expect(wantsTwoPlayers('')).toBe(false);
    expect(wantsTwoPlayers('?players=1')).toBe(false);
    expect(wantsTwoPlayers('?players=two')).toBe(false);
  });

  it('goes back to one player keeping the rest of the address', () => {
    expect(onePlayerHref('/apps/last-ride/', '?players=2')).toBe('/apps/last-ride/');
    expect(onePlayerHref('/apps/last-ride/', '?dev=tabs&players=2')).toBe('/apps/last-ride/?dev=tabs');
  });
});

describe('two players: keys', () => {
  it('maps W A S D and Space to Player 1, arrows and Enter to Player 2', () => {
    expect(seatKeyFor('KeyW')).toEqual({ seat: 0, command: 'gas' });
    expect(seatKeyFor('Space')).toEqual({ seat: 0, command: 'boost' });
    expect(seatKeyFor('ArrowLeft')).toEqual({ seat: 1, command: 'left' });
    expect(seatKeyFor('Enter')).toEqual({ seat: 1, command: 'boost' });
    expect(seatKeyFor('KeyP')).toBeNull();
  });

  it('holds gas for one seat only', () => {
    const keys = applySeatKey(NO_SEAT_KEYS, 'ArrowUp', true);
    expect(keys[1].gas).toBe(true);
    expect(keys[0].gas).toBe(false);
    expect(applySeatKey(keys, 'ArrowUp', false)[1].gas).toBe(false);
  });
});

describe('two players: flow', () => {
  it('waits for both seats, then starts', () => {
    let flow = newFlow(0);
    expect(canStart(flow)).toBe(false);
    expect(waitingFor(flow)).toBe('Waiting for both players.');
    flow = reduceFlow(flow, { type: 'keys', seat: 0 }, 1);
    expect(waitingFor(flow)).toBe('Waiting for Player 2.');
    expect(reduceFlow(flow, { type: 'start' }, 1).screen).toBe('pairing');
    flow = reduceFlow(flow, { type: 'summon', seat: 1 }, 1);
    flow = reduceFlow(flow, { type: 'phone', seat: 1, status: 'connected' }, 2);
    expect(flow.controllers).toEqual(['keys', 'phone']);
    flow = reduceFlow(flow, { type: 'start' }, 3);
    expect(flow.screen).toBe('racing');
  });

  it('a failed phone leaves the keys on offer, a lost phone pauses the race', () => {
    let flow = reduceFlow(newFlow(0), { type: 'summon', seat: 0 }, 0);
    flow = reduceFlow(flow, { type: 'phone', seat: 0, status: 'failed' }, 0);
    expect(flow.controllers[0]).toBe('failed');
    flow = reduceFlow(flow, { type: 'keys', seat: 0 }, 0);
    flow = reduceFlow(flow, { type: 'keys', seat: 1 }, 0);
    flow = reduceFlow(flow, { type: 'start' }, 0);
    flow = reduceFlow(flow, { type: 'phone', seat: 1, status: 'closed' }, 1);
    expect(flow.screen).toBe('paused');
  });

  it('results hold for 0.8 s before race again', () => {
    let flow = reduceFlow(reduceFlow(reduceFlow(newFlow(0), { type: 'keys', seat: 0 }, 0), { type: 'keys', seat: 1 }, 0), { type: 'start' }, 0);
    flow = reduceFlow(flow, { type: 'over' }, 10);
    expect(flow.screen).toBe('results');
    expect(reduceFlow(flow, { type: 'again' }, 10.5).screen).toBe('results');
    expect(reduceFlow(flow, { type: 'again' }, 10.9).screen).toBe('racing');
  });
});

describe('two players: HUD and sounds', () => {
  it('lays out a half at 1280 by 720 with 18 px text', () => {
    const l = layoutDuelHud({ width: 638, height: 720 });
    expect(l.labelPx).toBeGreaterThanOrEqual(18);
    expect(l.place.x + l.place.w).toBeLessThan(l.lap.x);
  });

  it('says when a seat waits', () => {
    const s = newRide(1).snapshot;
    expect(waitLines(s, 'Player 2')).toBeNull();
    expect(waitLines({ ...s, finished: true, finishPlace: 3 }, 'Player 2')).toEqual(['Finished 3rd.', 'Waiting for Player 2.']);
    expect(waitLines({ ...s, gameOver: true }, 'Player 1')).toEqual(['The candles are out.', 'Waiting for Player 1.']);
  });

  it('plays the countdown once for both seats', () => {
    expect(duelSounds([{ type: 'countdown', count: 3 }], [{ type: 'countdown', count: 3 }])).toEqual([{ type: 'countdown', count: 3 }]);
    expect(duelSounds([{ type: 'hit' }], [{ type: 'bump' }])).toEqual([{ type: 'hit' }, { type: 'bump' }]);
  });
});

describe('two players: adapter', () => {
  const GAS: RaceInput = { steer: 0, gas: true, brake: false };
  const IDLE: RaceInput = { steer: 0, gas: false, brake: false };

  function run(seed: number, a: RaceInput, b: RaceInput, seconds: number): DuelState {
    let duel = createDuel(seed, { lapLength: 150, laps: 1 });
    for (let t = 0; t < seconds; t += 1 / 30) duel = stepDuel(duel, [a, b], 1 / 30);
    return duel;
  }

  it('each half sees 8 racers and its own kart', () => {
    const duel = run(7, GAS, IDLE, 6);
    const left = seatSnapshot(duel, 0, 0);
    const right = seatSnapshot(duel, 1, 0);
    expect(left.racers).toBe(8);
    expect(left.rivals.length).toBe(7);
    expect(right.rivals.length).toBe(7);
    expect(left.distance).toBeGreaterThan(right.distance);
    expect(left.rivals.some((r) => r.name === 'Player 2')).toBe(true);
    expect(right.rivals.some((r) => r.name === 'Player 1')).toBe(true);
  });

  it('gives the go to both seats once the countdown ends', () => {
    let duel = createDuel(3);
    let gone = [false, false];
    for (let t = 0; t < 4; t += 1 / 30) {
      duel = stepDuel(duel, [IDLE, IDLE], 1 / 30);
      gone = [gone[0] || seatEvents(duel, 0).some((e) => e.type === 'go'), gone[1] || seatEvents(duel, 1).some((e) => e.type === 'go')];
    }
    expect(gone).toEqual([true, true]);
  });

  it('names the winner of the two', () => {
    const duel = run(11, GAS, IDLE, 40);
    expect(leaderLine(duel)).toMatch(/^Player 1 /);
    expect(leaderLine(duel)).not.toMatch(/!/);
  });
});
