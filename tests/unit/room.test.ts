import { describe, expect, it } from 'vitest';
import {
  ROOM_ALPHABET,
  ROOM_CODE_LENGTH,
  isRoomCode,
  newRoomCode,
  normaliseRoomCode,
  pairUrl,
  peerId,
} from '../../kit/src/room';

const sequence = (...values: number[]) => {
  let i = 0;
  return () => values[i++ % values.length]!;
};

describe('room alphabet', () => {
  it('has 32 distinct characters and none of 0 O 1 I', () => {
    expect(ROOM_ALPHABET).toBe('ABCDEFGHJKLMNPQRSTUVWXYZ23456789');
    expect(new Set(ROOM_ALPHABET).size).toBe(32);
    for (const bad of '0O1I') expect(ROOM_ALPHABET).not.toContain(bad);
    expect(ROOM_CODE_LENGTH).toBe(5);
  });
});

describe('newRoomCode', () => {
  it('maps random values to characters, one call per character', () => {
    expect(newRoomCode(() => 0)).toBe('AAAAA');
    expect(newRoomCode(() => 0.999999)).toBe('99999');
    expect(newRoomCode(sequence(0, 1 / 32, 2 / 32, 3 / 32, 4 / 32))).toBe('ABCDE');
  });

  it('calls random exactly five times', () => {
    let calls = 0;
    newRoomCode(() => (calls++, 0.5));
    expect(calls).toBe(5);
  });

  it('pulls out-of-range and NaN values into range', () => {
    expect(newRoomCode(() => -3)).toBe('AAAAA');
    expect(newRoomCode(() => 1)).toBe('99999');
    expect(newRoomCode(() => 77)).toBe('99999');
    expect(newRoomCode(() => Infinity)).toBe('99999');
    expect(newRoomCode(() => -Infinity)).toBe('AAAAA');
    expect(newRoomCode(() => Number.NaN)).toBe('AAAAA');
  });

  it('makes a valid code with the default source, and not always the same one', () => {
    const codes = new Set(Array.from({ length: 20 }, () => newRoomCode()));
    for (const c of codes) expect(isRoomCode(c)).toBe(true);
    expect(codes.size).toBeGreaterThan(1);
  });

  it('falls back to Math.random when there is no crypto', () => {
    const original = Object.getOwnPropertyDescriptor(globalThis, 'crypto');
    Object.defineProperty(globalThis, 'crypto', { value: undefined, configurable: true });
    try {
      expect(isRoomCode(newRoomCode())).toBe(true);
    } finally {
      if (original) Object.defineProperty(globalThis, 'crypto', original);
    }
  });
});

describe('isRoomCode', () => {
  it('accepts five characters from the alphabet', () => {
    for (const c of ['ABCDE', '23456', 'ZZZZZ', '99999', 'A2B3C']) expect(isRoomCode(c)).toBe(true);
  });

  it('rejects wrong length, case, ambiguous characters and non-strings', () => {
    for (const c of ['', 'ABCD', 'ABCDEF', 'abcde', 'ABCD0', 'ABCDO', 'ABCD1', 'ABCDI', 'AB CD', 'ABCD\n', 'ÄBCDE', '😀😀😀😀😀']) {
      expect(isRoomCode(c), JSON.stringify(c)).toBe(false);
    }
    for (const v of [undefined, null, 12345, ['A', 'B', 'C', 'D', 'E'], {}]) expect(isRoomCode(v)).toBe(false);
  });
});

describe('normaliseRoomCode', () => {
  it('trims and upper-cases', () => {
    expect(normaliseRoomCode('ab3de')).toBe('AB3DE');
    expect(normaliseRoomCode('  ab3de \n')).toBe('AB3DE');
    expect(normaliseRoomCode('AB3DE')).toBe('AB3DE');
  });

  it('does not map look-alikes', () => {
    expect(normaliseRoomCode('ABCD0')).toBeNull();
    expect(normaliseRoomCode('abcdo')).toBeNull();
    expect(normaliseRoomCode('abcd1')).toBeNull();
    expect(normaliseRoomCode('abcdi')).toBeNull();
  });

  it('rejects wrong length and inner spaces', () => {
    expect(normaliseRoomCode('')).toBeNull();
    expect(normaliseRoomCode('abcd')).toBeNull();
    expect(normaliseRoomCode('abcdef')).toBeNull();
    expect(normaliseRoomCode('ab cde')).toBeNull();
    expect(normaliseRoomCode('ab-cde')).toBeNull();
  });

  it('does not let Unicode case mapping in', () => {
    expect(normaliseRoomCode('ßabc')).toBeNull(); // toUpperCase() would give "SSABC", a valid code
    expect(normaliseRoomCode('ſabcd')).toBeNull(); // long s upper-cases to "S"
    expect(normaliseRoomCode('ıabcd')).toBeNull(); // dotless i upper-cases to "I"
  });
});

describe('pairUrl and peerId', () => {
  it('builds the pair URL from tech.md', () => {
    expect(pairUrl('https://planchette.vercel.app', 'AB3DE')).toBe('https://planchette.vercel.app/kit/pad/?r=AB3DE');
    expect(pairUrl('https://192.168.1.4:5173', 'AB3DE')).toBe('https://192.168.1.4:5173/kit/pad/?r=AB3DE');
  });

  it('drops trailing slashes on the origin', () => {
    expect(pairUrl('https://x.test/', 'AB3DE')).toBe('https://x.test/kit/pad/?r=AB3DE');
    expect(pairUrl('https://x.test///', 'AB3DE')).toBe('https://x.test/kit/pad/?r=AB3DE');
  });

  it('builds the broker id', () => {
    expect(peerId('AB3DE')).toBe('planchette-v1-AB3DE');
  });

  it('throws RangeError for anything that is not a room code', () => {
    for (const bad of ['', 'abcde', 'ABCD0', 'ABCDEF', 'AB3DE&x=1', 'AB3DE#']) {
      expect(() => pairUrl('https://x.test', bad), bad).toThrow(RangeError);
      expect(() => peerId(bad), bad).toThrow(RangeError);
    }
  });
});
