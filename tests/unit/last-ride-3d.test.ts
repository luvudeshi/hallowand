import { describe, expect, it } from 'vitest';
import { curvatureAt } from '../../apps/last-ride/src/logic';
import { BASE_FOV, cameraPose } from '../../apps/last-ride/src/view3d/camera';
import { AHEAD, BEHIND, CHUNK_LENGTH, POOL, visibleChunks } from '../../apps/last-ride/src/view3d/chunks';
import { LOOKS3, TINTS3, TOKENS3, css3, mix3, nextLook } from '../../apps/last-ride/src/view3d/palette3d';
import { wantsFlat } from '../../apps/last-ride/src/view3d/pick';
import { placeChunk } from '../../apps/last-ride/src/view3d/placement';
import { MAX_PIXEL_RATIO, settingsOf, startQuality, stepQuality } from '../../apps/last-ride/src/view3d/quality';
import { makeRenderer3d } from '../../apps/last-ride/src/view3d/renderer3d';
import { HEADING_LIMIT, SHOULDER, TURN, hillAt, makeTrack, turnRate } from '../../apps/last-ride/src/view3d/track';
import { TOKENS } from '../../apps/last-ride/src/view/palette';

describe('last-ride-3d: the world imports without WebGL', () => {
  // Requirement 9.4: every file of the world loads in Node, and nothing is built at import.
  it('loads the renderer and the picker in Node', async () => {
    expect(typeof makeRenderer3d).toBe('function');
    const pick = await import('../../apps/last-ride/src/view3d/pick');
    expect(typeof pick.makeWorldRenderer).toBe('function');
    for (const file of ['road', 'sky', 'scenery', 'actors', 'particles', 'textures', 'basis']) {
      const loaded = (await import(`../../apps/last-ride/src/view3d/${file}.ts`)) as Record<string, unknown>;
      expect(Object.keys(loaded).length).toBeGreaterThan(0);
    }
  });

  it('gives no renderer where there is no document', () => {
    const fake = {} as HTMLCanvasElement;
    expect(makeRenderer3d(fake, fake, () => undefined)).toBeNull();
  });
});

describe('last-ride-3d: picking the flat world', () => {
  // Requirement 9.1
  it('reads flat=1 from the address', () => {
    expect(wantsFlat('?flat=1')).toBe(true);
    expect(wantsFlat('?flat')).toBe(true);
    expect(wantsFlat('?r=ABCDE&flat=true')).toBe(true);
    expect(wantsFlat('?flat=1#top')).toBe(true);
  });

  it('keeps the 3D world otherwise', () => {
    expect(wantsFlat('')).toBe(false);
    expect(wantsFlat('?flat=0')).toBe(false);
    expect(wantsFlat('?flat=false')).toBe(false);
    expect(wantsFlat('?flatten=1')).toBe(false);
    expect(wantsFlat('?notflat=1')).toBe(false);
  });
});

describe('last-ride-3d: the track', () => {
  const track = makeTrack(1234, curvatureAt);

  // Requirement 1.8: the grid stands on flat, straight road.
  it('starts flat and straight, facing +Z with the right hand at -X', () => {
    const f = track.frameAt(0);
    expect(f.position).toEqual({ x: 0, y: 0, z: 0 });
    expect(f.forward.z).toBeCloseTo(1, 12);
    expect(f.right.x).toBeCloseTo(-1, 12);
    expect(f.up.y).toBeCloseTo(1, 12);
    expect(track.frameAt(-25).position).toEqual({ x: 0, y: 0, z: -25 });
    expect(hillAt(0)).toBe(0);
    expect(Math.abs(hillAt(6))).toBeLessThan(0.1);
  });

  // Requirement 1.1: the road turns the way the logic's curvature says.
  it('turns right where the logic bends right', () => {
    let right = 0;
    let checked = 0;
    for (let d = 150; d < 3000; d += 40) {
      const c = curvatureAt(1234, d);
      if (Math.abs(c) < 0.25) continue;
      const turn = track.heading(d + 1) - track.heading(d - 1);
      checked += 1;
      if (Math.sign(turn) === Math.sign(c)) right += 1;
      expect(Math.abs(turn)).toBeLessThan(2 * TURN * 1.5 + 1e-6);
    }
    expect(checked).toBeGreaterThan(10);
    expect(right).toBe(checked);
  });

  // Requirement 1.2: the road banks into the bend and has hills.
  it('banks into bends and rolls over hills', () => {
    let low = Number.POSITIVE_INFINITY;
    let high = Number.NEGATIVE_INFINITY;
    for (let d = 100; d < 2000; d += 5) {
      const c = curvatureAt(1234, d);
      const f = track.frameAt(d);
      if (c > 0.2) expect(f.right.y).toBeLessThan(0); // right bend: the right side is lower
      if (c < -0.2) expect(f.right.y).toBeGreaterThan(0);
      low = Math.min(low, f.position.y);
      high = Math.max(high, f.position.y);
    }
    expect(high - low).toBeGreaterThan(4);
  });

  it('keeps the heading bounded, so the moon stays ahead', () => {
    for (let seed = 1; seed <= 60; seed += 1) {
      const t = makeTrack(seed * 7919, curvatureAt);
      for (let d = 0; d < 6000; d += 20) expect(Math.abs(t.heading(d))).toBeLessThanOrEqual(HEADING_LIMIT + 1e-6);
    }
  });

  it('keeps a straight straight and never turns a bend the other way', () => {
    expect(turnRate(0, 0.9)).toBe(0);
    for (const heading of [-1.2, -0.6, 0, 0.6, 1.2]) {
      for (const c of [-0.6, -0.1, 0.1, 0.6]) expect(turnRate(c, heading) * c).toBeGreaterThanOrEqual(0);
    }
  });

  it('lets the ground fall away beyond the shoulder', () => {
    const near = track.surface(400, SHOULDER);
    const far = track.surface(400, 60);
    expect(far.y).toBeLessThan(near.y);
  });
});

describe('last-ride-3d: the camera', () => {
  const track = makeTrack(5, curvatureAt);
  const base = { distance: 0, lateral: 0, time: 0, lean: 0, slide: 0, boost: 0, hit: 0, countdown: 0, close: false, reduced: false };

  it('sits behind and above the kart on the grid', () => {
    const pose = cameraPose(track, { ...base, mode: 'chase' });
    expect(pose.position.z).toBeLessThan(-5);
    expect(pose.position.y).toBeGreaterThan(2);
    expect(pose.target.z).toBeGreaterThan(5);
    expect(pose.fov).toBe(BASE_FOV);
  });

  // Requirement 5.8
  it('starts further back during the countdown', () => {
    const waiting = cameraPose(track, { ...base, mode: 'chase', countdown: 3 });
    const racing = cameraPose(track, { ...base, mode: 'chase', countdown: 0 });
    expect(waiting.position.z).toBeLessThan(racing.position.z - 2);
    expect(waiting.position.y).toBeGreaterThan(racing.position.y);
  });

  // Requirement 11.1
  it('rides lower and nearer in the close view', () => {
    const far = cameraPose(track, { ...base, mode: 'chase' });
    const near = cameraPose(track, { ...base, mode: 'chase', close: true });
    expect(near.position.z).toBeGreaterThan(far.position.z + 1);
    expect(near.position.z).toBeLessThan(-3);
    expect(near.position.y).toBeLessThan(far.position.y);
    expect(near.position.y).toBeGreaterThan(1.5);
  });

  // Requirement 5.7
  it('sweeps round the kart on the title screen and holds still with reduced motion', () => {
    const a = cameraPose(track, { ...base, mode: 'orbit', time: 0 });
    const b = cameraPose(track, { ...base, mode: 'orbit', time: 5 });
    expect(Math.hypot(a.position.x - b.position.x, a.position.z - b.position.z)).toBeGreaterThan(1);
    const still = cameraPose(track, { ...base, mode: 'orbit', time: 0, reduced: true });
    expect(cameraPose(track, { ...base, mode: 'orbit', time: 5, reduced: true })).toEqual(still);
  });

  // Requirement 5.7: the rivals stand ahead of the kart on the grid, and the camera keeps out of them.
  it('never takes the title camera ahead of the kart', () => {
    for (let time = 0; time < 120; time += 0.37) {
      const pose = cameraPose(track, { ...base, mode: 'orbit', time });
      expect(pose.position.z).toBeLessThan(-1);
      expect(Math.hypot(pose.position.x, pose.position.z)).toBeGreaterThan(8);
    }
  });
});

describe('last-ride-3d: chunks, quality, placement, palette', () => {
  it('needs the whole pool on the grid and never more', () => {
    const { first, count } = visibleChunks(0);
    expect(first * CHUNK_LENGTH).toBeLessThanOrEqual(-BEHIND);
    expect((first + count) * CHUNK_LENGTH).toBeGreaterThanOrEqual(AHEAD);
    expect(count).toBeLessThanOrEqual(POOL);
  });

  // Requirement 6.4: bloom goes first, then shadow detail, then pixels.
  it('drops bloom, then the shadow map, then the pixel ratio', () => {
    expect(settingsOf(0, 2)).toEqual({ bloom: true, shadowSize: 2048, pixelRatio: 2 });
    expect(settingsOf(1, 2)).toEqual({ bloom: false, shadowSize: 2048, pixelRatio: 2 });
    expect(settingsOf(2, 2)).toEqual({ bloom: false, shadowSize: 1024, pixelRatio: 2 });
    expect(settingsOf(3, 2)).toEqual({ bloom: false, shadowSize: 1024, pixelRatio: 1 });
    // Requirement 6.3
    expect(settingsOf(0, 3).pixelRatio).toBe(MAX_PIXEL_RATIO);
    expect(settingsOf(0, Number.NaN).pixelRatio).toBe(1);
  });

  it('steps down once after two slow seconds and not before', () => {
    let q = startQuality();
    let frames = 0;
    while (q.level === 0 && frames < 1000) {
      q = stepQuality(q, 0.033);
      frames += 1;
    }
    expect(q.level).toBe(1);
    expect(frames * 0.033).toBeGreaterThan(2);
    expect(frames * 0.033).toBeLessThan(3);
  });

  it('ignores the long frame of a hidden tab', () => {
    let q = startQuality();
    for (let i = 0; i < 50; i += 1) q = stepQuality(q, 5);
    expect(q.level).toBe(0);
    expect(q.elapsed).toBe(0);
  });

  // Requirement 3.4: a kart can run 1.5 m past the road edge, and nothing stands where it can go.
  it('keeps every piece out of reach of a kart', () => {
    for (let chunk = -2; chunk < 60; chunk += 1) {
      for (const item of placeChunk(chunk, 550, 4.5)) expect(Math.abs(item.lateral)).toBeGreaterThanOrEqual(4.5 + 1.5 + 0.75);
    }
  });

  it('puts a lamp post on every chunk and pumpkins on the kerbs', () => {
    const kinds = new Set<string>();
    for (let chunk = 0; chunk < 28; chunk += 1) {
      const items = placeChunk(chunk, 550, 4.5);
      expect(items.some((item) => item.kind === 'lamp-post')).toBe(true);
      for (const item of items) kinds.add(item.kind);
    }
    // One lap passes every kind the models make.
    for (const kind of ['tombstone', 'cross', 'dead-tree', 'pumpkin', 'lamp-post', 'fence', 'scarecrow', 'candles']) {
      expect(kinds.has(kind)).toBe(true);
    }
  });

  // Requirement 11.2: three looks, the first is the night the race starts in, and V goes round them.
  it('steps round three looks and starts on the harvest moon', () => {
    expect(LOOKS3.map((look) => look.name)).toEqual(['harvest moon', 'witch light', 'blood moon']);
    expect(LOOKS3[0]?.fog).toBe(TINTS3.fog);
    expect(LOOKS3[0]?.moonLight).toBe(TINTS3.moonLight);
    expect([0, 1, 2].map(nextLook)).toEqual([1, 2, 0]);
    expect(nextLook(Number.NaN)).toBe(1);
    expect(nextLook(-7)).toBeGreaterThanOrEqual(0);
    for (const look of LOOKS3) {
      expect(look.exposure).toBeGreaterThan(1);
      expect(look.exposure).toBeLessThan(1.5);
    }
  });

  // Requirement 10.1: the 3D palette is the same nine tokens as the flat one.
  it('mirrors the design tokens', () => {
    for (const name of Object.keys(TOKENS3) as (keyof typeof TOKENS3)[]) {
      expect(css3(TOKENS3[name])).toBe(TOKENS[name]);
    }
    expect(mix3(0x000000, 0xffffff, 0.5)).toBe(0x808080);
    expect(mix3(TOKENS3.ink, TOKENS3.bone, Number.NaN)).toBe(TOKENS3.ink);
  });
});
