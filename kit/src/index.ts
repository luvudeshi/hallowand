// Public entry point of the Planchette kit. Apps import only from 'planchette'.
// `connect` is implemented by the "Kit: screen side" issue; until then it rejects
// so apps can be written and type-checked against the contract.

import type { ConnectOptions, Pad } from './types';

export * from './types';

export function connect(_options: ConnectOptions): Promise<Pad> {
  return Promise.reject(new Error('[planchette] connect() is not implemented yet'));
}
