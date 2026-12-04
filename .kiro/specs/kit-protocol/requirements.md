# Requirements: kit-protocol

The message layer every other part of the kit speaks, plus room codes and pairing identifiers. Pure TypeScript: no DOM, no network, no timers.

Sources: `tech.md` (Protocol, Rooms and pairing, Testing), `structure.md` (pure logic is separate from the DOM), `sensors.md` (`MotionFrame`, `up`), `AGENTS.md` §4 and §6.

Glossary
- **Message**: one JSON object with a string field `k` (kind).
- **Phone message**: `hello`, `motion`, `zone`, `pong`. **Screen message**: `welcome`, `layout`, `display`, `vibrate`, `ping`, `bye`.
- **Valid message**: a value of the `Message` type whose numbers are finite and whose `MotionFrame.seq` is a non-negative integer.
- **Room code**: a string of exactly 5 characters from `ABCDEFGHJKLMNPQRSTUVWXYZ23456789`.

## Requirement 1: Message vocabulary and version

**User story:** As a kit developer, I want one typed list of messages and one protocol version, so that the phone side and the screen side cannot drift apart.

1.1 THE protocol module SHALL export the constant `PROTOCOL_VERSION` with the value `1`.
1.2 THE protocol module SHALL define the phone-to-screen kinds `hello`, `motion`, `zone` and `pong`.
1.3 THE protocol module SHALL define the screen-to-phone kinds `welcome`, `layout`, `display`, `vibrate`, `ping` and `bye`.
1.4 A `hello` message SHALL carry the version `v` and the phone's capabilities `caps.vibrate` and `caps.motion`, both booleans.
1.5 A `welcome` message SHALL carry the version `v`, the app name `app` and a `PadLayout` in `layout`.
1.6 A `motion` message SHALL carry a `MotionFrame` in `frame`; a `zone` message SHALL carry `id`, `phase` (`down`, `up` or `tap`) and `t`; a `layout` message SHALL carry a `PadLayout`; a `display` message SHALL carry a `DisplayPatch` in `patch`; a `vibrate` message SHALL carry a `pattern` (a number or an array of numbers); `ping` and `pong` messages SHALL carry `t`; a `bye` message MAY carry a string `reason`.
1.7 THE protocol module SHALL reuse the payload types from `kit/src/types.ts` and SHALL NOT redefine them.

## Requirement 2: Encoding

**User story:** As a transport author, I want to turn a message into a string, so that I can hand it to any `Channel.send`.

2.1 WHEN `encode(msg)` is called with a message, THE protocol module SHALL return a JSON text of one object whose field `k` is the message kind.
2.2 THE protocol module SHALL NOT depend on any global other than `JSON`.

## Requirement 3: Decoding

**User story:** As a receiver of untrusted text, I want `decode` to classify anything it is given, so that a bad packet is a reason and never a crash.

3.1 WHEN `decode(text)` is called with the text of a valid message, THE protocol module SHALL return `{ ok: true, msg }`.
3.2 THE protocol module SHALL NOT throw from `decode` for any input, including values that are not strings.
3.3 IF the text is not valid JSON, THEN `decode` SHALL return `{ ok: false, reason: 'not-json' }`.
3.4 IF the JSON value is not a plain object (that is, it is `null`, an array, a string, a number or a boolean), THEN `decode` SHALL return reason `'not-object'`.
3.5 IF the field `k` is missing, is not a string, or is not one of the ten known kinds, THEN `decode` SHALL return reason `'unknown-kind'`.
3.6 IF a `hello` or `welcome` message has a numeric `v` other than `PROTOCOL_VERSION`, THEN `decode` SHALL return reason `'wrong-version'`.
3.7 IF a required field is missing, has the wrong type, is a number that is not finite, or holds a value outside its allowed set, THEN `decode` SHALL return reason `'malformed'` and a `detail` string naming the field.
3.8 WHEN a message carries fields that are not defined for its kind, THE `decode` function SHALL ignore them and return a message without them.
3.9 WHEN a `display` patch has a key such as `__proto__`, THE `decode` function SHALL keep it as an ordinary own property and SHALL NOT change the prototype of the result.
3.10 THE `decode` function SHALL check the kind before the version, and the version before the other fields, so that the reason is predictable.

## Requirement 4: Round trip

**User story:** As a kit developer, I want what one side sends to be exactly what the other side reads.

4.1 FOR every valid message `m`, `decode(encode(m))` SHALL return `{ ok: true, msg }` with `msg` deeply equal to `m`.
4.2 WHEN a `MotionFrame` is decoded, THE `decode` function SHALL require `seq` to be a non-negative safe integer and `up` to be an array of exactly three finite numbers.

## Requirement 5: Motion ordering

**User story:** As a screen, I want to ignore motion frames that arrive late or twice, because motion is sent unreliably and may be reordered.

5.1 WHEN `acceptMotion(lastSeq, frame)` is called, THE protocol module SHALL accept the frame only if `frame.seq` is greater than `lastSeq`.
5.2 WHEN a frame is accepted, THE protocol module SHALL return `frame.seq` as the new `lastSeq`; otherwise it SHALL return `lastSeq` unchanged.
5.3 THE protocol module SHALL export `NO_SEQ` with the value `-1`, to be used as the initial `lastSeq`, so that a first frame with `seq` 0 is accepted.
5.4 IF `frame.seq` is not a number that compares greater (for example `NaN`), THEN `acceptMotion` SHALL reject the frame.

## Requirement 6: Room codes

**User story:** As someone reading a code aloud or typing it on a phone, I want codes that cannot be confused, so that I enter the right table.

6.1 THE room module SHALL export `ROOM_ALPHABET` equal to `ABCDEFGHJKLMNPQRSTUVWXYZ23456789` and `ROOM_CODE_LENGTH` equal to `5`.
6.2 WHEN `newRoomCode(random)` is called, THE room module SHALL return a room code, choosing each character with one call to `random`.
6.3 WHEN `newRoomCode()` is called without `random`, THE room module SHALL draw from the platform's cryptographic random source when one exists, and from `Math.random` otherwise.
6.4 IF `random` returns a value outside 0 (inclusive) to 1 (exclusive), or `NaN`, THEN `newRoomCode` SHALL still return a room code.
6.5 THE `isRoomCode(value)` function SHALL return true if and only if `value` is a string of exactly 5 characters, each in `ROOM_ALPHABET`.
6.6 WHEN `normaliseRoomCode(input)` is called, THE room module SHALL trim surrounding whitespace, upper-case the ASCII letters `a` to `z`, and return the result if it is a room code, and `null` otherwise.
6.7 THE `normaliseRoomCode` function SHALL NOT replace look-alike characters: any input containing `0`, `O`, `1` or `I` SHALL return `null`.
6.8 THE `normaliseRoomCode` function SHALL NOT change the length of its input through case mapping (for example `ß`).

## Requirement 7: Pairing identifiers

**User story:** As the screen side, I want the pair URL and broker id derived in one place, so that the QR code and the broker agree.

7.1 WHEN `pairUrl(origin, code)` is called with a room code, THE room module SHALL return `{origin}/kit/pad/?r={code}`, with any trailing slashes removed from `origin`.
7.2 WHEN `peerId(code)` is called with a room code, THE room module SHALL return `planchette-v1-{code}`.
7.3 IF `code` passed to `pairUrl` or `peerId` is not a room code, THEN the function SHALL throw a `RangeError`, so that an unchecked string never reaches a URL or a broker id.

## Requirement 8: Packaging and quality

**User story:** As a teammate building the screen side, I want these modules importable and testable in Node, so that I can wire them in without surprises.

8.1 THE protocol module SHALL live in `kit/src/protocol.ts` and the room module in `kit/src/room.ts`.
8.2 THE modules SHALL NOT be exported from `kit/src/index.ts` in this issue; the screen-side issue wires them.
8.3 THE modules SHALL run in Node with no DOM, no network and no timers.
8.4 THE modules SHALL contain no `any`, no `@ts-ignore` and no console output.
8.5 THE modules SHALL NOT change `kit/src/types.ts`.
