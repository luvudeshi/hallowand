# Hallowand

![Hallowand: Last Ride on the laptop, the phone as its wheel](docs/media/cover.jpg)

**Turn any phone into a motion controller for any web page.** Scan a QR code, tilt, done. No app, no account, no server of our own.

**Play it now:** https://planchette-mocha.vercel.app (no phone? use "Borrow a ghost one" or the keyboard)

Hallowand is a small kit (`/kit`) plus two very different apps built on it:

- **Last Ride** (`apps/last-ride`) — a Halloween kart race. You are a ghost in a coffin kart racing seven rivals through graveyards. Hold your phone like a steering wheel, tilt to steer, shake to fire your soul boost.
- **Clicker** (`apps/clicker`) — a presentation remote. Drop in a PDF; your phone becomes a laser pointer, slide clicker and speaker-notes screen.

Built for Kiroween 2026 (Skeleton Crew category) with Kiro.

**Live:** https://planchette-mocha.vercel.app · **Build your own app on the kit:** [kit/README.md](kit/README.md)

| Last Ride: a 3D kart race through a graveyard | The phone is the wheel: tilt to steer, thumbs for gas and brake |
|---|---|
| ![Last Ride race](docs/media/race.jpg) | ![Phone pad for Last Ride](docs/media/pad-race.png) |
| **Clicker: laser, ink and spotlight on your slides** | **The phone is the remote, with your speaker notes** |
| ![Clicker presenting with ink](docs/media/clicker.png) | <img src="docs/media/pad-clicker.png" alt="Phone pad for Clicker" width="260"> |

Building on it? Start with [AGENTS.md](AGENTS.md). How it was built with Kiro: [docs/kiro.md](docs/kiro.md).

## Run it

```bash
npm install
npm run dev        # open http://localhost:5173 and use the virtual phone
npm run dev:lan    # HTTPS on your network, so a real phone can scan the QR
npm test
```

## Licence

MIT — see [LICENSE](LICENSE).
