// Room codes, the pair URL and the broker id. Pure: no DOM, no network.
// Spec: .kiro/specs/kit-protocol/. Rules: .kiro/steering/tech.md → Rooms and pairing.

/** No 0, O, 1 or I: they are too easy to confuse when typed from a screen. */
export const ROOM_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const ROOM_CODE_LENGTH = 5;

/** Uniform in [0, 1). Uses the platform's cryptographic source when there is one. */
function defaultRandom(): number {
  const c = globalThis.crypto;
  if (c && typeof c.getRandomValues === 'function') {
    // 2^32 is a multiple of 32, so mapping this to a character has no modulo bias.
    return c.getRandomValues(new Uint32Array(1))[0]! / 2 ** 32;
  }
  return Math.random();
}

/**
 * Make a room code. `random` returns a number in [0, 1); anything else (below 0,
 * 1 or above, NaN) is pulled into range, so the result is always a valid code.
 */
export function newRoomCode(random: () => number = defaultRandom): string {
  let code = '';
  for (let i = 0; i < ROOM_CODE_LENGTH; i++) {
    const r = random();
    const index = Number.isNaN(r) ? 0 : Math.min(ROOM_ALPHABET.length - 1, Math.max(0, Math.floor(r * ROOM_ALPHABET.length)));
    code += ROOM_ALPHABET.charAt(index);
  }
  return code;
}

export function isRoomCode(value: unknown): value is string {
  if (typeof value !== 'string' || value.length !== ROOM_CODE_LENGTH) return false;
  for (const ch of value) if (!ROOM_ALPHABET.includes(ch)) return false;
  return true;
}

/**
 * Clean up what a person typed: trim, upper-case a-z. Returns the room code, or
 * null if it is not one. Look-alikes are not mapped (O is not 0, I is not 1);
 * they are rejected so the person checks the letters under the QR code.
 */
export function normaliseRoomCode(input: string): string | null {
  // Not toUpperCase(): it maps "ß" to "SS" and "ſ" to "S", which would accept input that is not a code.
  const code = input.trim().replace(/[a-z]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 32));
  return isRoomCode(code) ? code : null;
}

function assertRoomCode(code: string): void {
  if (!isRoomCode(code)) throw new RangeError('[planchette] not a room code');
}

/** The address the QR code points at: `{origin}/kit/pad/?r=CODE`. Throws RangeError for a non-code. */
export function pairUrl(origin: string, code: string): string {
  assertRoomCode(code);
  return `${origin.replace(/\/+$/, '')}/kit/pad/?r=${code}`;
}

/**
 * The id the screen registers with the PeerJS broker. The `v1` is fixed here and not
 * taken from PROTOCOL_VERSION, so a future protocol bump shows up as `wrong-version`
 * instead of the two sides never finding each other. Throws RangeError for a non-code.
 */
export function peerId(code: string): string {
  assertRoomCode(code);
  return `planchette-v1-${code}`;
}
