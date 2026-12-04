/**
 * iOS asks for motion access, and only from a user gesture. Android has no such call.
 * Detect by feature, never by user agent (sensors.md, rule 1).
 */

export type PermissionResult = 'granted' | 'denied';

interface PermissionApi {
  requestPermission?: () => Promise<string>;
}

/** The part of `window` we look at. Pass a fake in tests. */
export interface PermissionEnv {
  DeviceOrientationEvent?: PermissionApi;
  DeviceMotionEvent?: PermissionApi;
}

function calls(env: PermissionEnv): Array<() => Promise<string>> {
  const out: Array<() => Promise<string>> = [];
  for (const api of [env.DeviceOrientationEvent, env.DeviceMotionEvent]) {
    if (api !== undefined && typeof api.requestPermission === 'function') {
      out.push(() => api.requestPermission!());
    }
  }
  return out;
}

const globalEnv = (): PermissionEnv => globalThis as unknown as PermissionEnv;

/** True on browsers (iOS) where motion needs a permission tap. */
export function needsPermission(env: PermissionEnv = globalEnv()): boolean {
  return calls(env).length > 0;
}

/**
 * Ask for motion access. Call it straight from a tap handler. Every request is started
 * before any is awaited, because iOS only honours the call while the tap is still "fresh".
 * Never rejects: a refusal, an error, or a call outside a gesture all give 'denied'.
 */
export function requestPermission(env: PermissionEnv = globalEnv()): Promise<PermissionResult> {
  const attempts = calls(env).map((ask) => {
    try {
      return ask().catch(() => 'denied');
    } catch {
      return Promise.resolve('denied'); // threw synchronously
    }
  });
  return Promise.all(attempts).then((answers) => (answers.every((a) => a === 'granted') ? 'granted' : 'denied'));
}
