import { describe, expect, it } from 'vitest';
import { NARROW_MAX_H, stageFit } from '../../kit/src/workshop/stage';

// The stage follows the phone on narrow screens. Spec: .kiro/specs/kit-workshop/ (requirement 12.6).

// The drawn phone with its bezel, in CSS px, as page.ts sizes it.
const LANDSCAPE = { w: 744, h: 364 };
const PORTRAIT = { w: 384, h: 744 };

describe('stageFit', () => {
  it('on a wide screen fits the box on both sides and leaves the height to the CSS', () => {
    expect(stageFit({ width: 400, height: 500 }, LANDSCAPE.w, LANDSCAPE.h, 14, false)).toEqual({ fit: (400 * 0.92) / 744, height: null });
    expect(stageFit({ width: 900, height: 300 }, PORTRAIT.w, PORTRAIT.h, 0, false)).toEqual({ fit: (300 * 0.98) / 744, height: null });
  });

  it('at 390 px makes the stage as tall as the turned phone, not 480 px', () => {
    const { fit, height } = stageFit({ width: 340, height: NARROW_MAX_H }, LANDSCAPE.w, LANDSCAPE.h, 14, true);
    expect(fit).toBeCloseTo((340 * 0.92) / 744, 6);
    // The turned phone is about 533 px tall before it is scaled.
    expect(height).toBe(Math.ceil(((744 * Math.sin((14 * Math.PI) / 180) + 364 * Math.cos((14 * Math.PI) / 180)) * fit) / 0.92));
    expect(height).toBeLessThan(260);
  });

  it('never makes the stage taller than before, and keeps the whole phone in it', () => {
    for (const width of [300, 340, 600, 1000]) {
      for (const [phone, turn] of [[LANDSCAPE, 14], [LANDSCAPE, 0], [PORTRAIT, 0], [PORTRAIT, 14]] as const) {
        const { fit, height } = stageFit({ width, height: 999 }, phone.w, phone.h, turn, true);
        expect(height).not.toBeNull();
        expect(height ?? 0).toBeLessThanOrEqual(NARROW_MAX_H);
        expect(phone.h * fit).toBeLessThanOrEqual(height ?? 0);
        expect(phone.w * fit).toBeLessThanOrEqual(width);
      }
    }
  });
});
