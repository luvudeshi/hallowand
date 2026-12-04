# Clicker

A presentation remote. Drop a PDF on the page and your phone becomes the laser pointer, the slide clicker and the speaker notes. No app to install, no account, and the file never leaves the computer.

**Try it now:** https://hallowand.vercel.app/apps/clicker/ (press "Try the sample deck"; no phone needed, the keyboard and mouse do everything)

**Its phone controller, in the Workshop:** https://hallowand.vercel.app/kit/workshop/?start=remote (change it, try it, copy the code)

Clicker is one of the two apps built on the Hallowand kit (the other is Last Ride). The two apps share only the kit. They never import each other.

## Run it

From the repo root:

```bash
npm install
npm run dev        # then open http://localhost:5173/apps/clicker/
npm run dev:lan    # https on your network, to pair a real phone
```

On the page:

1. Drop a PDF anywhere, press "Choose a PDF", or press "Try the sample deck".
2. The presenter view opens on slide 1 and asks the kit for a phone.
3. No phone? Press `Esc` and present with the keyboard and mouse. Everything works that way too.

## Controls

### Keyboard and mouse

| Key | What it does |
|---|---|
| `→` `↓` `PageDown` `Space` `Enter` | Next slide |
| `←` `↑` `PageUp` `Backspace` | Previous slide |
| `Home` / `End` | First / last slide |
| Move the mouse | The laser. It reaches the whole screen, not just the slide |
| Hold the mouse button and drag | Draw on the slide |
| `C` | Clear the ink on this slide |
| `S` | Spotlight on or off |
| `[` / `]` | Smaller / larger spotlight |
| `R` | Re-centre the pointer |
| `N` | Open the notes panel |
| `T` | Pause or resume the timer |
| `F` | Full screen |
| `Esc` | Close the notes panel, or put the pairing screen away |

The bar at the bottom has the same controls as buttons. It hides after 4 seconds and comes back when you move the mouse to the bottom edge, press a key or tab into it.

### Phone

Hold the phone upright and point it at the screen.

| On the phone | What it does |
|---|---|
| Point | Moves the laser |
| Tap the right side | Next slide |
| Tap the left side | Previous slide |
| Hold the bottom | Spotlight while held |
| Hold the top | Draw while held |
| Tap the centre | Re-centre: aim at the middle of the screen first |

The phone shows the slide number (`3 / 12`), the timer, a small picture of the next slide and the notes for the current slide.

### Speaker notes

Press `N`. Type or paste what you want to say on the slide. The arrows in the panel move to the previous and next slide without leaving the text box, so you can fill in a whole deck before the talk.

The sample deck comes with notes, so the phone has something to show on the first try.

Notes are saved in this browser only, under a hash of the PDF, so they come back when you open the same file again. They are shown on your phone and sent nowhere else.

On someone else's computer? Press "Forget my notes" in the panel when you are done. It removes the notes for every deck from that browser.

## How it uses the kit

Clicker imports the kit only as `planchette`. All of the phone wiring is in `src/view/phone.ts` and `src/view/pad-layout.ts`.

```ts
import { connect } from 'planchette';

const pad = await connect({
  app: 'Clicker',
  mount,                       // the kit draws its pairing screen in here
  layout: {
    orientation: 'portrait',
    gestures: ['point'],
    title: 'Clicker',
    theme: 'spectral',
    zones: [
      { id: 'prev', label: 'Back', area: 'left', mode: 'tap' },
      { id: 'next', label: 'Next', area: 'right', mode: 'tap' },
      { id: 'spotlight', label: 'Spotlight', area: 'bottom', mode: 'hold' },
      { id: 'ink', label: 'Ink', area: 'top', mode: 'hold' },
      { id: 'recenter', label: 'Re-centre', area: 'center', mode: 'tap' },
    ],
    display: [
      { id: 'slide', kind: 'text', label: 'Slide' },
      { id: 'timer', kind: 'text', label: 'Time' },
      { id: 'next', kind: 'image', label: 'Next' },
      { id: 'notes', kind: 'notes', label: 'Notes' },
    ],
  },
});
```

- `pad.on('point', ...)` gives a point on the screen from 0 to 1. Clicker draws the laser there. The mouse feeds the same code path.
- `pad.on('zone', ...)` gives taps and holds. They are mapped to the same actions as the keys (`src/view/actions.ts`), so the phone and the keyboard can never drift apart.
- `pad.display({ slide, timer, next, notes })` updates the read-outs on the phone. Clicker sends a value only when it changed, and never sends a picture that is too big for one message.
- `pad.recenter()` tells the kit which way is straight ahead.
- `pad.on('status', ...)` drives the short phone status in the bar. If the phone drops, any hold it had (ink, spotlight) is let go.

If `connect()` fails or never answers, Clicker carries on with the keyboard and mouse and writes one `[planchette]` line to the console.

## Where things are

```
apps/clicker/
├── index.html
├── public/sample-deck.pdf      the sample deck
└── src/
    ├── main.ts                 fonts, tokens, and the switch between the two screens
    ├── logic/                  deck, notes, timer, ink (pure)
    ├── pdf/                    opening and drawing PDFs with pdf.js
    └── view/                   this screen: start screen, presenter view, laser, spotlight, ink, phone wiring
```

`src/view/adapter.ts` is the only file in `view/` that imports from `logic/` and `pdf/`. pdf.js is loaded only when a deck is opened.

Colours and fonts come from `kit/styles/tokens.css`. The laser, the spotlight and the ink are drawn on one canvas over the slide. Motion is limited to opacity and transform, and is switched off when the system asks for reduced motion.

## Tests

```bash
npx vitest run tests/unit/clicker-view.test.ts tests/property/clicker-view.property.test.ts
```

The maths is pure and tested without a browser: fitting the slide into the screen, mapping the pointer onto the slide, the laser trail, the spotlight size, the key and zone maps, and forgetting notes. The spec is in `.kiro/specs/clicker-view/`.
