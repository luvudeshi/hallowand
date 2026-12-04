// Hint cards: which one shows, and for how long. Pure, no canvas.
// Everything is timed on the race clock (snapshot.time), so a paused race holds
// its card and a new race starts clean. draw-hud.ts paints what this decides.

import { ordinal } from './hud';
import { finite } from './ride';
import type { RideSnapshot } from './ride';

export type HintKind = 'drift' | 'brake' | 'boost' | 'pass';

export interface HintCard {
  /** 'drift', 'brake', 'boost', or 'pass:<rival id>'. A key shows at most once in a race. */
  readonly key: string;
  readonly kind: HintKind;
  readonly label: string; // the small line on top
  readonly text: string; // the line that matters
  readonly since: number; // race clock, seconds
  readonly until: number;
}

export interface HintState {
  readonly seed: number;
  readonly time: number; // the last race clock seen
  readonly position: number; // the last place seen, 0 before the first look
  readonly shown: readonly string[]; // every key shown in this race
  readonly card: HintCard | null;
  readonly freeAt: number; // the race clock from which the next card may show
}

/** What the hints need to know that a snapshot does not say. */
export interface HintWorld {
  readonly bend: number; // how hard the road bends under the kart, 0 or more
  readonly bendAhead: number; // the hardest bend a short way ahead
  readonly phone: boolean; // a phone is driving, so the copy names thumbs and a shake
}

export const HINT_SECONDS = 4; // a teaching card stays this long at most
export const PASS_SECONDS = 2.2;
export const HINT_GAP = 0.5; // quiet time between two cards
export const HINT_DONE = 0.8; // a card leaves this soon after the player does what it says
export const BEND = 0.14; // curvature that counts as a bend (the logic's top is 0.6)
export const SHARP_BEND = 0.38;
const SETTLE = 1.5; // no card in the first moments after "go"
const PASS_SETTLE = 4; // the start shuffle is not worth a line

export function newHints(seed = 0): HintState {
  return { seed, time: 0, position: 0, shown: [], card: null, freeAt: SETTLE };
}

/** The words on a card. Sentence case, no full stop on the short line, no blame. */
export function hintCopy(kind: HintKind, phone: boolean, name = '', place = 1, racers = 8): { label: string; text: string } {
  switch (kind) {
    case 'drift':
      return { label: 'Drift', text: 'Hold a hard turn' };
    case 'boost':
      return { label: 'Soul boost ready', text: phone ? 'Shake to spend it' : 'Press Space to spend it' };
    case 'brake':
      return { label: 'Sharp bend ahead', text: phone ? 'Left thumb to brake' : 'Tap S or Down to brake' };
    case 'pass':
      return { label: `Now ${ordinal(place)} of ${Math.max(1, Math.round(finite(racers, 1)))}`, text: `Passed ${name || 'a rival'}` };
  }
}

/** The rival right behind the player: the one just passed when a place is gained. */
function justBehind(snapshot: RideSnapshot): { id: number; name: string } | null {
  let best: { id: number; name: string; z: number } | null = null;
  for (const rival of snapshot.rivals) {
    const z = finite(rival.z, Number.NEGATIVE_INFINITY);
    if (z > snapshot.distance) continue;
    if (!best || z > best.z) best = { id: rival.id, name: rival.name, z };
  }
  return best ? { id: best.id, name: best.name } : null;
}

function card(key: string, kind: HintKind, copy: { label: string; text: string }, now: number, seconds: number): HintCard {
  return { key, kind, label: copy.label, text: copy.text, since: now, until: now + seconds };
}

/**
 * The hints after one more look at the race. Call it once per frame or once per
 * step: looking twice at the same moment changes nothing.
 */
export function stepHints(state: HintState, snapshot: RideSnapshot, world: HintWorld): HintState {
  const now = Math.max(0, finite(snapshot.time));
  // A new race: another seed, or the clock ran back.
  let s = snapshot.seed !== state.seed || now < state.time - 1e-9 ? newHints(snapshot.seed) : state;
  const position = Math.max(1, Math.round(finite(snapshot.position, 1)));
  const before = s.position;

  if (snapshot.countdown > 0 || snapshot.finished || snapshot.gameOver) {
    return { ...s, time: now, position, card: null };
  }
  // A running boost fills the screen with speed; no card talks over it. A card that was
  // up is put away, and the next one waits for a quiet gap after the boost ends.
  if (snapshot.boosting) {
    return { ...s, time: now, position, card: null, freeAt: Math.max(s.freeAt, now + HINT_GAP) };
  }

  let active = s.card;
  let freeAt = s.freeAt;
  if (active) {
    const done =
      (active.kind === 'drift' && snapshot.drifting) || (active.kind === 'brake' && world.bend >= SHARP_BEND);
    if (done && active.until > now + HINT_DONE) active = { ...active, until: now + HINT_DONE };
    if (now >= active.until) {
      active = null;
      freeAt = now + HINT_GAP;
    }
  }

  let shown = s.shown;
  if (!active && now >= freeAt) {
    const speed = finite(snapshot.speed);
    const top = Math.max(1, finite(snapshot.maxSpeed, 1));
    const fresh = (key: string): boolean => !shown.includes(key);
    let next: HintCard | null = null;

    if (before > 0 && position < before && now >= PASS_SETTLE) {
      const rival = justBehind(snapshot);
      if (rival && fresh(`pass:${rival.id}`)) {
        next = card(`pass:${rival.id}`, 'pass', hintCopy('pass', world.phone, rival.name, position, snapshot.racers), now, PASS_SECONDS);
      }
    }
    if (!next && fresh('boost') && snapshot.boostTier > 0) {
      next = card('boost', 'boost', hintCopy('boost', world.phone), now, HINT_SECONDS);
    }
    if (!next && fresh('brake') && world.bendAhead >= SHARP_BEND && world.bend < SHARP_BEND && speed >= top * 0.6) {
      next = card('brake', 'brake', hintCopy('brake', world.phone), now, HINT_SECONDS);
    }
    if (!next && fresh('drift') && world.bend >= BEND && speed >= top * 0.4 && !snapshot.drifting) {
      next = card('drift', 'drift', hintCopy('drift', world.phone), now, HINT_SECONDS);
    }
    if (next) {
      active = next;
      shown = [...shown, next.key];
    }
  }

  s = { seed: s.seed, time: now, position, shown, card: active, freeAt };
  return s;
}

/** 0..1: how far the card has come in or gone out, for a short fade at each end. */
export function hintFade(cardShown: HintCard, now: number, seconds = 0.25): number {
  const t = finite(now);
  const span = Math.max(1e-6, seconds);
  const into = (t - cardShown.since) / span;
  const out = (cardShown.until - t) / span;
  const v = Math.min(into, out, 1);
  return v < 0 ? 0 : v;
}
