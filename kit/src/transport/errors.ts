// Typed errors for transports. `host()` and `join()` reject with these so the
// screen side can choose between a new room code, "no table by that name" and a retry.

export type TransportErrorCode =
  /** host: the room id is taken. The caller picks a new room code. */
  | 'unavailable-id'
  /** join: nobody hosts that room. */
  | 'peer-unavailable'
  /** The setup server (broker) cannot be reached. */
  | 'broker-unreachable'
  /** join: no answer in time. */
  | 'timeout'
  /** The browser lacks BroadcastChannel or WebRTC. */
  | 'unsupported'
  /** The transport object was closed while a call was waiting. */
  | 'closed'
  /** Anything else. */
  | 'failed';

export class TransportError extends Error {
  readonly code: TransportErrorCode;

  constructor(code: TransportErrorCode, message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = 'TransportError';
    this.code = code;
  }
}

const MESSAGES: Record<TransportErrorCode, string> = {
  'unavailable-id': 'That room code is already in use.',
  'peer-unavailable': 'Nobody is hosting that room.',
  'broker-unreachable': 'The setup server could not be reached.',
  timeout: 'Nobody answered in time.',
  unsupported: 'This browser cannot make that kind of connection.',
  closed: 'The transport was closed.',
  failed: 'The connection could not be made.',
};

/** Builds a TransportError with the standard one-sentence message for its code. */
export function transportError(code: TransportErrorCode, cause?: unknown): TransportError {
  return new TransportError(code, MESSAGES[code], cause === undefined ? undefined : { cause });
}

/** Maps a PeerJS error type string to a code. Total: unknown strings give 'failed'. */
export function peerErrorCode(type: string): TransportErrorCode {
  switch (type) {
    case 'unavailable-id':
      return 'unavailable-id';
    case 'peer-unavailable':
      return 'peer-unavailable';
    case 'network':
    case 'server-error':
    case 'socket-error':
    case 'socket-closed':
    case 'disconnected':
    case 'ssl-unavailable':
      return 'broker-unreachable';
    case 'browser-incompatible':
      return 'unsupported';
    default:
      return 'failed';
  }
}
