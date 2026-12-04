# Last Ride audio: requirements

## Introduction

Last Ride is a three-lap Halloween kart race. Its sound effects are already made in code by
`apps/last-ride/src/audio/synth.ts`. This spec adds two things the owner asked for: spooky music in the
background, and a ghost noise when the player's kart touches a rival kart (issue #62).

Every sound is made with Web Audio oscillators and noise. There are no recordings and no audio files, and
the tune is our own. This keeps the contest rule on unlicensed music. The tone follows
`.kiro/steering/design.md`: a candle-lit seance table, not a plastic Halloween shop. Slow, low, eerie and
quiet, never a jingle.

The work stays inside `apps/last-ride/src/audio/`. The view (`apps/last-ride/src/view/app.ts`) is being
changed by other builders, so the music must work through the present `Synth` interface with no new call
from the view: `wake()`, `setMuted()`, `engine()` and `play()`.

Words used below:

- **the synth**: an object made by `createSynth()`.
- **the music**: the background loop and its stingers.
- **the wail**: the ghost noise played for a `bump` event.
- **the title**: any time the race is not running (title screen, countdown, pause, end screens).
- **the race**: the time when `engine()` is called with `on` true.
- **the last lap**: after a `lap` event with `lap` 3 or more, until the next countdown or end.

## Requirements

### 1. The music loop

**User story:** As a player, I want quiet, eerie music under the race, so that the haunted road feels alive.

1.1 THE music SHALL be a loop of at least 16 bars, made of two sections that differ (a theme and a variation).
1.2 EVERY pitched note of the loop SHALL be in the chosen scale (D minor, with the raised seventh C sharp allowed) and SHALL lie between 30 Hz and 2000 Hz.
1.3 THE loop SHALL have these layers: a low drone, a music box pattern, an organ chord pad, a soft bass pulse, a thin theremin-like lead, and a tick layer.
1.4 THE music SHALL be our own: every note is written in a table in our code, not taken from a known melody.

### 2. Following the race

**User story:** As a player, I want the music to change with the race, so that the title is calm and the race has drive.

2.1 WHEN `wake()` is first called THE synth SHALL start the music in the title state, from the first phrase that has the lead, so the hook is heard within about 3 seconds.
2.2 WHILE in the title state THE music SHALL play only the drone, the music box and a quiet lead.
2.3 WHEN `engine()` is called with `on` true, or a `go` event is played, THE music SHALL move to the race state, which adds the organ and the pulse and lifts the lead. WHEN a `go` event is played THE music SHALL jump to the start of the lead phrase.
2.4 WHEN a `lap` event with `lap` 3 or more is played during the race THE music SHALL move to the last-lap state, which adds the tick layer and lifts the other layers a little.
2.5 WHEN a `countdown` event is played THE music SHALL return to the title state and forget the last lap.
2.6 WHEN a `finish` event is played THE music SHALL play a short resolving phrase, then return to the title state.
2.7 WHEN a `gameover` event is played THE music SHALL play a short falling phrase, then return to the title state.
2.8 WHILE `engine()` has been called with `on` false for more than 1.5 seconds during the race (a pause) THE music SHALL return to the title state.

### 3. Timing

**User story:** As a player, I want steady music, so that it does not stutter when the frame rate drops.

3.1 THE music SHALL schedule its notes ahead on the audio clock with one look-ahead timer, never with one timer per note.
3.2 FOR any run of look-ahead windows THE scheduled steps SHALL be in order, with no step missed and none played twice, across window edges and across the loop point.
3.3 IF the scheduler falls behind (a hidden tab, a long frame) THEN THE music SHALL skip the late steps rather than play them in a burst.

### 4. Levels

**User story:** As a player, I want the music under the effects, so that the engine, boost and hit sounds still read.

4.1 EVERY layer level, in every state, SHALL be within 0..1.
4.2 THE worst-case sum of all music voices at the music output SHALL stay under the music ceiling, which is under the master level.
4.3 THE master output SHALL pass through a gentle compressor so the summed sound does not clip.
4.4 WHEN a `hit`, `bump` or `boost` sound plays THE music SHALL dip briefly under it.

### 5. The ghost wail

**User story:** As a player, I want a ghostly "oooh" when I knock into another kart, so that a bump feels like a haunting, not a crash.

5.1 WHEN a `bump` event is played THE synth SHALL play the wail: two or three detuned voices through formant band-pass filters, with a rising then falling pitch glide, vibrato and a breathy noise layer, lasting 0.6 to 0.9 seconds.
5.2 FOR any random seed THE wail's parameters SHALL stay within their stated ranges.
5.3 IF a `bump` comes less than the gap time after the last wail THEN THE synth SHALL NOT start another wail.
5.4 THE `hit` sound (a hazard) SHALL stay as it is, a low falling thud, so it is clearly different from the wail.

### 6. Care

**User story:** As a player, I want the sound to behave, so that it never breaks or annoys.

6.1 THE synth SHALL create no audio objects before `wake()`.
6.2 IF Web Audio is missing or throws THEN THE synth and the music SHALL quietly do nothing.
6.3 WHEN `setMuted(true)` is called THE music SHALL fall silent with the effects, and the stored mute choice SHALL still be read at start.
6.4 WHEN the page is hidden THE music SHALL fade out and its scheduler SHALL stop; WHEN the page is shown again THE music SHALL come back.
6.5 WHERE `createSynth()` is called more than once on a page THE page SHALL play one copy of the music only.
6.6 ANY new method added to `Synth` SHALL be optional for the caller; the view needs no change.
