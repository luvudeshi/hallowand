# Devpost submission text (draft)

Copy each section into the matching field of the Devpost form. Update the bracketed parts before submitting.

---

**Project name:** Hallowand

**Tagline (≤ 200 chars):** Turn any phone into a motion controller for any web page. Scan a QR code, tilt, done — no app, no account. Shown off with a Halloween kart race and a presentation clicker.

**Category:** Skeleton Crew

**Bonus prizes:** Best Demo · Bonus Blog *(only if a blog post is published before the deadline)* · Social Blitz *(only if the post is written in your own words and starts with `#KiroweenHackathon26`)*

**App URL:** https://planchette-mocha.vercel.app
**Repository:** https://github.com/luvudeshi/planchette *(must be public before submitting)*
**Video:** [YouTube link]

**Image gallery (upload in this order; the first is the thumbnail, 3:2):** `docs/media/cover.jpg`, `race.jpg`, `pad-race.png`, `clicker.png`, `pad-clicker.png`, `home.jpg`. Retake `home.jpg` if the landing page changes before submitting.

**Built with:** kiro, kiro-cli, typescript, vite, webrtc, peerjs, pdf.js, three.js, webgl, canvas, web-audio, fast-check, vitest, vercel

---

## Inspiration

Every phone in every pocket has an accelerometer, a gyroscope and a touchscreen — the same parts as a game controller or a presenter's remote. But the web almost never uses them, because doing it properly means fighting three problems at once: motion permissions (iPhones demand a tap), sensor axes that point opposite ways on iPhone and Android, and real-time networking between two devices. A planchette is the little pointer your hand rests on at a séance — a small thing that moves something you cannot see. We wanted that for the web.

## What it does

**Hallowand** is a starter kit — a skeleton — that turns any phone into a motion controller for any web page. The screen shows a QR code; you scan it with your normal phone camera; your phone's browser becomes the controller. No install, no account, no server of our own: the two browsers talk directly over WebRTC.

A developer writes about ten lines: `connect()`, describe what the phone should show, and listen for `tilt`, `point`, `shake` or button events. The kit handles pairing, permissions, sensor maths, smoothing, reconnection and a **virtual phone** so everything still works with no phone at all.

To prove the skeleton is versatile, we built two very different apps on it:

- **Last Ride** — a Halloween kart race. You are a ghost in a coffin kart racing seven rivals through graveyards. Hold the phone like a steering wheel: tilt to steer, hold to accelerate and brake, shake to fire your soul boost. The phone becomes your dashboard.
- **Clicker** — a presentation remote. Drop in a PDF (it never leaves your computer). Your phone becomes a laser pointer, slide clicker, spotlight, highlighter and speaker-notes screen, on any computer with a browser.

One is play, one is work — same kit, same few lines.

## How we built it

[See docs/kiro.md for the full version — paste the final "short version" table and the strongest notes here.]

We built Hallowand **spec-first with Kiro**, as a team of Kiro CLI agents working in parallel:

- **Steering before code.** The first commit had no code — only steering docs. `tech.md` pinned the kit's entire public API and wire protocol; `sensors.md` pinned the maths for turning phone orientation into steering and pointing, including the iPhone/Android sign differences.
- **One spec per feature.** Each feature began as a Kiro spec: EARS requirements, a design with numbered correctness properties, and a task list. Agents implemented tasks in order, testing after each.
- **Property-based testing.** Every correctness property became a fast-check test with 200+ runs. [Add the best catches: e.g. Unicode case mapping turning non-codes into room codes; a coverage guard revealing vacuous properties; float overshoot in PDF fitting.]
- **Hooks** run related tests on save, guard the kit contract, scaffold tests for new gestures, and scan for secrets.
- **Custom agents** (`builder`, `reviewer`) and **MCP** (Context7 for library docs).
- **Parallel agents, one board.** Because the API was written down first, the kit and both apps were built at the same time by different Kiro agents on different machines, claiming issues on a GitHub project board, each owning specific files, reviewing each other's pull requests.

## Challenges we ran into

[Fill from the PR notes — candidates: iOS motion permission needs a user gesture; acceleration signs differ between platforms so orientation is derived only from beta/gamma; PeerJS "unreliable" means unordered not lossy, so sequence numbers matter; real-device axis verification.]

## Accomplishments that we're proud of

- Zero-install pairing: one scan, one tap.
- [N] tests including [M] property-based properties, all written from specs.
- Two genuinely different apps on one small kit.
- A team of agents building in parallel without stepping on each other.

## What we learned

[Fill: spec-first made parallel work possible; property tests found bugs in the *specs* as well as the code; writing the sensor maths down first saved debugging on devices.]

## What's next for Hallowand

Multiple phones per screen (party games, classroom voting), a published npm package, more gestures (swing, draw-in-the-air), and accessibility uses — a phone as a large, steady pointer for people who find a mouse hard to use.

---

## Kiro usage write-up field

Paste the final contents of `docs/kiro.md` (shortened if the field has a limit).
