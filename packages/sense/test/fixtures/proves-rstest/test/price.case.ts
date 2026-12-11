import { expect, test } from '@rstest/core';
import { label, total } from '../src/price';

test('total adds the items', () => {
  expect(total([1, 2])).toBe(3);
});

test('label runs', () => {
  label(5);
});
