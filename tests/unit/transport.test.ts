import { describe, expect, it } from 'vitest';
import { TransportError, peerErrorCode, transportError } from '../../kit/src/transport/errors';

describe('transport errors', () => {
  // Requirement 5.1, 5.3
  it('carries a code, a one-sentence message and the cause', () => {
    const cause = new Error('socket');
    const err = transportError('broker-unreachable', cause);
    expect(err).toBeInstanceOf(TransportError);
    expect(err).toBeInstanceOf(Error);
    expect(err.code).toBe('broker-unreachable');
    expect(err.message).toMatch(/^[A-Z].*\.$/);
    expect(err.cause).toBe(cause);
  });

  it('has no cause property when none is given', () => {
    expect(transportError('timeout').cause).toBeUndefined();
  });

  // Requirement 5.2
  it.each([
    ['unavailable-id', 'unavailable-id'],
    ['peer-unavailable', 'peer-unavailable'],
    ['network', 'broker-unreachable'],
    ['server-error', 'broker-unreachable'],
    ['socket-error', 'broker-unreachable'],
    ['socket-closed', 'broker-unreachable'],
    ['disconnected', 'broker-unreachable'],
    ['ssl-unavailable', 'broker-unreachable'],
    ['browser-incompatible', 'unsupported'],
    ['invalid-id', 'failed'],
    ['invalid-key', 'failed'],
    ['webrtc', 'failed'],
    ['something-new', 'failed'],
    ['', 'failed'],
  ])('maps PeerJS error %j to %s', (type, code) => {
    expect(peerErrorCode(type)).toBe(code);
  });
});
