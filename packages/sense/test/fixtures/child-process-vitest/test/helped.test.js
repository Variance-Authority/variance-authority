import { expect, it } from 'vitest';
import { runProgram } from './helper.js';

it('starts the program through a helper', () => {
  expect(runProgram()).toBe(0);
});
