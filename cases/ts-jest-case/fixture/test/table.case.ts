import { expect, it } from '@jest/globals';
import { fields, sized, twice } from '../src/table';

it('reads the first field', () => {
  expect(fields()[0]).toBe('first');
});

it('reads a pair by position', () => {
  const [some, word]: readonly [boolean, 'many'] = sized(1);
  expect(some).toBe(true);
  expect(word).toBe('many');
});

it('doubles a count', () => {
  expect(twice(2)).toBe(4);
});
