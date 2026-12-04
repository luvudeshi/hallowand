// The things that move on the road: the player's kart, the rivals, the
// obstacles and pickups, and the bone arch. All shapes come from the models.

import { Group } from 'three';
import type { Object3D } from 'three';
import type { Frame } from '../view/renderer';
import type { RacerCharacter, RideObstacle } from '../view/ride';
import { frameMatrix } from './basis';
import { buildArch, buildKart, buildObstacle } from './models';
import type { KartModel, KartPose } from './models';
import { ARCH_AHEAD } from './placement';
import { makeFrame, makeVec3 } from './track';
import type { Track, Vec3 } from './track';

/** The models' id for each of the view's characters. */
const RACER_ID: Readonly<Record<RacerCharacter, string>> = {
  ghost: 'player',
  witch: 'witch',
  skeleton: 'skeleton',
  'pumpkin-head': 'pumpkin',
  vampire: 'vampire',
  mummy: 'mummy',
  scarecrow: 'scarecrow',
  reaper: 'reaper',
};

const RIVAL_LATERAL = 4; // m/s, a rival's top sideways speed in the race layer
const SHOW_BEHIND = 60;
const SHOW_AHEAD = 320;

// A rammed rival spins once (#61). The race layer's SPIN_SECONDS; the snapshot may carry the
// spin as a share (1 just rammed, 0 done). Until it does, a touch with the player starts one.
const SPIN_SECONDS = 0.9;
const TOUCH_Z = 3.2; // the hearse's and a rival's half lengths added
const TOUCH_X = 1.6; // their half widths added
const WOBBLE = 0.22; // radians: the player's kart shakes this much when it hits something

function smooth(t: number): number {
  const u = Math.max(0, Math.min(1, t));
  return u * u * (3 - 2 * u);
}

interface RivalSlot {
  kart: KartModel;
  z: number;
  x: number;
  speed: number;
  steer: number;
  seen: boolean;
  spin: number; // seconds of spin left
  touching: boolean;
}

export interface Actors {
  readonly group: Group;
  /** Where the player's kart is this frame, and which way it faces. Read by the lights and effects. */
  readonly player: { position: Vec3; forward: Vec3; right: Vec3; up: Vec3 };
  update(track: Track, f: Frame, dt: number): void;
  /** A new race: forget the rivals' last positions. */
  reset(): void;
}

function place(object: Object3D, track: Track, scratch: ReturnType<typeof makeFrame>, z: number, x: number, lift: number): void {
  track.frameAt(z, scratch);
  frameMatrix(
    object.matrix,
    scratch,
    scratch.position.x + scratch.right.x * x + scratch.up.x * lift,
    scratch.position.y + scratch.right.y * x + scratch.up.y * lift,
    scratch.position.z + scratch.right.z * x + scratch.up.z * lift,
  );
  object.matrix.decompose(object.position, object.quaternion, object.scale);
}

export function makeActors(roadWidth: number): Actors {
  const group = new Group();
  const frame = makeFrame();
  const pose: KartPose = { time: 0, speed: 0, steer: 0, drift: 0, boost: 0, brake: false, hit: 0, reduced: false };

  const playerKart = buildKart(RACER_ID.ghost);
  group.add(playerKart.root);
  const player = { position: makeVec3(), forward: { x: 0, y: 0, z: 1 }, right: { x: -1, y: 0, z: 0 }, up: { x: 0, y: 1, z: 0 } };

  const rivals = new Map<RacerCharacter, RivalSlot>();
  function rivalFor(character: RacerCharacter): RivalSlot {
    let slot = rivals.get(character);
    if (!slot) {
      slot = { kart: buildKart(RACER_ID[character] ?? 'plain'), z: 0, x: 0, speed: 0, steer: 0, seen: false, spin: 0, touching: false };
      group.add(slot.kart.root);
      rivals.set(character, slot);
    }
    return slot;
  }

  // Obstacles: a small pool of models for each kind, grown when a kind first needs more.
  const pools = new Map<string, Object3D[]>();
  const used = new Map<string, number>();
  function obstacleFor(kind: string): Object3D {
    let pool = pools.get(kind);
    if (!pool) {
      pool = [];
      pools.set(kind, pool);
    }
    const index = used.get(kind) ?? 0;
    used.set(kind, index + 1);
    let object = pool[index];
    if (!object) {
      object = buildObstacle(kind);
      pool.push(object);
      group.add(object);
    }
    return object;
  }

  const arch = buildArch(roadWidth);
  group.add(arch);

  function drawObstacle(track: Track, o: RideObstacle, f: Frame): void {
    if (o.spent && (o.kind === 'lantern' || o.kind === 'ghost')) return; // collected, or faded away
    const object = obstacleFor(o.kind);
    const floats = o.kind === 'ghost' || o.kind === 'lantern';
    const bob = floats && !f.reduced ? Math.sin(f.time * 2.2 + o.id) * 0.12 + 0.12 : 0;
    place(object, track, frame, o.z, o.x, bob);
    if (o.kind === 'lantern' && !f.reduced) object.rotateY(f.time * 1.4 + o.id);
    if (o.spent) {
      // A hit pumpkin is squashed; a hit headstone lies flat.
      if (o.kind === 'headstone') object.rotateX(-1.3);
      else object.scale.set(1.15, 0.4, 1.15);
    }
    object.visible = true;
  }

  return {
    group,
    player,
    update(track: Track, f: Frame, dt: number): void {
      const s = f.snapshot;
      const moving = f.screen === 'racing' && s.countdown <= 0;

      // --- the player
      place(playerKart.root, track, frame, s.distance, s.x, 0.02);
      player.position.x = playerKart.root.position.x;
      player.position.y = playerKart.root.position.y;
      player.position.z = playerKart.root.position.z;
      player.forward.x = frame.forward.x;
      player.forward.y = frame.forward.y;
      player.forward.z = frame.forward.z;
      player.right.x = frame.right.x;
      player.right.y = frame.right.y;
      player.right.z = frame.right.z;
      player.up.x = frame.up.x;
      player.up.y = frame.up.y;
      player.up.z = frame.up.z;
      // The nose turns into the bend, and further when the tail steps out in a drift.
      playerKart.root.rotateY(-(f.lean * 0.1 + f.slide * 0.36));
      // A hit shakes the kart for a moment (#61).
      if (f.hit > 0 && !f.reduced) playerKart.root.rotateY(Math.sin(f.time * 30) * WOBBLE * f.hit);
      pose.time = f.time;
      pose.speed = moving ? s.speed : 0;
      pose.steer = f.lean;
      pose.drift = f.slide;
      pose.boost = f.boost;
      pose.brake = f.brake;
      pose.hit = f.hit;
      pose.reduced = f.reduced;
      playerKart.tick(pose, dt);
      const blink = s.invulnerable > 0 && !f.reduced && f.screen === 'racing';
      playerKart.root.visible = !blink || Math.sin(f.time * 28) > -0.25;

      // --- the rivals
      for (const slot of rivals.values()) slot.seen = false;
      for (const rival of s.rivals) {
        const slot = rivalFor(rival.character);
        const gap = rival.z - s.distance;
        slot.seen = gap > -SHOW_BEHIND && gap < SHOW_AHEAD;
        if (dt > 0 && moving) {
          const k = Math.min(1, dt * 8);
          slot.speed += (Math.max(0, Math.min(80, (rival.z - slot.z) / dt)) - slot.speed) * k;
          slot.steer += (Math.max(-1, Math.min(1, (rival.x - slot.x) / dt / RIVAL_LATERAL)) - slot.steer) * k;
        } else if (!moving) {
          slot.speed = 0;
          slot.steer = 0;
        }
        slot.z = rival.z;
        slot.x = rival.x;

        // The spin: from the snapshot when it carries one, else from a fresh touch.
        const told = (rival as { readonly spin?: number }).spin;
        const touching = moving && Math.abs(rival.z - s.distance) < TOUCH_Z && Math.abs(rival.x - s.x) < TOUCH_X;
        if (typeof told === 'number' && Number.isFinite(told)) {
          slot.spin = Math.max(0, Math.min(1, told)) * SPIN_SECONDS;
        } else {
          if (touching && !slot.touching && slot.spin <= 0) slot.spin = SPIN_SECONDS;
          else if (dt > 0) slot.spin = Math.max(0, slot.spin - dt);
        }
        slot.touching = touching;
        if (!moving) slot.spin = 0;

        if (!slot.seen) continue;
        const turn = slot.spin > 0 ? 1 - slot.spin / SPIN_SECONDS : 0; // 0..1 through the spin
        const hop = slot.spin > 0 && !f.reduced ? Math.sin(Math.PI * turn) * 0.18 : 0;
        place(slot.kart.root, track, frame, rival.z, rival.x, 0.02 + hop);
        slot.kart.root.rotateY(-slot.steer * 0.14);
        // One full turn, quick at first and slowing to a stop. Reduced motion: no turn.
        if (slot.spin > 0 && !f.reduced) slot.kart.root.rotateY(2 * Math.PI * smooth(turn));
        pose.time = f.time + rival.id * 1.7;
        pose.speed = slot.speed;
        pose.steer = slot.steer;
        pose.drift = 0;
        pose.boost = 0;
        pose.brake = false;
        pose.hit = slot.spin > 0 ? slot.spin / SPIN_SECONDS : 0;
        pose.reduced = f.reduced;
        slot.kart.tick(pose, dt);
      }
      for (const slot of rivals.values()) slot.kart.root.visible = slot.seen;

      // --- obstacles and pickups
      for (const pool of pools.values()) for (const object of pool) object.visible = false;
      used.clear();
      for (const o of s.obstacles) drawObstacle(track, o, f);

      // --- the arch stands a little past the nearest lap line
      const lap = s.lapLength > 0 ? s.lapLength : 1;
      const line = Math.max(0, Math.min(s.laps, Math.round((s.distance - ARCH_AHEAD) / lap))) * lap;
      place(arch, track, frame, line + ARCH_AHEAD, 0, 0);
    },
    reset(): void {
      for (const slot of rivals.values()) {
        slot.speed = 0;
        slot.steer = 0;
        slot.spin = 0;
        slot.touching = false;
      }
    },
  };
}
