# Design: kit-protocol

Implements `requirements.md` in this folder. Two files, no dependencies beyond the type-only import of `kit/src/types.ts`.

```
kit/src/protocol.ts   messages, encode, decode, acceptMotion
kit/src/room.ts       room codes, pair URL, broker id
```

Neither file is exported from `kit/src/index.ts` yet (requirement 8.2).

## Wire format

Every message is one JSON object. `k` is the kind. Only `hello` and `welcome` carry the version `v` (they open the conversation, so a mismatch is found once, at the start). Payload fields are named as in `PadEvents` where they overlap.

| Kind | Direction | Fields besides `k` |
|---|---|---|
| `hello` | phone → screen | `v: 1`, `caps: { vibrate: boolean, motion: boolean }` |
| `motion` | phone → screen | `frame: MotionFrame` (sent unreliable) |
| `zone` | phone → screen | `id: string`, `phase: 'down' \| 'up' \| 'tap'`, `t: number` |
| `pong` | phone → screen | `t: number` |
| `welcome` | screen → phone | `v: 1`, `app: string`, `layout: PadLayout` |
| `layout` | screen → phone | `layout: PadLayout` |
| `display` | screen → phone | `patch: DisplayPatch` |
| `vibrate` | screen → phone | `pattern: number \| number[]` |
| `ping` | screen → phone | `t: number` |
| `bye` | screen → phone | `reason?: string` |

`hello` carries no app name: the phone page does not know which app it will serve until `welcome` arrives. The name shown on the phone travels in `welcome.app`.

## Interfaces (`kit/src/protocol.ts`)

```ts
import type { DisplayPatch, MotionFrame, PadLayout } from './types';

export const PROTOCOL_VERSION = 1;
export const NO_SEQ = -1;

export interface PhoneCaps { vibrate: boolean; motion: boolean }

export interface HelloMessage   { k: 'hello';   v: typeof PROTOCOL_VERSION; caps: PhoneCaps }
export interface MotionMessage  { k: 'motion';  frame: MotionFrame }
export interface ZoneMessage    { k: 'zone';    id: string; phase: 'down' | 'up' | 'tap'; t: number }
export interface PongMessage    { k: 'pong';    t: number }

export interface WelcomeMessage { k: 'welcome'; v: typeof PROTOCOL_VERSION; app: string; layout: PadLayout }
export interface LayoutMessage  { k: 'layout';  layout: PadLayout }
export interface DisplayMessage { k: 'display'; patch: DisplayPatch }
export interface VibrateMessage { k: 'vibrate'; pattern: number | number[] }
export interface PingMessage    { k: 'ping';    t: number }
export interface ByeMessage     { k: 'bye';     reason?: string }

export type PhoneMessage  = HelloMessage | MotionMessage | ZoneMessage | PongMessage;
export type ScreenMessage = WelcomeMessage | LayoutMessage | DisplayMessage | VibrateMessage | PingMessage | ByeMessage;
export type Message = PhoneMessage | ScreenMessage;

export type MessageKind = Message['k'];
export const MESSAGE_KINDS: readonly MessageKind[];

export type DecodeReason = 'not-json' | 'not-object' | 'unknown-kind' | 'wrong-version' | 'malformed';
export type DecodeResult =
  | { ok: true; msg: Message }
  | { ok: false; reason: DecodeReason; detail?: string };

export function encode(msg: Message): string;
export function decode(text: string): DecodeResult;

export function acceptMotion(lastSeq: number, frame: MotionFrame): { accept: boolean; lastSeq: number };
```

`DecodeResult.reason` is a short code rather than prose so callers can switch on it. `detail` is for logs (`[planchette]` warnings) and names the offending field, for example `frame.up`. The shape `{ ok, msg } | { ok, reason }` from `tech.md` is kept; `detail` is an optional extra.

### decode, step by step

1. If `text` is not a string, return `not-json`.
2. `JSON.parse` inside `try`; failure returns `not-json`.
3. If the value is `null`, an array or not an object, return `not-object`.
4. Look up `k` in `MESSAGE_KINDS`; if absent, return `unknown-kind`.
5. For `hello` and `welcome`: if `v` is a number and differs from `PROTOCOL_VERSION`, return `wrong-version`. A missing or non-numeric `v` falls through to step 6 and is `malformed`.
6. Read the fields of that kind with small readers (`str`, `finite`, `bool`, `oneOf`, `obj`, `arr`). A reader that fails throws an internal `Malformed` error carrying the field path; `decode` catches it and returns `malformed` with `detail`. The `Malformed` error never leaves the module.
7. Build the result from the fields read, never by copying the parsed object, so unknown fields are dropped (3.8).

`decode` wraps steps 4 to 7 in a final `try`/`catch` that maps any unexpected exception to `malformed`. This is a backstop for requirement 3.2, not a code path expected to run.

A `display` patch is rebuilt with `Object.fromEntries`, which defines own properties and so cannot trigger the `__proto__` setter (3.9). Values must be strings or finite numbers.

JSON cannot carry `NaN`, `Infinity` or `-0`, but a text such as `1e999` parses to `Infinity`. Every numeric reader rejects non-finite values (3.7). `-0` is encoded as `0` by `JSON.stringify`; the round-trip property therefore generates messages without `-0` (4.1).

### acceptMotion

```ts
export function acceptMotion(lastSeq, frame) {
  return frame.seq > lastSeq ? { accept: true, lastSeq: frame.seq } : { accept: false, lastSeq };
}
```

Written with `>` so `NaN` is rejected without a special case (5.4). The receiver starts with `NO_SEQ` and **must reset to `NO_SEQ` when a new `hello` arrives**: a phone that reconnects restarts `seq` at 0 and would otherwise be ignored until it passed the old value. This is a note for the screen-side issue; the function itself is stateless.

## Interfaces (`kit/src/room.ts`)

```ts
export const ROOM_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const ROOM_CODE_LENGTH = 5;

export function newRoomCode(random?: () => number): string;
export function isRoomCode(value: unknown): value is string;
export function normaliseRoomCode(input: string): string | null;
export function pairUrl(origin: string, code: string): string;
export function peerId(code: string): string;
```

- `newRoomCode`: for each of 5 positions, `index = clamp(floor(random() * 32), 0, 31)`, with `NaN` mapped to 0. The default `random` reads one `Uint32Array(1)` from `globalThis.crypto.getRandomValues` and divides by 2^32 (32 divides 2^32, so no modulo bias). If `globalThis.crypto` is absent it uses `Math.random`. A room code is the only secret between a stranger and the screen, so the default should not be guessable from earlier output.
- `normaliseRoomCode`: `input.trim()`, then replace `a-z` with the upper-case letter by character code, not `toUpperCase()`, because `toUpperCase()` maps `ß` to `SS` and `ſ` to `S` (6.8). Then `isRoomCode` decides. No look-alike mapping: `O` and `I` are simply not in the alphabet, and the user is told by the UI to check the five letters (6.7).
- `pairUrl`: strips trailing `/` from `origin`, returns `${origin}/kit/pad/?r=${code}`. Throws `RangeError` for a non-code so a user string never reaches a URL (7.3). The alphabet needs no URL encoding.
- `peerId`: `planchette-v1-${code}`. The `v1` is a fixed part of the broker id, not derived from `PROTOCOL_VERSION`, so that a future protocol bump is reported as `wrong-version` instead of the two sides silently never meeting.

## Correctness properties

Each property is a fast-check test with at least 200 runs, in `tests/property/protocol.property.test.ts`, with a comment naming the property and requirement. Generators produce valid `Message` values with finite numbers (no `-0`), `seq` a non-negative integer, and layouts built from the contract's unions.

**Property 1: Round trip.** For every valid message `m`, `decode(encode(m))` is `{ ok: true, msg }` with `msg` deeply equal to `m`. Validates 4.1, 3.1, 2.1, 1.4 to 1.6.

**Property 2: decode never throws.** For every string `s`, `decode(s)` returns an object whose `ok` is a boolean and, when false, whose `reason` is one of the five codes. The same holds for `decode(JSON.stringify(v))` for arbitrary JSON values `v`, and for non-string inputs. Validates 3.2 to 3.5.

**Property 3: Unknown kinds are rejected.** For every object whose `k` is not in `MESSAGE_KINDS`, `decode(JSON.stringify(obj))` returns reason `unknown-kind`. Validates 3.5, 3.10.

**Property 4: Wrong versions are rejected.** For every `hello` or `welcome` message with `v` any finite number other than 1, `decode` returns reason `wrong-version`, even when other fields are also wrong. Validates 3.6, 3.10.

**Property 5: Truncation is detected.** For every valid message `m` and every strict prefix `p` of `encode(m)`, `decode(p)` is `{ ok: false, reason: 'not-json' }`. Validates 3.3.

**Property 6: Unknown fields are ignored.** For every valid message `m` and extra field name not used by `m`'s kind, adding that field to the encoded object does not change the decoded message. Validates 3.8.

**Property 7: Corrupted fields are malformed.** For every valid `motion` message and every one of its numeric frame fields, replacing the value with a string, `null` or `1e999` makes `decode` return `malformed`. Validates 3.7, 4.2.

**Property 8: Stale motion is dropped.** For every integer `lastSeq` and frame `f`, `acceptMotion(lastSeq, f).accept` is true if and only if `f.seq > lastSeq`; the returned `lastSeq` is `f.seq` when accepted and `lastSeq` otherwise. Folded over any sequence of frames, the accepted `seq` values are strictly increasing, and the final `lastSeq` is the maximum `seq` seen (or the start value). Validates 5.1, 5.2.

**Property 9: Room codes are well formed.** For every function `random` returning any double (including values below 0, at or above 1, and `NaN`), `newRoomCode(random)` has length 5 and every character is in `ROOM_ALPHABET`. Validates 6.2, 6.4.

**Property 10: `isRoomCode` matches its definition.** For every string `s`, `isRoomCode(s)` equals `/^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{5}$/.test(s)`; every `newRoomCode` result satisfies it. Validates 6.5, 6.1.

**Property 11: Normalising is safe and idempotent.** For every string `s`, `normaliseRoomCode(s)` is `null` or a room code; for every room code `c`, `normaliseRoomCode(c) === c`, and `normaliseRoomCode(' ' + c.toLowerCase() + '\n') === c`; for every string containing `0`, `O`, `1` or `I` after upper-casing, the result is `null`; and a non-null result only ever comes from ASCII input of the same length, including inputs built from `ß`, `ſ`, `ı` and `ﬁ`. Validates 6.6 to 6.8.

**Property 12: Pairing identifiers carry the code.** For every room code `c` and origin `o` of the form `https://host[:port]` with any number of trailing slashes, `new URL(pairUrl(o, c)).searchParams.get('r') === c`, the path is `/kit/pad/`, and `peerId(c)` ends with `-` plus `c`. For every string that is not a room code, both functions throw `RangeError`. Validates 7.1 to 7.3.

## Tests

- `tests/unit/protocol.test.ts`: one example per message kind (exact encoded text and decoded value), each rejection reason with a concrete input, the `__proto__` display key, `1e999`, `acceptMotion` start-up and reconnect cases.
- `tests/unit/room.test.ts`: fixed `random` sequences give known codes, the alphabet has 32 distinct characters and excludes `0 O 1 I`, normalisation examples (`' ab3de '`, `ß`), `pairUrl` and `peerId` exact strings, default `newRoomCode()` is a valid code.
- `tests/property/protocol.property.test.ts`: properties 1 to 12. The room properties live in the same file because it is the only property file this issue owns.
