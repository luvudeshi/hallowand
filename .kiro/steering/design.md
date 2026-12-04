---
inclusion: always
---

# Design and voice

Hallowand is a wand for Halloween: the phone in your hand. Its mark is the planchette, the pointer on a spirit board: a small thing your hand rests on that moves something you cannot see. The look is **a candle-lit séance table, not a plastic Halloween shop.** Dark, warm, quiet, precise — with one moment of mischief per screen.

## Tokens (`kit/styles/tokens.css` — the only place colours and type are defined)

| Token | Value | Use |
|---|---|---|
| `--ink` | `#0d0a12` | page background (aubergine-black, never pure black) |
| `--ink-2` | `#17121f` | raised surfaces |
| `--ink-3` | `#241b30` | borders, dividers |
| `--bone` | `#efe6d5` | primary text |
| `--bone-dim` | `#a89f92` | secondary text |
| `--ember` | `#ff7a1a` | primary accent, Last Ride, calls to action |
| `--ember-deep` | `#b3420a` | pressed states, glow falloff |
| `--spectral` | `#7dffc8` | secondary accent, Clicker, the laser/pointer, "connected" |
| `--blood` | `#d7263d` | errors and danger only |
| `--radius` | `14px` | cards, zones |
| `--font-display` | `'Fraunces Variable', Georgia, serif` | headings; use the soft/wonky axes sparingly |
| `--font-ui` | `'IBM Plex Sans', system-ui, sans-serif` | body and controls |
| `--font-mono` | `'IBM Plex Mono', ui-monospace, monospace` | room codes, read-outs, timers |

Text on `--ink` must meet WCAG AA (bone on ink does; never put `--bone-dim` under 14px).

## Layout and motion

- Generous dark space. One focal element per screen. Left-aligned text; centred only for the pairing moment.
- The pairing overlay is the signature moment: the QR code sits inside a planchette-shaped frame (a rounded teardrop with a circular window). When a phone connects, the frame's window glows `--spectral` and the overlay lifts away in 400 ms.
- Motion is slow in, quick out: 240–400 ms, `cubic-bezier(.2,.8,.2,1)`. Nothing bounces. Respect `prefers-reduced-motion` (no parallax, no shake; cross-fade instead).
- A faint film-grain/vignette on large dark surfaces is welcome; glows are soft and never neon.
- Phone controller: zones are huge (minimum 96px), labelled in `--font-mono` uppercase, and light up from the touch point. The phone screen must be usable without looking at it.

## Voice

Short, dry, kind. The spirits are a running joke, never an obstacle. Every message that reports a problem also says what to do.

| Moment | Say | Not |
|---|---|---|
| Waiting to pair | "Scan to summon your phone." | "Please scan the QR code to continue" |
| Phone needs the motion tap | "Tap to let the spirits feel your hand." + small "(this lets the page read motion)" | "Grant permissions" |
| Connected | "It moves." | "Connection successful!" |
| Connection dropped | "The spirits wandered off. Hold on — calling them back." | "Error: peer disconnected" |
| Gave up reconnecting | "No answer from the other side. Scan again, or use the virtual phone." | "Connection failed" |
| Motion not available | "This phone keeps its secrets. Motion is switched off in its settings — you can still tap." | "DeviceMotion unsupported" |
| Wrong room code | "No table by that name. Check the five letters under the code." | "Invalid room" |
| Virtual phone | "No phone? Borrow a ghost one." | "Use simulator" |

Rules: sentence case; no exclamation marks except "It moves."; no emoji in the product UI; never blame the user; numbers and codes in mono.

## Accessibility

- Everything reachable by keyboard on the screen side; visible focus ring in `--spectral`.
- The virtual phone doubles as the keyboard-only path for both apps.
- Do not rely on colour alone (pair it with a label or shape).
- Clicker's laser dot has a dark outline so it is visible on white slides.

## Assets

All art is drawn in code (Canvas 2D, SVG, CSS). No stock images, no third-party sprites, no recorded music. Sound, where used, is synthesised with Web Audio and starts muted until the user acts.
