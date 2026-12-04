# Last Ride

A Halloween kart race. You drive Kiro, a friendly white ghost in a small coffin kart, against seven rivals over three laps of a haunted road. Your phone is the steering wheel: hold it sideways and tilt. No phone to hand? The keyboard drives the whole game.

**Play it now:** https://hallowand.vercel.app/apps/last-ride/ (no phone needed: the keyboard drives the whole game)

**Its phone controller, in the Workshop:** https://hallowand.vercel.app/kit/workshop/?start=wheel (change it, try it, copy the code)

Last Ride is one of the two Hallowand apps. It shares the kit (`kit/`) with the other app and imports nothing from it.

## Run it

From the repo root:

```bash
npm install
npm run dev        # then open http://localhost:5173/apps/last-ride/
npm run dev:lan    # https on your network, for a real phone (accept the certificate warning)
```

The race is three laps of 550 m, about a minute.

## The first minute

1. **Title.** One main button: **Choose your controller**. Three steps under the name say how it goes: scan, hold the phone like a wheel, race.
2. **Choose.** The pairing screen, with three ways to drive:
   - scan the code with a phone,
   - **No phone? Borrow a ghost one.** for a phone drawn on the screen,
   - **Drive with the keyboard instead**.
3. **Countdown.** Choosing a controller starts the race. A card over the countdown shows how to drive with it: three drawings, a few words each. It fades just after "Go".
4. **Race.** Hints come up during the first lap.
5. **Results.** **Ride again**, **Change controller**, and links to Clicker and to the home page.

With no phone, the countdown is two presses from the title: Enter twice for the keyboard, or the title's button and then the ghost phone's. With a phone it is one press, a scan, and one tap on the phone.

## Controls

### Keyboard

| Key | What it does |
|---|---|
| Left / Right, or A / D | Steer |
| Up or W | Gas |
| Down or S | Brake |
| Space or Shift | Spend the soul boost |
| Enter | Start, or carry on from a pause |
| P or Esc | Pause |
| R | Ride again, at any time |
| M | Sound off or on |
| C | View: closer to the kart, or back |
| V | Night look: harvest moon, witch light or blood moon |

### Phone

Press **Choose your controller** on the title screen and scan the code, or borrow the ghost phone that screen offers.

| On the phone | What it does |
|---|---|
| Tilt, like a wheel | Steer |
| Right thumb, hold | Gas (also starts a race) |
| Left thumb, hold | Brake |
| Shake | Spend the soul boost |

The phone shows your place, the lap, the speed, the boost meter and one line of status. It buzzes once when you hit something and twice when a boost fires.

The keyboard keeps working while a phone is connected. The ghost phone takes a few keys for itself while it is up: the arrows, A and D tilt it, Space shakes it, and 1 and 2 press brake and gas. They do the same job in the race, so nothing changes for your hands. Up, Down, W, S, Shift, P, R and M still go straight to the game.

### Drift and the soul boost

Hold the gas and a hard turn at speed and the kart drifts. Sparks fly from the rear wheels: bone, then ember, then spectral, one colour for each tier of the boost meter. Let go of the turn, press Space, or shake the phone, and the charge is spent as a burst of speed. Every race starts with one small boost ready, and each lantern charges another. A hit empties the charge and snuffs one of your three candles. For three seconds after a hit nothing can touch you. Drive a clean hundred metres, or cross a lap line, and a candle relights. The race ends early only if all three go out.

## The rivals

Granny Hex (witch), Rattle (skeleton), Gourdon (pumpkin head), Baron Dusk (vampire), Tatters (mummy), Old Thatch (scarecrow) and Mr Toll (reaper). Each has its own kart colour and outline, so you can tell them apart in the fog.

## How it is built

```
apps/last-ride/
├── index.html         the page: one canvas, the screens, a live region
└── src/
    ├── main.ts        loads the styles and fonts, starts the game
    ├── logic/         the driving rules (pure)
    ├── race/          the race rules: rivals, laps, drift, boost (pure)
    ├── audio/         tones.ts (pure pitch maths) and synth.ts (Web Audio)
    └── view/          everything you see and touch
```

- **All art is drawn in code** on one Canvas 2D: the road, the moon, the mansion, every kart and every pumpkin. There are no image files and no recorded sounds. Still pieces are drawn once into bitmaps and reused.
- **The view is small pure functions plus thin drawing files.** Where a road slice lands on screen, where a HUD plaque sits, what a key means and how many steps a frame owes are plain functions with property tests (`tests/property/last-ride-view*.property.test.ts`).
- **One adapter.** `src/view/logic.ts` is the only view file that imports `../logic` and `../race`. It turns a race state into the view's own snapshot.
- **Fixed steps.** The race advances in steps of 1/60 s, at most five a frame, and the picture is blended between two steps.
- **Colours and fonts** come from `kit/styles/tokens.css`. The canvas mirrors them in `src/view/palette.ts`.
- **Reduced motion** is respected: no screen shake, no scrolling horizon, no bats, and the boost is a steady glow.
- **Sound** is synthesised with Web Audio and stays silent until your first key, click or thumb press.
- The best time and best score are kept in `localStorage` on this device.

## How it uses the kit

Everything to do with the phone goes through `planchette`, in one file: `src/view/phone.ts`.

```ts
import { connect } from 'planchette';

const pad = await connect({ app: 'Last Ride', layout: RIDE_LAYOUT, mount });

pad.on('tilt', (tilt) => { /* tilt.steer, -1..1, is the steering */ });
pad.on('zone', (zone) => { /* 'gas' and 'brake', down and up */ });
pad.on('shake', () => { /* spend the soul boost */ });
pad.on('status', (status) => { /* pause when the phone drops */ });

pad.display({ place: '3rd of 8', lap: 'Lap 2 / 3', speed: '142 km/h', boost: 0.65, status: 'Shake to boost.' });
pad.vibrate(80);            // a hit
pad.vibrate([40, 60, 40]);  // a boost
pad.recenter();             // at "Go": the way the phone is held now is straight ahead
```

The layout (`RIDE_LAYOUT` in `src/view/readouts.ts`) is landscape, with the `tilt` and `shake` gestures, a `brake` zone on the left and a `gas` zone on the right (both hold), and five read-outs: `place`, `lap`, `speed`, `boost` (a meter) and `status`. Read-outs are sent at most ten times a second, and only the values that changed.

The game never depends on the phone. If `connect()` fails, never answers, or the phone drops, the race pauses if it must, one line says the keyboard will drive, and the keyboard does.

## Tests

```bash
npx vitest run tests/unit/last-ride-view.test.ts tests/unit/last-ride-view-draw.test.ts tests/property/last-ride-view-projection.property.test.ts tests/property/last-ride-view-hud.property.test.ts tests/property/last-ride-view-control.property.test.ts
```

Spec: `.kiro/specs/last-ride-view/`.
