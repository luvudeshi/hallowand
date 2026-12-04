// The running game: one loop that reads the keys and the phone, steps the race
// in fixed steps, sends each event to sound, vibration and the live region, and
// draws a frame. Everything it decides with is a pure function from the files
// beside it; this file is the wiring.

import { createSynth } from '../audio/synth';
import { blendRide } from './blend';
import { SHAKE_SECONDS, boostGlow, ease } from './effects';
import { formatLap, ordinal } from './hud';
import { finishLoader, setLoaderProgress } from './hud-loader';
import { NO_KEYS, applyKey, commandFor, easeSteer, mergeInput } from './input';
import type { Keys } from './input';
import { ROAD, newRide, roadCurvature, standingsOf, stepRide } from './logic';
import type { Ride } from './logic';
import { STEP, advance } from './loop';
import { makeOverlays } from './overlays';
import { makePhone } from './phone';
import type { PhoneEvent } from './phone';
import { readoutsOf } from './readouts';
import { RECORDS_KEY, parseRecords, serialiseRecords, withFinish, withScore } from './records';
import type { Records } from './records';
import { makeWorldRenderer } from '../view3d/pick';
import { makeRenderer } from './renderer';
import type { Renderer } from './renderer';
import type { RideEvent, RideSnapshot } from './ride';
import { END_HOLD, reduceScreen, startsNewRace } from './screens';
import type { Screen, ScreenAction } from './screens';
import { COACH_AFTER_GO, NO_PHONE_LINE, NO_SETUP, controllerOf, howLines, reduceSetup } from './setup';
import type { Setup, SetupAction } from './setup';

const READOUT_EVERY = 100; // milliseconds between read-out updates to the phone
const FONT_WAIT_MS = 1200; // the loader does not wait longer than this for the fonts

const PAINT_WAIT_MS = 300; // a tab in the background gets no frames, and the loader must not wait for one

/** Run `run` after the browser has painted what is on the page now, or after a short wait. */
function afterPaint(run: () => void): void {
  let done = false;
  const once = (): void => {
    if (done) return;
    done = true;
    run();
  };
  window.requestAnimationFrame(() => window.setTimeout(once, 0));
  window.setTimeout(once, PAINT_WAIT_MS);
}

/** Run `run` once the page's own fonts are in, or after a short wait. */
function whenFontsAreIn(run: () => void): void {
  let done = false;
  const once = (): void => {
    if (done) return;
    done = true;
    run();
  };
  window.setTimeout(once, FONT_WAIT_MS);
  if ('fonts' in document) void document.fonts.ready.then(once, once);
}

function loadRecords(): Records {
  try {
    return parseRecords(window.localStorage.getItem(RECORDS_KEY));
  } catch {
    return parseRecords(null);
  }
}

function saveRecords(records: Records): void {
  try {
    window.localStorage.setItem(RECORDS_KEY, serialiseRecords(records));
  } catch {
    // Storage can be blocked. The best time then lasts for this visit only.
  }
}

function freshSeed(): number {
  return (Date.now() ^ Math.floor(Math.random() * 0x100000000)) >>> 0;
}

/** True when the key press belongs to a control on the page, not to the game. */
function onControl(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest('button, a, input, select, textarea, [role="dialog"]') !== null;
}

/** Start Last Ride inside `root` (the <main> of index.html). */
export function startApp(root: HTMLElement): void {
  let screen: Screen = 'title';
  let shownAt = performance.now();
  let ride: Ride = newRide(freshSeed());
  let before: RideSnapshot = ride.snapshot;
  let records = loadRecords();

  let keys: Keys = NO_KEYS;
  let keySteer = 0;
  let boostAsked = false;
  // The first minute: the controller step and the "How to drive" card, over the screens.
  let setup: Setup = NO_SETUP;

  // Things that only the picture needs.
  let carry = 0;
  let last = performance.now();
  let hit = 0;
  let glow = 0;
  let lean = 0;
  let slide = 0;
  let scroll = 0;
  let goAt: number | null = null;
  let lastReadout = 0;
  let coachOff: number | null = null; // when the countdown card fades, set at "Go"

  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const synth = createSynth();

  const overlays = makeOverlays(root, {
    choose,
    go,
    change,
    keysInstead,
    resume: () => act('resume'),
    pause: () => act('pause'),
    restart,
    toggleSound,
  });
  if (!overlays) {
    console.warn('[planchette] Last Ride: the page is missing its canvas or screens, so the game cannot start.');
    return;
  }
  const ui = overlays;
  let renderer: Renderer | null = null; // made in raiseWorld, once the loader is on screen

  const phone = makePhone(ui.pairing, {
    status: onPhone,
    gas: () => {
      synth.wake();
      if (screen !== 'racing' && setup.step !== 'choose') go();
    },
    shake: () => {
      boostAsked = true;
    },
  });

  // ---------- screens ----------

  function applySetup(action: SetupAction, note?: string): void {
    setup = reduceSetup(setup, action);
    // A chosen controller starts the race by itself, so its card is not drawn with a button.
    // A race that is held keeps the card ("Carry on"), and so does a card with a note to read.
    const quiet = setup.step === 'howto' && screen !== 'paused' && !note;
    ui.setSetup(setup, note, quiet);
  }

  /** A controller is chosen: straight into the countdown. It costs no press. */
  function begin(): void {
    if (setup.step === 'howto' && screen !== 'paused') go();
  }

  /** The title's main button: the controller step, or the race for a pad that is already here. */
  function choose(): void {
    synth.wake();
    const kind = phone.kind;
    if (kind) {
      applySetup({ type: 'open', paired: controllerOf(kind) });
      begin();
      return;
    }
    applySetup({ type: 'open' });
    ui.setPairing(true);
    phone.summon();
  }

  /** "Change controller": let go of the pad and ask again. */
  function change(): void {
    synth.wake();
    if (screen === 'racing') return;
    phone.release();
    ui.setPhone(false);
    applySetup({ type: 'change' });
    ui.setPairing(true);
    phone.summon();
  }

  /** "Drive with the keyboard instead": the kit's overlay is put away. It keeps waiting for a phone. */
  function keysInstead(): void {
    synth.wake();
    applySetup({ type: 'keys' });
    ui.setPairing(phone.connected);
    begin();
  }

  /**
   * Start the race, or carry on: a chosen controller, the how-to card's main button, Enter,
   * or Gas on a pad. A race that starts from the how-to step has its lines over the countdown.
   */
  function go(): void {
    synth.wake();
    const controller = setup.step === 'howto' && screen !== 'paused' ? setup.controller : null;
    act(screen === 'paused' ? 'resume' : 'start');
    if (controller === null || screen !== 'racing') return;
    coachOff = null;
    ui.setCoach(controller);
    ui.say(howLines(controller).map((line) => line.text).join(' '));
  }

  function onPhone(event: PhoneEvent): void {
    switch (event) {
      case 'connected': {
        const kind = phone.kind ?? 'phone';
        ui.setPairing(true); // the ghost phone and the kit's notices live in that layer
        ui.setPhone(kind === 'phone'); // the ghost phone is driven with keys, so the hints stay about keys
        applySetup({ type: 'pad', kind });
        const what = kind === 'virtual' ? 'Ghost phone ready.' : 'Phone connected.';
        if (screen === 'paused') ui.say(`${what} Hold gas to carry on.`);
        else if (setup.step === 'howto') ui.afterPairing(begin); // once the kit's "It moves." has lifted
        else ui.say(what);
        break;
      }
      case 'reconnecting':
        // The kit shows its own notice. Hold the race so nobody crashes blind.
        act('pause');
        break;
      case 'closed':
        // The kit puts its own screen up with "Scan again", which revives the same pad.
        // Our "Drive with the keyboard instead" button sits with its buttons.
        act('pause');
        ui.setPhone(false);
        applySetup({ type: 'lost' });
        ui.setPairing(true);
        ui.say('The phone has gone quiet. Scan again, or drive with the keyboard instead.');
        break;
      case 'failed':
        ui.setPairing(false);
        ui.setPhone(false);
        applySetup({ type: 'failed' }, NO_PHONE_LINE);
        ui.say('No phone at the table just now. Arrow keys or WASD will drive.');
        break;
    }
  }

  function beginRace(): void {
    ride = newRide(freshSeed());
    before = ride.snapshot;
    carry = 0;
    hit = 0;
    glow = 0;
    goAt = null;
    boostAsked = false;
    handle(ride.events);
  }

  function act(action: ScreenAction): void {
    const now = performance.now();
    const next = reduceScreen(screen, action, (now - shownAt) / 1000);
    const fresh = startsNewRace(screen, next, action);
    if (next === screen && !fresh) return;
    screen = next;
    shownAt = now;
    // Nothing stays held across a change of screen.
    keys = NO_KEYS;
    keySteer = 0;
    boostAsked = false;
    if (fresh) beginRace();
    // A race that starts or carries on closes the first-minute layer, however it was asked for.
    if (screen === 'racing' && setup.step !== 'none') applySetup({ type: 'go' });
    if (screen !== 'racing') {
      coachOff = null;
      ui.setCoach(null);
    }
    ui.show(screen);
    if (screen === 'paused') ui.say('Paused. The road will wait.');
  }

  /** Ride again. An end screen holds for a moment first, so a key still held from the race cannot skip the result. */
  function restart(): void {
    const ended = screen === 'finished' || screen === 'over';
    if (ended && performance.now() - shownAt < END_HOLD * 1000) return;
    act('restart');
  }

  function toggleSound(): void {
    synth.wake();
    synth.setMuted(!synth.muted);
    ui.setSound(!synth.muted);
  }

  // ---------- race events ----------

  function handle(events: readonly RideEvent[]): void {
    for (const event of events) {
      synth.play(event);
      const s = ride.snapshot;
      switch (event.type) {
        case 'hit':
          hit = 1;
          phone.vibrate(80);
          ui.say(s.lives === 1 ? 'Hit. One candle left.' : `Hit. ${s.lives} candles left.`);
          break;
        case 'bump':
          phone.vibrate(30);
          break;
        case 'boost':
          phone.vibrate([40, 60, 40]);
          break;
        case 'go':
          goAt = performance.now();
          coachOff = goAt + COACH_AFTER_GO * 1000;
          // The player is holding the phone to drive by now: that pose is "straight ahead".
          phone.recenter();
          ui.say('Go.');
          break;
        case 'candle':
          // The lap line has its own words; a clean stretch gets these.
          if (!event.atLap) ui.say('A candle relights.');
          break;
        case 'lap':
          ui.say(`Lap ${formatLap(event.lap, s.laps)}. You are ${ordinal(s.position)}.`);
          break;
        case 'finish': {
          const best = records.bestTime;
          records = withScore(withFinish(records, event.time), s.score);
          saveRecords(records);
          const newBest = best === null || event.time < best;
          ui.setResult({ place: event.place, time: event.time, best: records.bestTime, newBest, standings: standingsOf(ride) });
          ui.say(`Finished ${ordinal(event.place)}.`);
          act('finish');
          break;
        }
        case 'gameover':
          records = withScore(records, s.score);
          saveRecords(records);
          ui.setOver(s.distance, s.lap, s.laps);
          ui.say('The candles are out. Press R to ride again.');
          act('gameover');
          break;
        default:
          break;
      }
    }
  }

  // ---------- keyboard ----------

  function onKey(event: KeyboardEvent, down: boolean): void {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    // A press the ghost phone already took (arrows, A, D, Space, 1, 2) is its own:
    // counting it here too would steer or boost twice. Releases always count.
    if (down && event.defaultPrevented) return;
    const command = commandFor(event.code);
    if (!command) return;
    // Enter and Space on a button belong to that button. The pairing overlay keeps its own keys too.
    const pressing = command === 'start' || command === 'boost-space';
    if (pressing && onControl(event.target)) return;
    // The controller step is the kit's: only the sound key gets past it.
    if (setup.step === 'choose' && command !== 'mute') return;
    if (down) synth.wake();

    keys = applyKey(keys, event.code, down);
    if (screen === 'racing' || command === 'boost-space') event.preventDefault(); // no page scroll, no stray clicks
    if (!down || event.repeat) return;

    switch (command) {
      case 'boost':
      case 'boost-space': // with the ghost phone up, Space is its shake and never gets here
        boostAsked = true;
        break;
      case 'pause':
        act('toggle-pause');
        break;
      case 'start':
        // On the title Enter does what the main button does. Anywhere else it starts or carries on.
        if (screen === 'title' && setup.step === 'none') choose();
        else go();
        break;
      case 'restart':
        restart();
        break;
      case 'mute':
        toggleSound();
        break;
      default:
        break;
    }
  }

  // Bubble phase on purpose: the kit's ghost phone listens in the capture phase and marks
  // the keys it takes with preventDefault(), and this listener must run after it to see that.
  window.addEventListener('keydown', (event) => onKey(event, true));
  window.addEventListener('keyup', (event) => onKey(event, false));
  window.addEventListener('blur', () => act('blur'));
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) act('blur');
  });
  root.addEventListener('pointerdown', () => synth.wake());

  // ---------- size ----------

  let fitted = '';
  function fit(): void {
    if (!renderer) return;
    const box = ui.canvas.getBoundingClientRect();
    const ratio = window.devicePixelRatio || 1;
    const key = `${Math.round(box.width)}x${Math.round(box.height)}@${ratio}`;
    if (key === fitted) return; // the cached art is already this size
    fitted = key;
    renderer.resize(box.width, box.height, ratio);
  }
  if (typeof ResizeObserver === 'function') new ResizeObserver(fit).observe(ui.canvas);
  window.addEventListener('resize', fit); // also fires when the pixel ratio changes with zoom

  // ---------- the loop ----------

  function frame(now: number): void {
    const seconds = Math.min(0.25, Math.max(0, (now - last) / 1000));
    last = now;
    let blend = 1;

    if (screen === 'racing') {
      const owed = advance(carry, seconds);
      carry = owed.carry;
      blend = owed.blend;
      for (let i = 0; i < owed.steps && screen === 'racing'; i += 1) {
        keySteer = easeSteer(keySteer, keys, STEP);
        const input = mergeInput(keySteer, keys, phone.input, boostAsked);
        boostAsked = false;
        before = ride.snapshot;
        ride = stepRide(ride, input, STEP);
        handle(ride.events);
      }
    }

    if (coachOff !== null && now >= coachOff) {
      coachOff = null;
      ui.setCoach(null);
    }

    const snapshot = screen === 'racing' ? blendRide(before, ride.snapshot, blend) : ride.snapshot;
    const pad = phone.input;
    const gas = keys.gas || pad?.gas === true;
    const brake = keys.brake || pad?.brake === true;
    const moving = screen === 'racing' && snapshot.countdown <= 0;

    hit = Math.max(0, hit - seconds / SHAKE_SECONDS);
    glow = boostGlow(glow, moving && snapshot.boosting, seconds);
    lean = ease(lean, moving ? snapshot.steer : 0, 10, seconds);
    slide = ease(slide, moving && snapshot.drifting ? snapshot.driftDir : 0, 8, seconds);
    if (moving) scroll += roadCurvature(snapshot.seed, snapshot.distance) * snapshot.speed * seconds * 14;

    renderer?.draw({
      snapshot,
      screen,
      time: now / 1000,
      scroll,
      lean,
      slide,
      hit,
      boost: glow,
      brake: moving && brake,
      goAge: goAt === null ? -1 : (now - goAt) / 1000,
      reduced: motion.matches,
    });

    synth.engine(snapshot.speed, ROAD.topSpeed, gas, moving);

    if (now - lastReadout >= READOUT_EVERY) {
      lastReadout = now;
      phone.show(readoutsOf(ride.snapshot, screen));
    }
    window.requestAnimationFrame(frame);
  }

  // ---------- raising the world ----------

  // The loader moves in three honest steps: before the world is built, once it is built,
  // and once its first frame is drawn. Each step is painted before the next piece of work.
  function raiseWorld(): void {
    try {
      renderer = makeWorldRenderer(ui.canvas, makeRenderer); // 3D, or the flat world as the fallback
      fit();
    } catch {
      console.warn('[planchette] Last Ride: the road could not be drawn on this browser.');
      finishLoader();
      return;
    }
    setLoaderProgress(0.5); // "Raising the headstones."
    afterPaint(() => {
      last = performance.now();
      frame(last); // the first frame, and the loop from here on
      setLoaderProgress(0.85); // "Waking the riders."
      whenFontsAreIn(finishLoader);
    });
  }

  ui.setSound(!synth.muted);
  ui.setPhone(false);
  ui.setPairing(false);
  ui.setSetup(setup);
  ui.show(screen);
  setLoaderProgress(0.15); // "Lighting the candles."
  afterPaint(raiseWorld);
}
