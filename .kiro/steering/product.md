---
inclusion: always
---

# Product: Hallowand

Hallowand is a starter kit that turns **any phone into a motion controller for any web page**. A screen (laptop, TV, projector) shows a QR code; a phone scans it with its normal camera; the phone's browser becomes the controller. No app install, no account, no server of our own.

It is a Kiroween 2026 entry in the **Skeleton Crew** category: one lean skeleton (`/kit`) and two distinct applications built from it, each in its own folder.

## The two applications

| App | Folder | What it is | Gestures it shows |
|---|---|---|---|
| **Last Ride** | `apps/last-ride` | A Halloween kart race. You are a ghost in a coffin kart racing seven spooky rivals through graveyards and past a haunted mansion, holding the phone sideways like a steering wheel. Laps, a countdown, drift sparks, and a soul boost you fire by shaking the phone. | `tilt` (steer), `shake` (boost), hold zones (gas, brake), haptics, phone-as-dashboard (place, lap, speed, boost) |
| **Clicker** | `apps/clicker` | A presentation remote. Drop in a PDF; the phone is a laser pointer, slide clicker and speaker-notes screen. | `point`, tap zones, hold zones (spotlight, ink), phone-as-notes |

One is play, one is work. That contrast is the point: the same few lines of kit code power both.

## The Workshop

The kit is the main thing we are entering; the two apps are examples built with it. So the kit has its own tool, the **Workshop**, at `/kit/workshop/`. A developer picks the motions, buttons and read-outs a controller needs, tries it on a preview phone or a real one, watches the events their page would get, and copies the code. The Workshop runs the kit's real pad and screen code, so what it shows is what an app gets.

Two ways out of the Workshop:

- **Copy the code** into a page in this repo.
- **Download a starter page**: one HTML file that imports the kit from the hosted module (`/kit/hallowand.js`) and needs no build step.

Each example app links back to the Workshop, opened on that app's own controller (`?start=wheel`, `?start=remote`).

## Who it is for

- **Developers** who want phone motion input without writing sensor, pairing or networking code.
- **Presenters** who walk into a room with an unknown computer and no clicker.
- **Anyone with a phone and a screen** who wants to play a game without a controller.

## Principles (in priority order)

1. **Thirty seconds to working.** From opening the page to a moving pointer or a steering hearse must take one scan and one tap.
2. **Nothing leaves the room.** Motion data goes phone to screen directly. PDFs are rendered locally and never uploaded. No analytics, no accounts.
3. **Every app works with no phone.** A virtual phone (keyboard and mouse) must drive both apps so a judge at a desk can try everything.
4. **The kit stays small.** If an app needs something, ask whether it belongs in the kit for every app, or only in that app. Default: the app.
5. **Fail politely.** Every failure state says what happened and what to do next, in one sentence, with a little mischief (see `design.md`).

## Out of scope

- Native apps, app stores, accounts, our own backend.
- Controlling PowerPoint or Keynote directly. Clicker presents PDFs inside its own page.
- Measuring anything medical.
- More than one phone per screen (the protocol should not forbid it later, but v1 pairs one).
