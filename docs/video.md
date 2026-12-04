# Demo video — script and shot list

**Target length: 2:45** (hard limit is under 3:00; judges may stop at 3:00).
Upload to YouTube as **Public**. No music unless it is our own synthesised Web Audio from the apps. No logos or trademarks we do not own (keep phone brand logos out of frame or covered).

Recording setup:
- Screen recording of the laptop at 1080p+ (QuickTime → New Screen Recording, or OBS).
- A second camera (another phone, or the laptop webcam via OBS picture-in-picture) pointed at the **hand holding the phone**. This is what makes the video: judges must *see* the phone move and the screen react.
- Start already on the page, already paired where noted. No sign-ups, no loading, no typing on camera.
- Record in short clips; cut all waiting. Jump cuts are fine.
- Voice-over recorded separately in a quiet room, read from the lines below.

Prep checklist:
- [ ] Production URL open: https://planchette-mocha.vercel.app
- [ ] Phone on the same Wi-Fi, brightness up, Do Not Disturb on, screen lock off
- [ ] Sound on the laptop up (Last Ride's engine is synthesised)
- [ ] Kiro open on `.kiro/specs/kit-gestures/requirements.md`, `.kiro/hooks/` and `.kiro/steering/sensors.md` for the Kiro section
- [ ] Clicker: the sample deck loaded, speaker notes pasted on slides 1–3

---

## 0:00 – 0:12 · Cold open (the hook)

**Picture:** close-up of a hand lifting a phone. Cut to the laptop showing the Last Ride pairing QR inside the planchette frame. The phone camera scans it; the frame glows green; "It moves." The hand tilts the phone like a steering wheel — the coffin kart on screen swerves through a graveyard.

**Voice:** "Your phone has the same sensors as a game controller. Planchette lets any web page borrow them — with one scan."

## 0:12 – 0:25 · The problem

**Picture:** quick cuts: a drawer of controllers / a presenter looking for a clicker / a developer's screen full of `deviceorientation` code and permission prompts.

**Voice:** "Using phone motion on the web means fighting permissions, sensor axes that differ between iPhone and Android, and real-time networking. So nobody does it."

## 0:25 – 1:05 · App 1: Last Ride

**Picture (split screen: laptop + hand):** countdown, race start, steering through corners by tilting, holding the gas zone with the right thumb, a shake of the phone fires the soul boost (on-screen burst), overtaking for 1st place. Cut to the phone screen itself: it has become a dashboard (place, lap, speed, boost meter). Haptic buzz on a hit (Android) — show it with a small on-screen "bzz" caption.

**Voice:** "Last Ride is a Halloween kart race. Hold your phone like a wheel. Tilt to steer, hold to accelerate, shake to fire your soul boost. Your phone becomes the dashboard. No app to install — it's just a web page."

## 1:05 – 1:40 · App 2: Clicker

**Picture:** on the laptop, "Try the sample deck". Phone scanned (show a fast cut, already paired). Point at the screen — the green laser dot follows. Tap right — next slide. Hold "spotlight" — the slide dims around the dot. Hold "ink" — circle a word. Cut to the phone: slide counter, timer, next-slide thumbnail, speaker notes.

**Voice:** "Same kit, completely different job. Clicker turns your phone into a laser pointer, slide remote and speaker-notes screen — on any computer, with nothing installed. Your PDF never leaves the laptop."

## 1:40 – 1:55 · The kit (Skeleton Crew)

**Picture:** the ten-line code sample from the landing page, highlighted line by line: `connect()`, a layout, `pad.on('tilt', …)`. Then the "No phone? Borrow a ghost one." virtual phone driving the game with the keyboard.

**Voice:** "Both apps are built on the same small skeleton. Ten lines: connect, describe the controller, listen for tilt or point. And if there's no phone around, a virtual one works the same way."

## 1:55 – 2:35 · How we built it with Kiro

**Picture:** Kiro on screen.
1. `.kiro/steering/` — scroll `sensors.md`, highlight the iPhone/Android sign rule. (5 s)
2. A spec: `requirements.md` → `design.md` correctness properties → `tasks.md` ticked. (8 s)
3. A property test failing with a counterexample in the terminal, then passing. (5 s)
4. `.kiro/hooks/` — the contract guard and secret scan. (5 s)
5. The GitHub project board with cards moving, several `task/*` branches, and PRs from Kiro CLI agents working in parallel. (8 s)

**Voice:** "We built Planchette spec-first with Kiro. Steering docs pinned the kit's API and the sensor maths before any code existed. Every feature started as a Kiro spec with correctness properties that became property-based tests — they caught real bugs before we ever touched a phone. Hooks guard the contract and keep secrets out. And because the API was written down first, a team of Kiro agents built the kit and both apps in parallel, coordinating through one project board."

## 2:35 – 2:45 · Close

**Picture:** the landing page; the planchette hero animation; the URL and GitHub link on screen.

**Voice:** "Planchette. Any phone. Any page. Scan to summon."

---

## Shots that must be in the video (rules + judging)

- [ ] The project **running** on its intended devices (laptop browser + phone browser) — rule
- [ ] Both Skeleton Crew apps working end to end
- [ ] A spec, a hook and a steering doc visible on screen — judges asked for Kiro to be "impossible to miss"
- [ ] Working demo within the first 10–15 seconds
- [ ] Under 3:00
