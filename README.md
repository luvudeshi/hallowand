# Planchette

**Turn any phone into a motion controller for any web page.** Scan a QR code, tilt, done. No app, no account, no server of our own.

Planchette is a small kit (`/kit`) plus two very different apps built on it:

- **Last Ride** (`apps/last-ride`) — a Halloween kart race. You are a ghost in a coffin kart racing seven rivals through graveyards. Hold your phone like a steering wheel, tilt to steer, shake to fire your soul boost.
- **Clicker** (`apps/clicker`) — a presentation remote. Drop in a PDF; your phone becomes a laser pointer, slide clicker and speaker-notes screen.

Built for Kiroween 2026 (Skeleton Crew category) with Kiro.

**Live:** https://planchette-mocha.vercel.app · **Build your own app on the kit:** [kit/README.md](kit/README.md)

> Work in progress. Building? Start with [AGENTS.md](AGENTS.md). Submitting? See [docs/submission-checklist.md](docs/submission-checklist.md).

## Run it

```bash
npm install
npm run dev        # open http://localhost:5173 and use the virtual phone
npm run dev:lan    # HTTPS on your network, so a real phone can scan the QR
npm test
```

## Licence

MIT — see [LICENSE](LICENSE).
