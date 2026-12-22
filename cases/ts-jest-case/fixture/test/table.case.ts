import { expect, it } from '@jest/globals';
import { fields } from '../src/table';

it('reads the first field', () => {
  expect(fields()[0]).toBe('first');
});
