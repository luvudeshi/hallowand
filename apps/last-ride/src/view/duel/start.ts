// Last Ride for two players on one screen (#53). Started by view/app.ts when the page
// address says `?players=2`. One loop steps the two-player race, feeds each half its own
// seat, plays each sound once and puts up the pairing, pause and results screens.
// Every decision is a pure function in the files beside this one; this file is the wiring.

import './duel.css';
import { createSynth } from '../../audio/synth';
import { createDuel, stepDuel } from '../../race';
import type { DuelState, RaceInput, Seat } from '../../race';
import { blendRide } from '../blend';
import { drawCountdown } from '../draw-hud';
import { SHAKE_SECONDS, boostGlow, ease } from '../effects';
import { formatLap, formatTime, ordinal } from '../hud';
import { easeSteer, mergeInput } from '../input';
import { LAP_LENGTH, ROAD, roadCurvature } from '../logic';
import { STEP, advance } from '../loop';
import { readoutsOf } from '../readouts';
import type { Frame } from '../renderer';
import type { RideEvent, RideSnapshot } from '../ride';
import type { Screen } from '../screens';
import { canvasSize } from '../viewport';
import { duelTable, leaderLine, seatEvents, seatSnapshot } from './adapter';
import { newFlow, reduceFlow } from './flow';
import type { DuelFlow, FlowAction } from './flow';
import { makeHalf } from './half';
import type { Half } from './half';
import { NO_SEAT_KEYS, applySeatKey, seatKeyFor } from './keys';
import type { SeatKeys } from './keys';
import { splitHalves } from './layout';
import { onePlayerHref } from './mode';
import { makePairing } from './pairing';
import { makeSeatPad } from './pads';
import type { SeatPad } from './pads';
import { duelSounds } from './sounds';

const SEATS: readonly Seat[] = [0, 1];
const NAMES = ['Player 1', 'Player 2'] as const;
const READOUT_EVERY = 100; // milliseconds
const PAIR_PREVIEW_SEED = 0x5eed;

function freshSeed(): number {
  return (Date.now() ^ Math.floor(Math.random() * 0x100000000)) >>> 0;
}

function newDuel(seed: number): DuelState {
  return createDuel(seed, { lapLength: LAP_LENGTH });
}

/** True when the key press belongs to a control on the page, not to the race. */
function onControl(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest('button, a, input, select, textarea') !== null;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

/** Per seat: what only the picture needs. */
interface Look {
  keySteer: number;
  steer: number;
  boostAsked: boolean;
  hit: number;
  glow: number;
  lean: number;
  slide: number;
  scroll: number;
  before: RideSnapshot;
  now: RideSnapshot;
}

export function startDuel(root: HTMLElement): void {
  const back = onePlayerHref(window.location.pathname, window.location.search);
  root.replaceChildren();
  root.classList.add('duel');

  const say = el('p', 'ride__say');
  say.setAttribute('role', 'status');
  say.setAttribute('aria-live', 'polite');
  const stage = el('div', 'duel__stage');
  const divider = el('div', 'duel__divider');
  divider.setAttribute('aria-hidden', 'true');
  const halves: readonly [Half, Half] = [makeHalf(stage, 'Player 1, left half'), makeHalf(stage, 'Player 2, right half')];
  const countCanvas = el('canvas', 'duel__count');
  countCanvas.setAttribute('aria-hidden', 'true');
  stage.append(divider, countCanvas);
  root.append(stage, say);
  const countCtx = countCanvas.getContext('2d');

  // ---------- state ----------

  let flow: DuelFlow = newFlow(performance.now() / 1000);
  let duel = newDuel(PAIR_PREVIEW_SEED);
  let keys: SeatKeys = NO_SEAT_KEYS;
  let carry = 0;
  let last = performance.now();
  let goAt: number | null = null;
  let lastReadout = 0;
  let quietNote = '';
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const synth = createSynth();

  function lookOf(seat: Seat): Look {
    const s = seatSnapshot(duel, seat, 0);
    return { keySteer: 0, steer: 0, boostAsked: false, hit: 0, glow: 0, lean: 0, slide: 0, scroll: 0, before: s, now: s };
  }
  let looks: [Look, Look] = [lookOf(0), lookOf(1)];

  function speak(text: string): void {
    say.textContent = text;
  }

  // ---------- screens ----------

  const pairing = makePairing(
    root,
    {
      keys: (seat) => act({ type: 'keys', seat }),
      summon: (seat) => {
        synth.wake();
        act({ type: 'summon', seat });
        pads[seat].summon();
      },
      start: () => act({ type: 'start' }),
    },
    back,
  );

  const pads: readonly [SeatPad, SeatPad] = [0, 1].map((n) => {
    const seat = n as Seat;
    return makeSeatPad(pairing.mounts[seat], {
      status: (status) => {
        act({ type: 'phone', seat, status });
        if (status === 'connected') speak(`${NAMES[seat]}: phone connected.`);
        if ((status === 'closed' || status === 'reconnecting') && flow.screen === 'paused') {
          quietNote = `${NAMES[seat]}'s phone has gone quiet. The keys still drive.`;
          pausedNote.textContent = quietNote;
        }
      },
      shake: () => {
        looks[seat].boostAsked = true;
      },
      gas: () => synth.wake(),
    });
  }) as unknown as readonly [SeatPad, SeatPad];

  // Paused: one card over both halves.
  const paused = el('section', 'ride__panel duel__panel duel__panel--hold');
  paused.setAttribute('aria-labelledby', 'duel-paused');
  const pausedCard = el('div', 'ride__card');
  const pausedHead = el('h2', 'ride__head', 'Paused');
  pausedHead.id = 'duel-paused';
  const pausedNote = el('p', 'ride__lead', 'The road will wait.');
  const pausedActions = el('div', 'ride__actions');
  const resume = el('button', 'ride__btn ride__btn--main', 'Carry on');
  resume.type = 'button';
  resume.addEventListener('click', () => act({ type: 'resume' }));
  const pausedBack = el('a', 'ride__btn ride__btn--link', 'One player');
  pausedBack.href = back;
  pausedActions.append(resume, pausedBack);
  pausedCard.append(pausedHead, pausedNote, pausedActions);
  paused.append(pausedCard);

  // Results: one table for both.
  const results = el('section', 'ride__panel duel__panel duel__panel--end');
  results.setAttribute('aria-labelledby', 'duel-results');
  const resultsCard = el('div', 'ride__card duel__results');
  const resultsHead = el('h2', 'ride__head', 'Across the line.');
  resultsHead.id = 'duel-results';
  const resultsLine = el('p', 'ride__lead', '');
  const table = el('ol', 'ride__table');
  table.setAttribute('aria-label', 'Results');
  const resultsActions = el('div', 'ride__actions');
  const again = el('button', 'ride__btn ride__btn--main', 'Race again');
  again.type = 'button';
  again.addEventListener('click', () => act({ type: 'again' }));
  const resultsBack = el('a', 'ride__btn ride__btn--link', 'One player');
  resultsBack.href = back;
  resultsActions.append(again, resultsBack);
  resultsCard.append(resultsHead, resultsLine, table, resultsActions);
  results.append(resultsCard);
  root.append(paused, results);

  function fillResults(): void {
    resultsLine.textContent = leaderLine(duel);
    table.replaceChildren(
      ...duelTable(duel).map((row) => {
        const item = el('li', 'ride__row');
        if (row.seat !== null) item.setAttribute('aria-current', 'true');
        item.append(
          el('span', '', ordinal(row.place)),
          el('span', '', row.name),
          el('span', '', row.time === null ? (row.seat !== null ? 'candles out' : 'still riding') : formatTime(row.time)),
        );
        return item;
      }),
    );
  }

  function render(): void {
    pairing.update(flow);
    paused.hidden = flow.screen !== 'paused';
    results.hidden = flow.screen !== 'results';
    root.dataset.screen = flow.screen;
  }

  function beginRace(): void {
    duel = newDuel(freshSeed());
    looks = [lookOf(0), lookOf(1)];
    carry = 0;
    goAt = null;
    keys = NO_SEAT_KEYS;
  }

  function act(action: FlowAction): void {
    const now = performance.now() / 1000;
    const before = flow;
    flow = reduceFlow(flow, action, now);
    if (flow === before) return;
    const into = flow.screen !== before.screen ? flow.screen : null;
    if (into === 'racing' && (before.screen === 'pairing' || before.screen === 'results')) beginRace();
    if (into) {
      keys = NO_SEAT_KEYS; // nothing stays held across a change of screen
      looks[0].keySteer = 0;
      looks[1].keySteer = 0;
    }
    if (into === 'paused' && !quietNote) pausedNote.textContent = 'The road will wait.';
    if (into === 'racing') quietNote = '';
    if (into === 'results') fillResults();
    render();
    if (into === 'paused') resume.focus();
    if (into === 'results') again.focus();
    if (into === 'racing' && document.activeElement instanceof HTMLElement) document.activeElement.blur();
    if (before.screen === 'pairing' && into === null) pairing.focusStart();
    if (into === 'paused') speak('Paused. The road will wait.');
  }

  // ---------- race events ----------

  function handle(seat: Seat, events: readonly RideEvent[]): void {
    const name = NAMES[seat];
    const s = looks[seat].now;
    for (const event of events) {
      switch (event.type) {
        case 'hit':
          looks[seat].hit = 1;
          pads[seat].vibrate(80);
          speak(`${name} hit. ${s.lives} ${s.lives === 1 ? 'candle' : 'candles'} left.`);
          break;
        case 'bump':
          pads[seat].vibrate(30);
          break;
        case 'boost':
          pads[seat].vibrate([40, 60, 40]);
          break;
        case 'go':
          if (seat === 0) {
            goAt = performance.now();
            speak('Go.');
          }
          pads[seat].recenter();
          break;
        case 'lap':
          speak(`${name}: lap ${formatLap(event.lap, s.laps)}, ${ordinal(s.position)}.`);
          break;
        case 'finish':
          speak(`${name} finished ${ordinal(event.place)}.`);
          break;
        case 'gameover':
          speak(`${name}: the candles are out.`);
          break;
        default:
          break;
      }
    }
  }

  // ---------- keyboard ----------

  function onKey(event: KeyboardEvent, down: boolean): void {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const code = event.code;
    const key = seatKeyFor(code);
    const pressing = code === 'Enter' || code === 'NumpadEnter' || code === 'Space';
    if (pressing && onControl(event.target)) return; // the focused button takes it
    if (down) synth.wake();

    if (flow.screen === 'racing') {
      if (key) {
        event.preventDefault();
        keys = applySeatKey(keys, code, down);
        if (down && !event.repeat && key.command === 'boost') looks[key.seat].boostAsked = true;
      }
      if (down && (code === 'KeyP' || code === 'Escape')) act({ type: 'pause' });
    } else if (down && !event.repeat) {
      if (flow.screen === 'pairing') {
        if (code === 'Enter' || code === 'NumpadEnter') act({ type: 'start' });
        else if (key) {
          event.preventDefault();
          act({ type: 'keys', seat: key.seat });
        }
      } else if (flow.screen === 'paused') {
        if (code === 'KeyP' || code === 'Escape' || code === 'Enter') act({ type: 'resume' });
      } else if (flow.screen === 'results') {
        if (code === 'Enter' || code === 'KeyR') act({ type: 'again' });
      }
    }
    if (down && !event.repeat && code === 'KeyM') {
      synth.setMuted(!synth.muted);
      speak(synth.muted ? 'Sound off.' : 'Sound on.');
    }
  }

  window.addEventListener('keydown', (event) => onKey(event, true));
  window.addEventListener('keyup', (event) => onKey(event, false));
  window.addEventListener('blur', () => act({ type: 'pause' }));
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) act({ type: 'pause' });
  });
  root.addEventListener('pointerdown', () => synth.wake());

  // ---------- size ----------

  let fitted = '';
  function fit(): void {
    const width = root.clientWidth;
    const height = root.clientHeight;
    const ratio = window.devicePixelRatio || 1;
    const key = `${width}x${height}@${ratio}`;
    if (key === fitted) return;
    fitted = key;
    const [left, right] = splitHalves(width, height);
    halves[0].place(left, ratio);
    halves[1].place(right, ratio);
    divider.style.left = `${left.w}px`;
    divider.style.width = `${right.x - left.w}px`;
    const box = canvasSize(width, height, ratio);
    countCanvas.width = box.width;
    countCanvas.height = box.height;
  }
  if (typeof ResizeObserver === 'function') new ResizeObserver(fit).observe(root);
  window.addEventListener('resize', fit);
  fit();

  // ---------- the loop ----------

  function screenFor(s: RideSnapshot): Screen {
    switch (flow.screen) {
      case 'pairing':
        return 'title';
      case 'paused':
        return 'paused';
      case 'results':
        return s.finished ? 'finished' : 'over';
      case 'racing':
        return s.finished ? 'finished' : s.gameOver ? 'over' : 'racing';
    }
  }

  let counted = false;
  function drawCount(now: number): void {
    if (!countCtx) return;
    const s = looks[0].now;
    const goAge = goAt === null ? -1 : (now - goAt) / 1000;
    const showing = flow.screen === 'racing' && (s.countdown > 0 || (goAge >= 0 && goAge < 0.9));
    if (!showing && !counted) return;
    const ratio = countCanvas.width / Math.max(1, countCanvas.clientWidth || 1);
    countCtx.setTransform(1, 0, 0, 1, 0, 0);
    countCtx.clearRect(0, 0, countCanvas.width, countCanvas.height);
    counted = showing;
    if (!showing) return;
    countCtx.setTransform(ratio, 0, 0, ratio, 0, 0);
    drawCountdown(countCtx, { width: countCanvas.width / ratio, height: countCanvas.height / ratio }, s, goAge, motion.matches);
  }

  function frame(now: number): void {
    const seconds = Math.min(0.25, Math.max(0, (now - last) / 1000));
    last = now;
    let blend = 1;

    if (flow.screen === 'racing') {
      const owed = advance(carry, seconds);
      carry = owed.carry;
      blend = owed.blend;
      for (let i = 0; i < owed.steps && flow.screen === 'racing'; i += 1) {
        const inputs = SEATS.map((seat): RaceInput => {
          const l = looks[seat];
          l.keySteer = easeSteer(l.keySteer, keys[seat], STEP);
          const input = mergeInput(l.keySteer, keys[seat], pads[seat].input, l.boostAsked);
          l.boostAsked = false;
          l.steer = input.steer;
          return { steer: input.steer, gas: input.gas, brake: input.brake, shake: input.boost };
        });
        duel = stepDuel(duel, [inputs[0] as RaceInput, inputs[1] as RaceInput], STEP);
        const events: RideEvent[][] = [];
        for (const seat of SEATS) {
          const l = looks[seat];
          l.before = l.now;
          l.now = seatSnapshot(duel, seat, l.steer);
          events.push(seatEvents(duel, seat));
          handle(seat, events[seat] ?? []);
        }
        for (const sound of duelSounds(events[0] ?? [], events[1] ?? [])) synth.play(sound);
        if (duel.phase === 'over') act({ type: 'over' });
      }
    }

    const reduced = motion.matches;
    let fastest = 0;
    let gasAny = false;
    let movingAny = false;
    for (const seat of SEATS) {
      const l = looks[seat];
      const snapshot = flow.screen === 'racing' ? blendRide(l.before, l.now, blend) : l.now;
      const pad = pads[seat].input;
      const gas = keys[seat].gas || pad?.gas === true;
      const brake = keys[seat].brake || pad?.brake === true;
      const screen = screenFor(snapshot);
      const moving = screen === 'racing' && snapshot.countdown <= 0;
      l.hit = Math.max(0, l.hit - seconds / SHAKE_SECONDS);
      l.glow = boostGlow(l.glow, moving && snapshot.boosting, seconds);
      l.lean = ease(l.lean, moving ? snapshot.steer : 0, 10, seconds);
      l.slide = ease(l.slide, moving && snapshot.drifting ? snapshot.driftDir : 0, 8, seconds);
      if (moving) l.scroll += roadCurvature(snapshot.seed, snapshot.distance) * snapshot.speed * seconds * 14;
      if (moving) {
        movingAny = true;
        fastest = Math.max(fastest, snapshot.speed);
        gasAny = gasAny || gas;
      }
      const f: Frame = {
        snapshot,
        screen,
        time: now / 1000,
        scroll: l.scroll,
        lean: l.lean,
        slide: l.slide,
        hit: l.hit,
        boost: l.glow,
        brake: moving && brake,
        goAge: goAt === null ? -1 : (now - goAt) / 1000,
        reduced,
      };
      const showHud = flow.screen === 'racing' || flow.screen === 'paused';
      halves[seat].draw(f, { name: NAMES[seat], other: NAMES[seat === 0 ? 1 : 0], hit: l.hit, flicker: reduced ? 0 : now / 140 }, showHud);
    }
    drawCount(now);
    synth.engine(fastest, ROAD.topSpeed, gasAny, movingAny);

    if (now - lastReadout >= READOUT_EVERY) {
      lastReadout = now;
      for (const seat of SEATS) {
        const s = looks[seat].now;
        pads[seat].show(readoutsOf(s, screenFor(s)));
      }
    }
    window.requestAnimationFrame(frame);
  }

  render();
  window.requestAnimationFrame(frame);
}
