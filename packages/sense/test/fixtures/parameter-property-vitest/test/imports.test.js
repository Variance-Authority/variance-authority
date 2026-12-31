import { expect, it } from 'vitest';
import { failureOf, isFailure } from '../src/failure.ts';

it('constructs neither class', () => {
  expect(isFailure('a')).toBe(false);
  expect(failureOf('a')).toBeTypeOf('function');
});
