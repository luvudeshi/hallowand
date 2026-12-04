import { describe, expect, it } from 'vitest';
import { formatCount, formatDistance, formatLap, formatSpeed, formatTime, layoutHud, ordinal } from '../../apps/last-ride/src/view/hud';
import { applyKey, commandFor, easeSteer, mergeInput, NO_KEYS, NO_PAD, reducePad } from '../../apps/last-ride/src/view/input';
import { ROAD, newRide, roadCurvature, stepRide } from '../../apps/last-ride/src/view/logic';
import type { Ride } from '../../apps/last-ride/src/view/logic';
import { STEP } from '../../apps/last-ride/src/view/loop';
import { KART_DEPTH, makeCamera, projectRoad, spriteBox } from '../../apps/last-ride/src/view/projection';
import { RIDE_LAYOUT, readoutsOf, statusLine } from '../../apps/last-ride/src/view/readouts';
import { RIVAL_CHARACTERS } from '../../apps/last-ride/src/view/ride';
import type { RideEvent, RideInput } from '../../apps/last-ride/src/view/ride';
import { reduceScreen, startsNewRace } from '../../apps/last-ride/src/view/screens';

const GAS: RideInput = { steer: 0, gas: true, brake: false, boost: false };

function drive(ride: Ride, input: RideInput, steps: number): { ride: Ride; events: RideEvent[] } {
  const events: RideEvent[] = [...ride.events]; // a new race already says "3"
  let now = ride;
  for (let i = 0; i < steps; i += 1) {
    now = stepRide(now, input, STEP);
    events.push(...now.events);
  }
  return { ride: now, events };
}

describe('Last Ride view: formats', () => {
  it('writes ordinals', () => {
    expect([1, 2, 3, 4, 8, 11, 12, 13, 21, 22].map(ordinal)).toEqual(['1st', '2nd', '3rd', '4th', '8th', '11th', '12th', '13th', '21st', '22nd']);
  });

  it('writes the race time as minutes, seconds and hundredths', () => {
    expect(formatTime(0)).toBe('0:00.00');
    expect(formatTime(67.42)).toBe('1:07.42');
    expect(formatTime(59.999)).toBe('1:00.00');
    expect(formatTime(100000)).toBe('99:59.99');
  });

  it('writes speed in whole km/h, laps, counts and distance', () => {
    expect(formatSpeed(10)).toBe('36');
    expect(formatSpeed(45)).toBe('162');
    expect(formatLap(2, 3)).toBe('2 / 3');
    expect(formatLap(7, 3)).toBe('3 / 3');
    expect(formatCount(12.9)).toBe('12');
    expect(formatDistance(1234.9)).toBe('1234 m');
  });
});

describe('Last Ride view: HUD layout at 1280 by 720', () => {
  const layout = layoutHud({ width: 1280, height: 720 });

  it('uses the design sizes', () => {
    expect(layout.scale).toBe(1);
    expect(layout.labelPx).toBe(18);
    expect(layout.valuePx).toBe(30);
    expect(layout.bigPx).toBe(60);
  });

  it('puts the place top left, the speed bottom right and the progress strip bottom centre', () => {
    expect(layout.place.x).toBe(20);
    expect(layout.place.y).toBe(20);
    expect(layout.speed.x + layout.speed.w).toBe(1260);
    expect(layout.speed.y + layout.speed.h).toBe(700);
    expect(layout.progress.x + layout.progress.w / 2).toBe(640);
    expect(layout.candles).toHaveLength(3);
  });
});

describe('Last Ride view: keys', () => {
  it('maps arrows and WASD to the same commands', () => {
    expect(commandFor('ArrowLeft')).toBe('left');
    expect(commandFor('KeyA')).toBe('left');
    expect(commandFor('ArrowRight')).toBe('right');
    expect(commandFor('KeyD')).toBe('right');
    expect(commandFor('ArrowUp')).toBe('gas');
    expect(commandFor('KeyW')).toBe('gas');
    expect(commandFor('ArrowDown')).toBe('brake');
    expect(commandFor('KeyS')).toBe('brake');
  });

  it('maps boost, pause, start and mute, and nothing else', () => {
    expect(commandFor('ShiftLeft')).toBe('boost');
    expect(commandFor('Space')).toBe('boost-space');
    expect(commandFor('KeyP')).toBe('pause');
    expect(commandFor('Escape')).toBe('pause');
    expect(commandFor('Enter')).toBe('start');
    expect(commandFor('KeyM')).toBe('mute');
    expect(commandFor('KeyQ')).toBeNull();
    expect(commandFor('constructor')).toBeNull();
  });

  it('eases the steering towards a held key and back to the middle', () => {
    const right = applyKey(NO_KEYS, 'KeyD', true);
    let steer = 0;
    for (let i = 0; i < 6; i += 1) steer = easeSteer(steer, right, STEP);
    expect(steer).toBeCloseTo(0.5, 5);
    for (let i = 0; i < 60; i += 1) steer = easeSteer(steer, right, STEP);
    expect(steer).toBe(1);
    for (let i = 0; i < 60; i += 1) steer = easeSteer(steer, NO_KEYS, STEP);
    expect(steer).toBe(0);
  });

  it('adds keyboard and pad steering and clamps the sum', () => {
    const pad = reducePad(reducePad(NO_PAD, { type: 'tilt', steer: 0.8 }), { type: 'zone', id: 'gas', phase: 'down' });
    expect(mergeInput(0.5, NO_KEYS, pad, false)).toEqual({ steer: 1, gas: true, brake: false, boost: false });
    expect(mergeInput(-0.5, NO_KEYS, pad, true).steer).toBeCloseTo(0.3, 9);
  });
});

describe('Last Ride view: the phone layout', () => {
  it('is the landscape wheel the issue asks for', () => {
    expect(RIDE_LAYOUT.orientation).toBe('landscape');
    expect(RIDE_LAYOUT.gestures).toEqual(['tilt', 'shake']);
    expect(RIDE_LAYOUT.zones).toEqual([
      { id: 'brake', label: 'Brake', area: 'left', mode: 'hold' },
      { id: 'gas', label: 'Gas', area: 'right', mode: 'hold' },
    ]);
    expect(RIDE_LAYOUT.display?.map((d) => [d.id, d.kind])).toEqual([
      ['place', 'text'],
      ['lap', 'text'],
      ['speed', 'text'],
      ['boost', 'meter'],
      ['status', 'text'],
    ]);
  });

  it('writes read-outs and a status line from a snapshot', () => {
    const ride = newRide(7);
    const readouts = readoutsOf(ride.snapshot, 'racing');
    // A race starts with one small boost ready, so the meter is not empty.
    expect(readouts).toEqual({
      place: '8th of 8',
      lap: 'Lap 1 / 3',
      speed: '0 km/h',
      boost: 0.35,
      status: 'Ready.',
    });
    expect(statusLine('title', ride.snapshot)).toBe('Hold gas to start.');
    for (const screen of ['title', 'racing', 'paused', 'finished', 'over'] as const) {
      expect(statusLine(screen, ride.snapshot)).not.toMatch(/!/);
    }
  });
});

describe('Last Ride view: screens', () => {
  it('walks title, racing, paused, racing, finished, racing', () => {
    let screen = reduceScreen('title', 'start');
    expect(screen).toBe('racing');
    expect(startsNewRace('title', screen)).toBe(true);
    screen = reduceScreen(screen, 'blur');
    expect(screen).toBe('paused');
    const resumed = reduceScreen(screen, 'toggle-pause');
    expect(resumed).toBe('racing');
    expect(startsNewRace('paused', resumed)).toBe(false);
    screen = reduceScreen(resumed, 'finish');
    expect(screen).toBe('finished');
    expect(reduceScreen(screen, 'start', 0.2)).toBe('finished');
    expect(reduceScreen(screen, 'start', 1)).toBe('racing');
  });
});

describe('Last Ride view: the adapter', () => {
  it('starts a race of eight on the grid with a countdown', () => {
    const { snapshot, events } = newRide(42);
    expect(snapshot.racers).toBe(8);
    expect(snapshot.rivals).toHaveLength(7);
    expect(snapshot.rivals.map((r) => r.character)).toEqual([...RIVAL_CHARACTERS]);
    expect(new Set(snapshot.rivals.map((r) => r.character)).size).toBe(7);
    expect(snapshot.countdown).toBeGreaterThan(0);
    expect(snapshot.lap).toBe(1);
    expect(snapshot.laps).toBe(3);
    expect(snapshot.lives).toBe(ROAD.lives);
    expect(snapshot.position).toBe(8);
    expect(events).toEqual([{ type: 'countdown', count: 3 }]);
  });

  it('counts down 3, 2, 1, go and holds the karts until go', () => {
    const { ride, events } = drive(newRide(42), GAS, 60 * 4);
    const counts = events.filter((e) => e.type === 'countdown').map((e) => (e.type === 'countdown' ? e.count : 0));
    expect(counts).toEqual([3, 2, 1]);
    expect(events.filter((e) => e.type === 'go')).toHaveLength(1);
    expect(ride.snapshot.countdown).toBe(0);
    expect(ride.snapshot.distance).toBeGreaterThan(0);
    expect(ride.snapshot.time).toBeGreaterThan(0);
    expect(ride.snapshot.time).toBeLessThan(1.2);
  });

  it('passes every game event on exactly once per step', () => {
    // Drive straight for a long while: the kart is bound to meet lanterns and hazards.
    const { events, ride } = drive(newRide(3), GAS, 60 * 90);
    const hits = events.filter((e) => e.type === 'hit').length;
    const relit = events.filter((e) => e.type === 'candle').length;
    const lanterns = events.filter((e) => e.type === 'lantern').length;
    expect(hits).toBeGreaterThan(0);
    // A candle goes out with each hit and comes back with each 'candle'.
    expect(hits - relit).toBe(ROAD.lives - ride.snapshot.lives);
    expect(lanterns).toBe(ride.snapshot.lanterns);
    expect(events.filter((e) => e.type === 'gameover').length).toBe(ride.snapshot.gameOver ? 1 : 0);
  });

  it('does not throw for hostile input and keeps the snapshot finite', () => {
    let ride = drive(newRide(9), GAS, 60 * 4).ride;
    for (const steer of [Number.NaN, Number.POSITIVE_INFINITY, -5]) {
      for (const dt of [Number.NaN, -1, 0, 5, STEP]) {
        ride = stepRide(ride, { steer, gas: true, brake: false, boost: true }, dt);
        const s = ride.snapshot;
        for (const v of [s.distance, s.x, s.speed, s.time, s.boostCharge, s.position]) expect(Number.isFinite(v)).toBe(true);
        expect(s.position).toBeGreaterThanOrEqual(1);
        expect(s.position).toBeLessThanOrEqual(s.racers);
      }
    }
  });

  it('gives the same bend as the logic for a seed and stays within its range', () => {
    expect(roadCurvature(5, 0)).toBe(0);
    for (let d = 0; d < 3000; d += 37) {
      const c = roadCurvature(5, d);
      expect(c).toBe(roadCurvature(5, d));
      expect(Math.abs(c)).toBeLessThanOrEqual(0.6);
    }
  });
});

describe('Last Ride view: the kart on screen at 1280 by 720', () => {
  it('sits in the lower middle of the screen, about a fifth of the width wide', () => {
    const view = { width: 1280, height: 720 };
    const camera = makeCamera(view, 0, 100);
    const slices = projectRoad(camera, () => 0, ROAD.halfWidth);
    const box = spriteBox(camera, slices, camera.z + KART_DEPTH, 0, 1.8, 1.5);
    if (!box) throw new Error('the kart must be on screen');
    expect(box.x + box.width / 2).toBeCloseTo(640, 6);
    expect(box.width).toBeGreaterThan(180);
    expect(box.width).toBeLessThan(300);
    expect(box.y + box.height).toBeGreaterThan(480);
    expect(box.y + box.height).toBeLessThan(640);
    expect(box.y).toBeGreaterThan(camera.horizonY);
  });
});
