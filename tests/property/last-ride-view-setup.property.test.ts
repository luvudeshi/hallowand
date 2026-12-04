// The first minute of Last Ride (issue #57): the setup layer over the screens.
// Property 27 of .kiro/specs/last-ride-view/. Pure: no DOM.

import { describe, expect, it } from 'vitest';
import * as fc from 'fast-check';
import { CONTROLLERS, NO_SETUP, controllerOf, goHint, goLabel, howLines, reduceSetup } from '../../apps/last-ride/src/view/setup';
import type { Controller, Setup, SetupAction } from '../../apps/last-ride/src/view/setup';

const RUNS = { numRuns: 300 };

const controller = fc.constantFrom<Controller>(...CONTROLLERS);
const padKind = fc.constantFrom<'phone' | 'virtual'>('phone', 'virtual');

const action: fc.Arbitrary<SetupAction> = fc.oneof(
  fc.record({ type: fc.constant('open' as const), paired: fc.option(controller, { nil: null }) }),
  fc.constant<SetupAction>({ type: 'open' }),
  fc.constant<SetupAction>({ type: 'change' }),
  fc.constant<SetupAction>({ type: 'keys' }),
  fc.record({ type: fc.constant('pad' as const), kind: padKind }),
  fc.constant<SetupAction>({ type: 'lost' }),
  fc.constant<SetupAction>({ type: 'failed' }),
  fc.constant<SetupAction>({ type: 'go' }),
);

function run(actions: readonly SetupAction[], from: Setup = NO_SETUP): Setup {
  return actions.reduce(reduceSetup, from);
}

describe('Last Ride view, first minute: Property 27, the setup layer', () => {
  it('is always one of three steps and always names a controller', () => {
    fc.assert(
      fc.property(fc.array(action, { maxLength: 40 }), (actions) => {
        let setup = NO_SETUP;
        for (const next of actions) {
          setup = reduceSetup(setup, next);
          expect(['none', 'choose', 'howto']).toContain(setup.step);
          expect(CONTROLLERS).toContain(setup.controller);
        }
      }),
      RUNS,
    );
  });

  it('closes on go from anywhere, and keeps the controller', () => {
    fc.assert(
      fc.property(fc.array(action, { maxLength: 40 }), (actions) => {
        const before = run(actions);
        const after = reduceSetup(before, { type: 'go' });
        expect(after.step).toBe('none');
        expect(after.controller).toBe(before.controller);
      }),
      RUNS,
    );
  });

  it('reaches the race in three presses by keyboard and by ghost phone, whatever came before', () => {
    fc.assert(
      fc.property(fc.array(action, { maxLength: 40 }), (actions) => {
        // Back at a closed layer with no pad, as on the title or an end screen.
        const closed = reduceSetup(run(actions), { type: 'go' });

        const keys = run([{ type: 'open' }, { type: 'keys' }], closed);
        expect(keys).toEqual({ step: 'howto', controller: 'keys' });
        expect(reduceSetup(keys, { type: 'go' }).step).toBe('none');

        const ghost = run([{ type: 'open' }, { type: 'pad', kind: 'virtual' }], closed);
        expect(ghost).toEqual({ step: 'howto', controller: 'ghost' });
        expect(reduceSetup(ghost, { type: 'go' }).step).toBe('none');
      }),
      RUNS,
    );
  });

  it('shows the how-to card for the pad that connects while a choice or a card is up, and never over a race', () => {
    fc.assert(
      fc.property(fc.array(action, { maxLength: 40 }), padKind, (actions, kind) => {
        const before = run(actions);
        const after = reduceSetup(before, { type: 'pad', kind });
        expect(after.controller).toBe(controllerOf(kind));
        expect(after.step).toBe(before.step === 'none' ? 'none' : 'howto');
      }),
      RUNS,
    );
  });

  it('goes straight to the how-to card when a pad is already paired', () => {
    fc.assert(
      fc.property(fc.array(action, { maxLength: 40 }), controller, (actions, paired) => {
        expect(reduceSetup(run(actions), { type: 'open', paired })).toEqual({ step: 'howto', controller: paired });
      }),
      RUNS,
    );
  });

  it('has three lines at most for every controller, and a label and a hint for its button', () => {
    fc.assert(
      fc.property(controller, fc.boolean(), (which, paused) => {
        const lines = howLines(which);
        expect(lines.length).toBeGreaterThan(0);
        expect(lines.length).toBeLessThanOrEqual(3);
        expect(goLabel(paused).length).toBeGreaterThan(0);
        expect(goHint(which, paused)).toMatch(/^Or /);
      }),
      RUNS,
    );
  });
});
