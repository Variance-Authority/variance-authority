import { expect, it } from 'vitest';
// Each project aliases this to a module of its own.
import { name } from '#own';
import { which } from '../src/which.js';

it('says which it is', () => {
  expect(which()).toBe(name);
});
