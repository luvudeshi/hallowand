// Transports for the Planchette kit. Wiring into kit/src/index.ts belongs to the
// screen-side issue; apps never import from here directly.

export { TransportError, peerErrorCode, transportError } from './errors';
export type { TransportErrorCode } from './errors';
export { loopbackPair, loopbackTransport } from './loopback';
export type { LoopbackTransport } from './loopback';
