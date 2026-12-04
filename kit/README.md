# Planchette kit

The kit turns any phone into a motion controller for a web page. The page shows a QR code, the phone scans it with its normal camera, and the phone's browser becomes the controller: no app to install, no account, no server of our own. Your page gets plain events (`tilt`, `point`, `shake`, `zone`) and can send text, numbers and vibrations back. Two apps in this repository are built on it, a racing game and a presentation remote, and both use the same few lines of kit code.

```mermaid
flowchart LR
  subgraph screen["Screen: laptop, TV or projector"]
    app["Your app"]
    pad["Pad, from connect()"]
    rec["Recognisers: tilt, point, shake, zones"]
    pad --> rec
    rec -->|"events"| app
    app -->|"layout, display, vibrate"| pad
  end
  subgraph phone["Phone: the kit's pad page, nothing to install"]
    sensors["Motion sensors and touch zones"]
    ui["Draws the layout you send"]
  end
  screen -.->|"1. QR code holds the room code"| phone
  sensors ==>|"2. WebRTC data channel: motion frames, zone events"| pad
  pad ==>|"2. WebRTC data channel: layout, display values, vibrate"| ui
```

The phone stays thin. It reads sensors, sends raw motion frames and touches, and draws whatever layout the screen sends. All gesture recognition runs on the screen side, so your app never contains phone-side code.

## Quick start

```ts
import { connect } from 'planchette';

const pad = await connect({
  app: 'Hello',
  layout: {
    orientation: 'portrait', gestures: ['tilt', 'point', 'shake'],
    zones: [{ id: 'fire', label: 'Fire', area: 'bottom', mode: 'tap' }],
    display: [{ id: 'score', kind: 'number', label: 'Score' }],
  },
});
let score = 0;
pad.on('tilt', ({ steer }) => (document.body.style.rotate = `${steer * 20}deg`)); // steer is -1..1
pad.on('point', ({ x, y }) => (document.title = `${x.toFixed(2)} ${y.toFixed(2)}`)); // 0..1 from the top-left
pad.on('shake', ({ strength }) => pad.vibrate(strength * 300)); // strength is 0..1
pad.on('zone', ({ id, phase }) => id === 'fire' && phase === 'tap' && pad.display({ score: ++score }));
```

`connect()` draws the pairing overlay (QR code, room code and a "No phone? Borrow a ghost one." button) and resolves with a `Pad` as soon as a phone, or the virtual phone, is paired. Run `npm run dev`, open the page and press the ghost-phone button to try it with the keyboard.
