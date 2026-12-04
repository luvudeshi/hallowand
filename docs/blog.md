# Blog post draft (Bonus Blog prize)

**How to use this:** publish on a third-party blog platform (dev.to, Medium, Hashnode or the AWS Builder Center) **before 2:00 PM PT on 4 December 2026**, then paste the URL into the Devpost form. The rules require the post to say it was written for the **Kiroween 2026 hackathon**; the first line below does that. Read it through and change anything that does not sound like you — it is published under your name.

Suggested tags: `kiro`, `kiroween`, `webdev`, `typescript`, `hackathon`

---

# Planchette: turning any phone into a motion controller with Kiro (my Kiroween 2026 build)

*This post is part of my entry for the Kiroween 2026 hackathon.*

Your phone has an accelerometer, a gyroscope and a touchscreen. So does a game controller. So does a presenter's laser-pointer remote. Yet almost no website uses the phone in your pocket as an input device — because doing it properly is a small nightmare.

For Kiroween I built **Planchette**: a tiny kit that turns any phone into a motion controller for any web page. The screen shows a QR code, you scan it with your normal camera, and your phone's browser becomes the controller. No app, no account, no server of our own — the two browsers talk directly over WebRTC.

To prove the kit is a real skeleton (my category was **Skeleton Crew**), I built two very different apps on it:

- **Last Ride**, a Halloween kart race where you hold your phone like a steering wheel, tilt to steer and shake to fire a soul boost.
- **Clicker**, a presentation remote: drop in a PDF and your phone becomes a laser pointer, slide clicker, spotlight and speaker-notes screen.

Live demo: https://planchette-mocha.vercel.app — code: https://github.com/luvudeshi/planchette

## Why phone motion is hard on the web

Three problems show up at once:

1. **Permissions.** iPhones only hand out motion data after a user tap and an explicit request. Android has no such step. Sniffing the user agent to tell them apart is fragile.
2. **The axes disagree.** iOS and Android report acceleration-including-gravity with *opposite signs*. If you derive "which way is the phone tilted" from acceleration, your steering works on one platform and is mirrored on the other.
3. **Real-time networking.** Two devices, no server of your own, 60 updates a second, and the connection must survive flaky Wi-Fi.

## Step one: write it down before writing code

The first commit in the repo has no code in it. It is only **Kiro steering docs** — always-on context that every Kiro agent reads:

- `tech.md` pins the kit's entire public TypeScript API (`connect()`, the `Pad` object, the events) and the wire protocol.
- `sensors.md` pins the maths: derive orientation *only* from the `beta`/`gamma` angles (which agree across platforms), compute an "up" vector, and turn that into `steer` and `point` with formulas, sign conventions and dead zones written out.
- `design.md` sets the look (a candle-lit séance table, not a plastic Halloween shop) and the voice of every error message.

That decision paid off more than anything else I did. Because the API was written down, the kit and both apps could be built **at the same time, by different agents**, without waiting on each other.

## Step two: one spec per feature, with correctness properties

Every feature started as a Kiro spec: requirements in EARS form, a design with **numbered correctness properties**, and a task list. Then Kiro implemented the tasks one by one, running the type check and tests after each.

The correctness properties turned into **property-based tests** (fast-check, 200+ runs each). A few things they caught:

- **`'ß'.toUpperCase()` is `'SS'`.** Room codes are five letters; normalising user input with `toUpperCase()` would have turned some non-codes into valid codes. The spec step caught it before the code existed.
- **Properties that tested nothing.** fast-check doubles are spread by exponent, so a generator for "a number between 0 and 600" mostly returned values near 1e-80. The gesture tests reported 200 passing runs while barely moving. A round of deliberate mutation testing exposed it; better generators fixed it.
- **`-0`.** An ink stroke clamped to the unit square stored `y = -0`, because `-0 < 0` is false. Shrunk counterexample, one-character fix.
- **Bugs in the spec itself.** More than once, writing the property showed the *spec* was wrong — a throttle bound that only held for some windows, a timing claim that ignored the order of operations. The spec was corrected first, then the code.

## Step three: a crew of Kiro agents and one project board

I built Planchette with a teammate, and we each ran several Kiro CLI agents in parallel. The coordination lived in plain GitHub:

- A project board with one issue per piece of work. Each issue lists **the exact files it owns**.
- An `AGENTS.md` (also loaded into Kiro as a steering doc) with a claim protocol: assign yourself, move the card, comment `claimed by <agent>`, touch only your files, open a PR, get reviewed by the other side.
- Every agent worked in its own git worktree on a `task/<n>-<slug>` branch.

Kiro **hooks** kept everyone honest: related tests run on save, a contract guard watches the kit's public types, and a secret scanner blocks any write that contains something shaped like a key. A custom `builder` agent can edit code and run tests; a read-only `reviewer` agent can only look.

## What I learned

- **Steering is leverage.** Writing the sensor maths down in `sensors.md` first meant every agent implemented the same conventions, and the tests could check the code against the document. [Update after real-phone testing: did the signs come out right first time?]
- **Specs make parallel work possible.** Without a written contract, two agents building the two sides of a WebRTC connection would have drifted apart within an hour.
- **Property tests are only as good as their generators.** "200 runs, all green" means nothing until you have tried to break the code on purpose.

## Try it

Open https://planchette-mocha.vercel.app on a laptop, scan the QR code with your phone, and drive. No phone nearby? Press "No phone? Borrow a ghost one." and use the keyboard.

Built for **Kiroween 2026** with Kiro. #Kiroween
