/** @rstest-environment jsdom */
import { readFileSync } from 'node:fs';

it('reads the same setup value in the DOM environment', () => {
  const marker = process.env['FIXTURE_GLOBAL_SETUP_MARK'];
  if (marker === undefined) throw new Error('FIXTURE_GLOBAL_SETUP_MARK is required');
  expect(document.body).toBeDefined();
  expect(readFileSync(marker, 'utf8')).toBe('A');
});
