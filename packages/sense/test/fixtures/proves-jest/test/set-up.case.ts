import { setUp } from '../src/set-up';

declare const STRICT: boolean;

// Broken, it keeps the second project's copy of the test from starting.
if (STRICT && !setUp()) throw new Error('not set up');

it('sets up', () => {
  setUp();
});
