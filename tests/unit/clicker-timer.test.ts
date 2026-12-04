import { describe, expect, it } from 'vitest';
import { formatClock, parseClock } from '../../apps/clicker/src/logic/clock';
import {
  createTimer,
  elapsedMs,
  pauseTimer,
  resetTimer,
  startTimer,
} from '../../apps/clicker/src/logic/timer';

describe('clicker timer', () => {
  it('starts paused at zero', () => {
    const t = createTimer();
    expect(t.running).toBe(false);
    expect(elapsedMs(t, 123456)).toBe(0);
  });

  it('counts while running', () => {
    const t = startTimer(createTimer(), 1000);
    expect(elapsedMs(t, 1000)).toBe(0);
    expect(elapsedMs(t, 4500)).toBe(3500);
  });

  it('keeps the time when paused and carries on after a restart', () => {
    let t = startTimer(createTimer(), 1000);
    t = pauseTimer(t, 3000);
    expect(elapsedMs(t, 99999)).toBe(2000);
    t = startTimer(t, 10000);
    expect(elapsedMs(t, 10500)).toBe(2500);
  });

  it('ignores a second start or a second pause', () => {
    const running = startTimer(createTimer(), 5);
    expect(startTimer(running, 50)).toBe(running);
    const paused = pauseTimer(running, 10);
    expect(pauseTimer(paused, 20)).toBe(paused);
  });

  it('resets', () => {
    expect(resetTimer()).toEqual(createTimer());
  });

  it('never goes negative when now is before the start', () => {
    const t = startTimer(createTimer(), 1000);
    expect(elapsedMs(t, 500)).toBe(0);
    expect(pauseTimer(t, 500).accumulatedMs).toBe(0);
  });

  it('ignores a bad now', () => {
    const t = createTimer();
    expect(startTimer(t, NaN)).toBe(t);
    const running = startTimer(t, 0);
    expect(elapsedMs(running, NaN)).toBe(0);
  });
});

describe('clicker clock', () => {
  it.each([
    [0, '00:00'],
    [5, '00:05'],
    [59, '00:59'],
    [60, '01:00'],
    [3599, '59:59'],
    [3600, '60:00'],
    [3725, '62:05'],
    [6000, '100:00'],
  ])('formats %s seconds as %s', (s, text) => {
    expect(formatClock(s)).toBe(text);
  });

  it('rounds down and clamps', () => {
    expect(formatClock(59.99)).toBe('00:59');
    expect(formatClock(-4)).toBe('00:00');
    expect(formatClock(-0.5)).toBe('00:00');
  });

  it('shows 00:00 for values that are not finite', () => {
    expect(formatClock(NaN)).toBe('00:00');
    expect(formatClock(Infinity)).toBe('00:00');
    expect(formatClock(-Infinity)).toBe('00:00');
  });

  it('stays readable for huge values', () => {
    expect(formatClock(1e300)).toMatch(/^\d+:\d\d$/);
  });

  it('parses what it formats', () => {
    expect(parseClock('62:05')).toBe(3725);
    expect(parseClock('00:00')).toBe(0);
  });

  it.each(['', '1:05', '12:60', '12:5', '-1:00', '12:05 ', 'ab:cd', '12:05:00'])('rejects %j', (text) => {
    expect(parseClock(text)).toBeNull();
  });
});
