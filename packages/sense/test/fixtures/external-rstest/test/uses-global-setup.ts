import { readFileSync } from 'node:fs';
import { expect, it } from '@rstest/core';
import { decide } from '../src/decide';

it('reads the setup value and takes the beta path itself', () => {
  const marker = process.env['FIXTURE_GLOBAL_SETUP_MARK'];
  if (marker === undefined) throw new Error('FIXTURE_GLOBAL_SETUP_MARK is required');
  expect(readFileSync(marker, 'utf8')).toBe('A');
  expect(decide('beta')).toBe('B');
});
