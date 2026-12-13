import assert from 'node:assert/strict';
import test from 'node:test';
import { pathToFileURL } from 'node:url';

const { mappedLabel } = await import(pathToFileURL(process.env.FIXTURE_MAPPED).href);

test('takes the mapped branch', () => {
  assert.equal(mappedLabel(true), 'mapped');
});
