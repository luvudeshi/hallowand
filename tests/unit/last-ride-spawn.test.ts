import { describe, expect, it } from 'vitest';
import {
  BASE_SPACING,
  FIRST_SPAWN_Z,
  GHOST_LIMIT,
  LANE_WIDTH,
  MIN_SPACING,
} from '../../apps/last-ride/src/logic/constants';
import { OBSTACLE_SPECS, driftGhost, overlaps } from '../../apps/last-ride/src/logic/obstacles';
import { emptyWorld, extendWorld, spacingAt, spawnObstacle } from '../../apps/last-ride/src/logic/spawn';
import type { Obstacle } from '../../apps/last-ride/src/logic/types';

const ghost = (x: number, vx: number): Obstacle => ({ id: 0, kind: 'ghost', z: 100, x, vx, spent: false });

describe('last-ride spawn', () => {
  it('obstacle weights sum to 1', () => {
    const total = Object.values(OBSTACLE_SPECS).reduce((sum, s) => sum + s.weight, 0);
    expect(total).toBeCloseTo(1, 12);
  });

  it('spacing shrinks from 48 m to a floor of 24 m', () => {
    expect(spacingAt(0)).toBe(BASE_SPACING);
    expect(spacingAt(2500)).toBeCloseTo(38, 10);
    expect(spacingAt(6000)).toBe(MIN_SPACING);
    expect(spacingAt(1e6)).toBe(MIN_SPACING);
  });

  it('the first obstacle is at FIRST_SPAWN_Z and the world fills to the horizon', () => {
    const world = extendWorld(emptyWorld(1), 160);
    expect(world.obstacles[0]?.z).toBe(FIRST_SPAWN_Z);
    expect(world.obstacles.length).toBeGreaterThanOrEqual(2);
    expect(world.nextSpawnZ).toBeGreaterThan(160);
    expect(extendWorld(world, 160)).toBe(world);
  });

  it('non-ghost obstacles sit on lane centres, ghosts start inside the limit', () => {
    let rng = emptyWorld(77).rng;
    const kinds = new Set<string>();
    for (let id = 0; id < 400; id++) {
      const made = spawnObstacle(rng, id, 100 + id);
      rng = made.rng;
      const o = made.obstacle;
      kinds.add(o.kind);
      if (o.kind === 'ghost') {
        expect(Math.abs(o.x)).toBeLessThanOrEqual(GHOST_LIMIT);
        expect(Math.abs(o.vx)).toBeGreaterThanOrEqual(1.5);
      } else {
        expect([-LANE_WIDTH, 0, LANE_WIDTH]).toContain(o.x);
        expect(o.vx).toBe(0);
      }
    }
    expect(kinds.size).toBe(4);
  });

  it('ghosts drift and bounce at the limit', () => {
    expect(driftGhost(ghost(0, 2), 0.5).x).toBeCloseTo(1, 10);
    const bounced = driftGhost(ghost(3.8, 2), 0.2);
    expect(bounced.x).toBeCloseTo(3.8, 10);
    expect(bounced.vx).toBe(-2);
    const other: Obstacle = { id: 1, kind: 'pumpkin', z: 5, x: 0, vx: 0, spent: false };
    expect(driftGhost(other, 1)).toBe(other);
  });

  it('overlap covers the whole stretch driven in a step', () => {
    const pumpkin: Obstacle = { id: 1, kind: 'pumpkin', z: 50, x: 0, vx: 0, spent: false };
    expect(overlaps(pumpkin, 0, 40, 47)).toBe(false); // nose at 49, pumpkin starts at 49.3
    expect(overlaps(pumpkin, 0, 40, 47.5)).toBe(true); // nose at 49.5
    expect(overlaps(pumpkin, 0, 10, 20)).toBe(false);
    expect(overlaps(pumpkin, 0, 10, 90)).toBe(true); // one huge step still hits
    expect(overlaps(pumpkin, 0, 60, 70)).toBe(false); // already behind
    expect(overlaps(pumpkin, 3, 45, 55)).toBe(false); // next lane over
    expect(overlaps(pumpkin, 1.5, 45, 55)).toBe(true); // between lanes
  });
});
