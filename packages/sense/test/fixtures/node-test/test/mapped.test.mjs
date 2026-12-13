import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import test from 'node:test';
import { pathToFileURL } from 'node:url';

const { mappedLabel } = await import(pathToFileURL(process.env.FIXTURE_MAPPED).href);

test('takes the mapped branch', async () => {
  assert.equal(mappedLabel(true), 'mapped');
  const source = process.env.FIXTURE_CHANGE_SOURCE;
  if (source !== undefined) {
    const original = await readFile(source, 'utf8');
    await writeFile(source, `export function unrelated() { return 'other'; }\n${original}`);
  }
  const map = process.env.FIXTURE_CHANGE_MAP;
  if (map !== undefined) {
    const { sourcesContent: _removed, ...metadata } = JSON.parse(await readFile(map, 'utf8'));
    if (process.env.FIXTURE_MAP_CHANGE === 'replace') metadata.sourcesContent = [await readFile(source, 'utf8')];
    await writeFile(map, JSON.stringify(metadata));
  }
});
