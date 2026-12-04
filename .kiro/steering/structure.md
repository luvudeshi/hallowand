---
inclusion: always
---

# Repository structure

One npm project at the root. One Vite multi-page build. No workspaces, no monorepo tooling.

```
/
├── index.html                 landing page (links to both apps, explains the kit)
├── site/                      landing page code and styles
│   └── main.ts
├── kit/                       THE SKELETON — everything an app needs
│   ├── src/
│   │   ├── index.ts           public API (only file apps may import)
│   │   ├── types.ts           public types — the contract in tech.md
│   │   ├── protocol.ts        message encode/decode, versioning
│   │   ├── room.ts            room codes, pairing URLs
│   │   ├── transport/         Transport interface, PeerJS + BroadcastChannel + loopback
│   │   ├── sensors/           phone sensor reading, normalisation, permission
│   │   ├── gestures/          one file per recogniser: tilt.ts, point.ts, shake.ts, zones.ts
│   │   ├── filters/           one-euro filter, clamp, wrap helpers
│   │   ├── screen/            screen-side: connect(), QR overlay, status UI, virtual phone
│   │   └── pad/               phone-side controller page logic (renders layouts)
│   ├── pad/index.html         the phone controller page, served at /kit/pad/
│   ├── styles/                shared design tokens (tokens.css) and kit UI styles
│   └── README.md              how to build an app on the kit
├── apps/
│   ├── last-ride/             APP 1 — index.html, src/, README.md
│   └── clicker/               APP 2 — index.html, src/, public assets, README.md
├── tests/
│   ├── property/              fast-check property tests (*.property.test.ts)
│   └── unit/                  example-based tests (*.test.ts)
├── scripts/                   build-time helpers (e.g. sample deck generator)
├── .kiro/                     steering, specs, hooks, agents, settings — committed
├── package.json  vite.config.ts  tsconfig.json  vitest.config.ts  vercel.json
├── LICENSE (MIT)  README.md
```

## Rules

- **Apps import the kit only through `planchette`** (alias for `kit/src/index.ts`). Never reach into `kit/src/*` internals from an app.
- **Apps never import each other.** `apps/last-ride` and `apps/clicker` share nothing except the kit and `kit/styles/tokens.css`.
- **The kit never imports from `apps/` or `site/`.**
- **Pure logic is separate from the DOM.** Everything in `protocol.ts`, `gestures/`, `filters/`, and each app's `src/logic/` must run in Node with no DOM, so it can be property-tested. DOM, canvas and WebRTC code lives beside it and stays thin.
- **Each app has `src/logic/`** (pure, tested) and `src/view/` (canvas/DOM).
- **Root config files are owned by the scaffold.** Feature work must not edit `package.json`, `vite.config.ts`, `tsconfig.json`, `vitest.config.ts` or `vercel.json` unless its task says so. If a dependency is missing, stop and say so.
- File names are kebab-case. One exported concept per file where practical.
- Each folder that a newcomer would open (`kit`, each app) has a short README.
