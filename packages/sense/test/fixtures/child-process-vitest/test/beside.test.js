import { expect, it } from 'vitest';
import { beside } from '../src/beside.mjs';

it('runs beside the program', () => {
  expect(beside()).toBe(1);
});
