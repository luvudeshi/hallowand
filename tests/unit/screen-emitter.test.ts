import { describe, expect, it } from 'vitest';
import { COPY, typedAddress } from '../../kit/src/screen/copy';
import { createEmitter } from '../../kit/src/screen/emitter';
import { GIVE_UP_MS, retryTimes, retryWait } from '../../kit/src/screen/reconnect';

describe('emitter', () => {
  it('calls handlers in the order they subscribed, with the payload', () => {
    const emitter = createEmitter();
    const seen: string[] = [];
    emitter.on('zone', (zone) => seen.push(`first ${zone.id}`));
    emitter.on('zone', (zone) => seen.push(`second ${zone.id}`));
    emitter.emit('zone', { id: 'gas', phase: 'down', t: 5 });
    expect(seen).toEqual(['first gas', 'second gas']);
  });

  it('keeps events apart', () => {
    const emitter = createEmitter();
    let shakes = 0;
    emitter.on('shake', () => shakes++);
    emitter.emit('status', 'connected');
    expect(shakes).toBe(0);
  });

  it('stops calling a handler once its unsubscribe ran, and unsubscribing twice is harmless', () => {
    const emitter = createEmitter();
    let calls = 0;
    const off = emitter.on('status', () => calls++);
    emitter.emit('status', 'connected');
    off();
    off();
    emitter.emit('status', 'reconnecting');
    expect(calls).toBe(1);
  });

  it('the same function subscribed twice is called twice, and each unsubscribe removes one', () => {
    const emitter = createEmitter();
    let calls = 0;
    const handler = (): void => {
      calls++;
    };
    const offA = emitter.on('status', handler);
    emitter.on('status', handler);
    emitter.emit('status', 'connected');
    expect(calls).toBe(2);
    offA();
    emitter.emit('status', 'connected');
    expect(calls).toBe(3);
  });

  it('a handler removed during an emit is not called in that emit', () => {
    const emitter = createEmitter();
    const seen: string[] = [];
    let offSecond: () => void = () => {};
    emitter.on('status', () => {
      seen.push('first');
      offSecond();
    });
    offSecond = emitter.on('status', () => seen.push('second'));
    emitter.emit('status', 'connected');
    expect(seen).toEqual(['first']);
  });

  it('a handler added during an emit waits for the next emit', () => {
    const emitter = createEmitter();
    const seen: string[] = [];
    emitter.on('status', () => {
      seen.push('first');
      emitter.on('status', () => seen.push('late'));
    });
    emitter.emit('status', 'connected');
    expect(seen).toEqual(['first']);
  });

  it('a handler that throws costs one warning and the others still run', () => {
    const warnings: string[] = [];
    const emitter = createEmitter((line) => warnings.push(line));
    let reached = false;
    emitter.on('shake', () => {
      throw new Error('boom');
    });
    emitter.on('shake', () => {
      reached = true;
    });
    emitter.emit('shake', { strength: 1, t: 0 });
    expect(reached).toBe(true);
    expect(warnings).toEqual(['[planchette] a "shake" handler threw']);
  });

  it('after seal() nothing is called and nothing can subscribe', () => {
    const emitter = createEmitter();
    let calls = 0;
    emitter.on('status', () => calls++);
    emitter.seal();
    emitter.on('status', () => calls++);
    emitter.emit('status', 'closed');
    expect(calls).toBe(0);
  });
});

describe('retry schedule', () => {
  it('waits 1 s, 2 s, 4 s, then 4 s again', () => {
    expect([0, 1, 2, 3, 9].map(retryWait)).toEqual([1000, 2000, 4000, 4000, 4000]);
  });

  it('gives a wait for any number', () => {
    expect(retryWait(-3)).toBe(1000);
    expect(retryWait(Number.NaN)).toBe(4000);
    expect(retryWait(1.9)).toBe(2000);
  });

  it('tries at 1 s, 3 s, 7 s, then every 4 s until 20 s', () => {
    expect(retryTimes()).toEqual([1000, 3000, 7000, 11000, 15000, 19000]);
    expect(GIVE_UP_MS).toBe(20000);
  });
});

describe('copy', () => {
  it('uses the voice table word for word', () => {
    expect(COPY.scan).toBe('Scan to summon your phone.');
    expect(COPY.ghostButton).toBe('No phone? Borrow a ghost one.');
    expect(COPY.connected).toBe('It moves.');
    expect(COPY.dropped).toBe('The spirits wandered off. Hold on — calling them back.');
    expect(COPY.gaveUp).toBe('No answer from the other side. Scan again, or use the virtual phone.');
  });

  it('shows the address to type without the scheme', () => {
    expect(typedAddress('https://planchette.example')).toBe('planchette.example/kit/pad/');
  });
});
