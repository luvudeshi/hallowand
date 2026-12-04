import { describe, expect, it } from 'vitest';
import { createGame, scoreOf, step } from '../../apps/last-ride/src/logic/game';
import { INVULN_SECONDS } from '../../apps/last-ride/src/logic/constants';
import type { GameInput, GameState, Obstacle } from '../../apps/last-ride/src/logic/types';

const IDLE: GameInput = { steer: 0, gas: false, brake: false };

/** A straight-road game with the given obstacles and any other overrides. */
function setup(over: Partial<GameState> = {}, obstacles: Obstacle[] = []): GameState {
  return { ...createGame(1, { curveScale: 0 }), obstacles, ...over };
}

const pumpkin = (id: number, z: number, x = 0): Obstacle => ({ id, kind: 'pumpkin', z, x, vx: 0, spent: false });
const lantern = (id: number, z: number, x = 0): Obstacle => ({ id, kind: 'lantern', z, x, vx: 0, spent: false });

describe('last-ride game: creating', () => {
  it('starts with three lives, in the centre lane, standing still', () => {
    const s = createGame(42);
    expect(s).toMatchObject({
      lives: 3,
      lanterns: 0,
      score: 0,
      distance: 0,
      speed: 0,
      x: 0,
      gameOver: false,
      offroad: false,
      invulnerable: 0,
      events: [],
    });
    expect(s.obstacles.length).toBeGreaterThanOrEqual(2);
    expect(s.obstacles[0]!.z).toBeGreaterThanOrEqual(60);
  });

  it('accepts any seed and treats equal normalised seeds alike', () => {
    for (const seed of [Number.NaN, Infinity, -Infinity, -1, 0.5, 1e300]) {
      expect(() => createGame(seed)).not.toThrow();
    }
    expect(createGame(-1)).toEqual(createGame(4294967295));
    expect(createGame(3.9)).toEqual(createGame(3));
    expect(createGame(1)).not.toEqual(createGame(2));
  });

  it('clamps curveScale to 0..1 and defaults it to 1', () => {
    expect(createGame(1).config.curveScale).toBe(1);
    expect(createGame(1, { curveScale: 5 }).config.curveScale).toBe(1);
    expect(createGame(1, { curveScale: -2 }).config.curveScale).toBe(0);
    expect(createGame(1, { curveScale: Number.NaN }).config.curveScale).toBe(1);
  });

  it('scoreOf is whole metres plus 50 per lantern', () => {
    expect(scoreOf(123.9, 2)).toBe(223);
  });
});

describe('last-ride game: moving', () => {
  it('steer moves the hearse sideways at 7 m/s, positive to the right', () => {
    expect(step(setup(), { ...IDLE, steer: 1 }, 0.1).x).toBeCloseTo(0.7, 10);
    expect(step(setup(), { ...IDLE, steer: -0.5 }, 0.1).x).toBeCloseTo(-0.35, 10);
  });

  it('a right-hand bend pushes the hearse to the left', () => {
    const s = step(setup({ curvature: 0.5, speed: 30 }), IDLE, 0.1);
    expect(s.x).toBeCloseTo(-0.135, 10); // 0.5 * 30² * 0.003 = 1.35 m/s
  });

  it('gas accelerates and distance follows the mean speed', () => {
    const s = step(setup(), { ...IDLE, gas: true }, 0.1);
    expect(s.speed).toBeCloseTo(1.2, 10);
    expect(s.distance).toBeCloseTo(0.06, 10);
    expect(s.time).toBeCloseTo(0.1, 10);
  });

  it('stops at the edge of the shoulder', () => {
    let s = setup();
    for (let i = 0; i < 100; i++) s = step(s, { ...IDLE, steer: 1 }, 0.1);
    expect(s.x).toBe(6);
  });

  it('clamps dt to 0.1 s and ignores a bad dt or bad steer', () => {
    expect(step(setup(), { ...IDLE, steer: 1 }, 5).x).toBeCloseTo(0.7, 10);
    expect(step(setup(), { ...IDLE, steer: 1 }, Number.NaN).x).toBe(0);
    expect(step(setup(), { ...IDLE, steer: 1 }, -1).x).toBe(0);
    expect(step(setup(), { ...IDLE, steer: Number.NaN }, 0.1).x).toBe(0);
    expect(step(setup(), { ...IDLE, steer: 9 }, 0.1).x).toBeCloseTo(0.7, 10);
    expect(step(setup(), { ...IDLE, steer: -Infinity }, 0.1).x).toBeCloseTo(-0.7, 10);
  });

  it('does not touch the state it is given', () => {
    const before = setup({ speed: 10 }, [pumpkin(1, 3)]);
    const copy = structuredClone(before);
    step(before, { ...IDLE, steer: 1, gas: true }, 0.1);
    expect(before).toEqual(copy);
  });
});

describe('last-ride game: lanterns and hits', () => {
  it('collects a lantern: +1 lantern, +50 score, event, lantern removed', () => {
    const s = step(setup({ speed: 10 }, [lantern(1, 3)]), IDLE, 0.1);
    expect(s.lanterns).toBe(1);
    expect(s.score).toBe(Math.floor(s.distance) + 50);
    expect(s.events).toEqual([{ type: 'lantern', lanterns: 1 }]);
    expect(s.obstacles.some((o) => o.id === 1)).toBe(false);
  });

  it('a pumpkin costs a life, halves the speed and starts invulnerability', () => {
    const s = step(setup({ speed: 10 }, [pumpkin(1, 3)]), IDLE, 0.1);
    expect(s.lives).toBe(2);
    expect(s.speed).toBeCloseTo(9.7 * 0.5, 10); // coasted to 9.7, then halved
    expect(s.invulnerable).toBe(INVULN_SECONDS);
    expect(s.events).toEqual([{ type: 'hit', obstacle: 'pumpkin', lives: 2 }]);
    expect(s.obstacles.find((o) => o.id === 1)?.spent).toBe(true);
  });

  it('a pumpkin in the next lane is missed', () => {
    const s = step(setup({ speed: 10 }, [pumpkin(1, 3, 3)]), IDLE, 0.1);
    expect(s.lives).toBe(3);
    expect(s.events).toEqual([]);
  });

  it('hazards do nothing while invulnerable, but lanterns still count', () => {
    const s = step(setup({ speed: 10, invulnerable: 1 }, [pumpkin(1, 3), lantern(2, 3.2)]), IDLE, 0.1);
    expect(s.lives).toBe(3);
    expect(s.speed).toBeCloseTo(9.7, 10);
    expect(s.lanterns).toBe(1);
    expect(s.invulnerable).toBeCloseTo(0.9, 10);
  });

  it('a hazard costs at most one life even when the hearse sits on it', () => {
    let s = setup({ speed: 10 }, [pumpkin(1, 3)]);
    s = step(s, IDLE, 0.1);
    expect(s.lives).toBe(2);
    s = { ...s, invulnerable: 0, speed: 0 };
    s = step(s, IDLE, 0.1);
    expect(s.lives).toBe(2);
    expect(s.events).toEqual([]);
  });

  it('one huge step cannot skip over an obstacle', () => {
    const s = step(setup({ speed: 45 }, [pumpkin(1, 2.2)]), IDLE, 10); // dt clamps to 0.1: 4.4 m
    expect(s.lives).toBe(2);
  });

  it('three hits end the game, with hit then gameover events', () => {
    let s = setup({ lives: 1, speed: 10 }, [pumpkin(1, 3)]);
    s = step(s, IDLE, 0.1);
    expect(s.lives).toBe(0);
    expect(s.gameOver).toBe(true);
    expect(s.events).toEqual([
      { type: 'hit', obstacle: 'pumpkin', lives: 0 },
      { type: 'gameover', score: s.score },
    ]);
  });

  it('after game over the state is frozen and events are empty', () => {
    const over = step(setup({ lives: 1, speed: 10 }, [pumpkin(1, 3)]), IDLE, 0.1);
    const later = step(over, { steer: 1, gas: true, brake: false }, 0.1);
    expect(later).toEqual({ ...over, events: [] });
  });
});

describe('last-ride game: leaving the road', () => {
  it('emits one offroad event when the wheels cross the edge, and again only after coming back', () => {
    let s = setup({ x: 3.5, speed: 20 });
    s = step(s, { ...IDLE, steer: 1 }, 0.1); // x = 4.2
    expect(s.offroad).toBe(true);
    expect(s.events).toEqual([{ type: 'offroad' }]);
    s = step(s, { ...IDLE, steer: 1 }, 0.1);
    expect(s.events).toEqual([]);
    for (let i = 0; i < 10; i++) s = step(s, { ...IDLE, steer: -1 }, 0.1);
    expect(s.offroad).toBe(false);
    s = step({ ...s, x: 3.5 }, { ...IDLE, steer: 1 }, 0.1);
    expect(s.events).toEqual([{ type: 'offroad' }]);
  });

  it('slows the hearse sharply without costing a life', () => {
    let s = setup({ x: 5, offroad: true, speed: 30 });
    for (let i = 0; i < 10; i++) s = step(s, { ...IDLE, gas: true }, 0.1);
    expect(s.speed).toBeLessThanOrEqual(8 + 1e-9);
    expect(s.lives).toBe(3);
    expect(s.gameOver).toBe(false);
  });
});

describe('last-ride game: event order', () => {
  it('lists offroad, then lantern and hit by position, then gameover', () => {
    const s = step(
      setup({ x: 3.5, speed: 10, lives: 1 }, [lantern(1, 3, 3), pumpkin(2, 3.3, 3)]),
      { ...IDLE, steer: 1 },
      0.1,
    );
    expect(s.events.map((e) => e.type)).toEqual(['offroad', 'lantern', 'hit', 'gameover']);
  });
});
