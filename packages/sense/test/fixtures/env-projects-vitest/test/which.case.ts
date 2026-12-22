import { expect, it } from 'vitest';
import { which } from '../src/which.js';

it('says which it is', () => {
  expect(which()).toBe(process.env['WHICH']);
});
