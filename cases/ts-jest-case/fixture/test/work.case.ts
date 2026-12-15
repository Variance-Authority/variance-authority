import { expect, it } from '@jest/globals';
import { label, parse } from '../src/work';

it('refuses a word', () => {
  expect(() => parse('word')).toThrow('not a number');
});

it('labels', () => {
  expect(label(' ada ')).toBe('ADA');
});
