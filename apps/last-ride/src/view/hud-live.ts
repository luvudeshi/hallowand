// What the page knows and the canvas HUD cannot see in a snapshot: whether a
// phone is driving, and which screen is up. overlays.ts writes it, draw-hud.ts
// reads it. One small shared record, so the game loop does not have to carry it.

import type { Screen } from './screens';

export interface HudLive {
  phone: boolean;
  screen: Screen;
}

export const hudLive: HudLive = { phone: false, screen: 'title' };
