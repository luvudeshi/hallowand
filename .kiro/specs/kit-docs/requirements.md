# Requirements: kit-docs

The developer guide `kit/README.md` and the test that stops it drifting from the API. Skeleton Crew is judged on whether the skeleton is lean enough to be clear, so this page is the first thing a developer reads. It documents the **contract** (`kit/src/types.ts`, `.kiro/steering/tech.md`, `.kiro/steering/sensors.md`), not the internals, because `connect()` is still being finished by issue #4.

Owned files: `kit/README.md`, `tests/unit/kit-readme.test.ts`, `.kiro/specs/kit-docs/**`.

## Glossary

- **Guide**: the file `kit/README.md`.
- **Quick-start block**: the first fenced `ts` code block after the heading `## Quick start` and before the next heading.
- **Exported name**: a name that an app can import from `planchette`, that is, from `kit/src/index.ts`, directly or through `export *`.
- **Reference tables**: the tables in the Guide that list types, events, `Pad` methods and `Tuning` values.

## Requirement 1: Quick start

**User story:** As a developer who has never seen the kit, I want a working example of about ten lines, so that I can see the whole API shape before reading anything else.

Acceptance criteria:

1. THE Guide SHALL contain the heading `## Quick start`, followed by exactly one fenced `ts` block before the next heading.
2. THE quick-start block SHALL have at most 15 lines that are neither blank nor comments.
3. THE quick-start block SHALL import only from `planchette`, and every name it imports SHALL be an exported name.
4. THE quick-start block SHALL call `connect()` with `app` and `layout`, subscribe with `pad.on` to each of `tilt`, `point`, `shake` and `zone`, and call `pad.display` and `pad.vibrate`.
5. THE quick-start block SHALL contain no `console` call, no `any` and no `@ts-ignore`.
6. WHEN the quick-start block is compiled with strict TypeScript against `kit/src/index.ts`, THE compiler SHALL report no error.
7. IF the Guide has no quick-start block, THEN THE test SHALL fail with a message that says so, and SHALL NOT pass vacuously.

## Requirement 2: Pitch and diagram

**User story:** As a judge or developer, I want to understand the idea and the moving parts in under a minute.

Acceptance criteria:

1. THE Guide SHALL start, after its title, with a pitch of one paragraph that says what the kit does and that it needs no app install, no account and no server of ours.
2. THE Guide SHALL contain one diagram, as a fenced `mermaid` block, that names the screen, the phone, the QR pairing, the WebRTC data channel and the recognisers on the screen side.
3. THE diagram SHALL show the phone sending motion frames and zone events to the screen, and the screen sending the layout, display values and vibrate requests to the phone.

## Requirement 3: Reference

**User story:** As a developer writing an app, I want to look up every type, event and tuning value in one place.

Acceptance criteria:

1. THE Guide SHALL mention, in a reference table or in the text, every interface and type alias exported by `kit/src/types.ts`, by exact name.
2. THE Guide SHALL list every key of `PadEvents` with its payload, every method of `Pad` with a one-line description, and every field of `ConnectOptions`, `PadLayout`, `ZoneSpec` and `DisplaySpec`.
3. THE Guide SHALL have a `Tuning` table with one row per key of `DEFAULT_TUNING`, and the default in each row SHALL equal the value in `DEFAULT_TUNING`.
4. WHEN a row of the `Tuning` table is read, it SHALL say in plain words what the value does and in which unit.
5. THE Guide SHALL state which gestures each `Tuning` value affects (`smoothing` affects `point`; `shakeThreshold` affects `shake`; the others as in `sensors.md`).
6. IF `kit/src/types.ts` gains an exported type or a `Tuning` key and the Guide does not mention it, THEN THE test SHALL fail and SHALL name what is missing.

## Requirement 4: How the phone reads motion

**User story:** As a developer who will tune or debug gestures, I want a short friendly account of how the phone's sensors become `tilt`, `point` and `shake`.

Acceptance criteria:

1. THE Guide SHALL summarise `.kiro/steering/sensors.md` in a section titled `How the phone reads motion`, and SHALL link to that file for the full text.
2. THE section SHALL say that iPhone needs one tap to allow motion, that Android does not, and that the kit feature-detects instead of sniffing the user agent.
3. THE section SHALL say that acceleration signs differ between iOS and Android, so orientation comes from `beta` and `gamma`, never from acceleration.
4. THE section SHALL say that `alpha` is relative and that everything is measured against a calibrated zero (`recenter()`).
5. THE section SHALL show the `up` vector formula exactly as it is written in `sensors.md`.
6. THE section SHALL give the tilt, point and shake rules in the same terms as `sensors.md`, in a form a reader can follow without the source.
7. IF the `up` formula line in `sensors.md` changes and the Guide still shows the old line, THEN THE test SHALL fail.

## Requirement 5: Testing your app

**User story:** As a developer without a phone at hand, I want to know three ways to run my app.

Acceptance criteria:

1. THE Guide SHALL have a section `Testing your app` that describes the virtual phone (the ghost phone offered by the pairing overlay), `loopbackTransport()` and `broadcastTransport()` with `?dev=tabs`.
2. THE section SHALL say that the virtual phone is controlled by keyboard and mouse and that it works for both example apps with no phone.
3. THE section SHALL say that `?dev=tabs` makes `connect()` use `broadcastTransport()` and shows a link that opens the pad page in a second tab.
4. THE section SHALL show how to pass `loopbackTransport()` to `connect()` through `options.transport` in a test, with a `kit/src/transport` import path that exists in this repository.
5. THE section SHALL say plainly that `loopbackTransport` and `broadcastTransport` are not exported from `planchette` (the public API is `connect` and the types), so tests import them from `kit/src/transport`.

## Requirement 6: Limits

**User story:** As a developer deciding whether the kit fits, I want an honest list of what it cannot do.

Acceptance criteria:

1. THE Guide SHALL have a section `Limits` that states, each in one sentence: one phone per screen; iOS has no vibration so `vibrate()` does nothing there; sensors need HTTPS; strict Wi-Fi (guest or client-isolation networks) can block WebRTC.
2. EACH limit SHALL say what the developer or user can do about it.

## Requirement 7: Worked examples

**User story:** As a developer, I want two real apps to copy from.

Acceptance criteria:

1. THE Guide SHALL link to `apps/last-ride` and `apps/clicker`, saying in one line which gestures and which kit features each one shows (as in `product.md`).
2. EVERY relative link in the Guide SHALL point at a file or folder that exists in the repository.

## Requirement 8: Style and rules

**User story:** As a maintainer, I want the Guide to follow the repository's voice and rules.

Acceptance criteria:

1. THE Guide SHALL be in English, use sentence-case headings, contain no emoji, and contain no secrets or keys.
2. THE Guide SHALL describe the API only as `tech.md` and `kit/src/types.ts` define it, and SHALL NOT describe an internal module of `kit/src/` other than as a pointer.
3. THE test file SHALL run in Node with no network and no DOM, SHALL name each property and the requirement it validates in a comment, and SHALL run each property for at least 200 cases.
4. THE issue SHALL change no file outside the owned files.
