import { start } from './start.js';

// The runner may call the recorder's own hook first, which writes the file's journal.
afterAll(() => {
  if (!start('programs/afterwards.mjs')) throw new Error('the program failed');
}, 60_000);

test('passes before its last hook starts a program', () => {});
