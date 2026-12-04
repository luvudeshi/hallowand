// Adaptive quality. Pure. The world measures its own frame time and, if the
// machine cannot hold the pace, gives up the costly things one at a time:
// bloom first, then shadow detail, then pixels. It never climbs back up.

export interface Quality {
  level: number; // 0 full, 1 no bloom, 2 smaller shadow map, 3 fewer pixels
  elapsed: number; // seconds measured in this window
  frames: number; // frames measured in this window
  warm: number; // frames still to skip (shaders compile in the first ones)
  settled: boolean; // true once a window has passed, or nothing is left to drop
}

export const MAX_LEVEL = 3;
export const WINDOW_SECONDS = 2;
export const BUDGET_SECONDS = 0.02; // 20 ms a frame
export const WARM_FRAMES = 20;
export const MAX_PIXEL_RATIO = 2;

export function startQuality(): Quality {
  return { level: 0, elapsed: 0, frames: 0, warm: WARM_FRAMES, settled: false };
}

/** Feed one frame time in. Returns the same object when nothing changed. */
export function stepQuality(q: Quality, frameSeconds: number): Quality {
  if (q.settled) return q;
  // A frame of a quarter second or more is a hidden tab or a stall, not the pace of the machine.
  if (!Number.isFinite(frameSeconds) || frameSeconds <= 0 || frameSeconds >= 0.25) return q;
  if (q.warm > 0) return { ...q, warm: q.warm - 1 };
  const elapsed = q.elapsed + frameSeconds;
  const frames = q.frames + 1;
  if (elapsed < WINDOW_SECONDS) return { ...q, elapsed, frames };
  if (elapsed / frames <= BUDGET_SECONDS) return { ...q, elapsed, frames, settled: true };
  if (q.level >= MAX_LEVEL) return { ...q, elapsed, frames, settled: true };
  return { level: q.level + 1, elapsed: 0, frames: 0, warm: 5, settled: false };
}

export interface QualitySettings {
  bloom: boolean;
  shadowSize: number;
  pixelRatio: number;
}

export function settingsOf(level: number, devicePixelRatio: number): QualitySettings {
  const l = Number.isFinite(level) ? level : 0;
  const ratio = Number.isFinite(devicePixelRatio) ? Math.max(0.5, Math.min(MAX_PIXEL_RATIO, devicePixelRatio)) : 1;
  return {
    bloom: l < 1,
    shadowSize: l < 2 ? 2048 : 1024,
    pixelRatio: l < 3 ? ratio : Math.min(1, ratio),
  };
}
