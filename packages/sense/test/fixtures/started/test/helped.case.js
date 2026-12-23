import { start } from './start.js';

test('starts a program through a helper', () => {
  if (!start('programs/helped.mjs')) throw new Error('the program failed');
}, 60_000);
