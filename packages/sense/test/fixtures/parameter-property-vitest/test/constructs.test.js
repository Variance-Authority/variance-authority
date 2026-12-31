import { expect, it } from 'vitest';
import { Failure, failureOf } from '../src/failure.ts';

it('constructs both classes', () => {
  expect(new Failure('a', 3).message).toBe('a:3');
  expect(new (failureOf('b'))().at).toBe('b');
});
