// How big the drawn phone is, and on narrow screens how tall its stage is. Pure: no DOM.
// Spec: .kiro/specs/kit-workshop/ (requirement 12.6).

export interface StageFit {
  /** The phone's scale. */
  fit: number;
  /** The stage height in px on a narrow screen, or null to leave it to the CSS. */
  height: number | null;
}

/** The stage on a narrow screen is never taller than this. Matches .ws-stage in workshop.css. */
export const NARROW_MAX_H = 480;

/**
 * Scale the phone (`w` by `h` px) to fit the stage box. `turnDeg` is how far it may turn,
 * 0 when it does not tilt. On a wide screen the box sets both sides. On a narrow screen only
 * the width does, and the stage takes the height of the turned phone, up to NARROW_MAX_H.
 */
export function stageFit(box: { width: number; height: number }, w: number, h: number, turnDeg: number, narrow: boolean): StageFit {
  // Leave room for the turn: a turned phone reaches further than a straight one.
  const room = turnDeg > 0 ? 0.92 : 0.98;
  const clamp = (fit: number): number => Math.max(0.2, Math.min(1.2, fit));
  if (!narrow) return { fit: clamp(Math.min((box.width * room) / w, (box.height * room) / h)), height: null };
  const rad = (turnDeg * Math.PI) / 180;
  // The height the phone takes when turned all the way.
  const turnedH = w * Math.sin(rad) + h * Math.cos(rad);
  const fit = clamp(Math.min((box.width * room) / w, (NARROW_MAX_H * room) / turnedH));
  return { fit, height: Math.min(NARROW_MAX_H, Math.ceil((turnedH * fit) / room)) };
}
