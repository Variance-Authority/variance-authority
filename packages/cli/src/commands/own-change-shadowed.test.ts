import { join } from 'node:path';
import { updateSourceIndex } from '@variance-authority/sense/published';
import { afterEach, expect, it, vi } from 'vitest';
import { cloneOf, git } from './mainline-fixture.js';
import { SUITE, commit, firstCheckout, publishRecord, sourceOf, testOf, testing } from './recorded-checkout.fixture.js';
import { selectSuite } from './select-command.js';

afterEach(() => {
  vi.unstubAllEnvs();
});

/** What `main` writes inside a function, its parameter, and how the file may put the import there under its own name. */
const written: Record<string, readonly [line: string, takes: string, puts: string]> = {
  /** Uses nothing that may hold the import. */
  apart: ['2', '', 'export const other = () => mine;'],
  calling: ['mine()', '', ''],
  handed: ['mine()', 'mine', 'export const other = () => handed(mine);'],
  returned: ['mine()', 'mine', 'export const getMine = () => mine;'],
  stored: ['(() => { const mine = ref.current; return mine(); })()', '', 'export const other = () => (ref.current = mine);'],
  filled: ['(() => { const { mine } = registry; return mine(); })()', '', 'const registry = {};\nexport const fill = () => { registry.mine = mine; };'],
};
const names = Object.keys(written);
const sources = (line: (name: string) => string) => Object.fromEntries(names.map((name) => [`src/${name}.ts`, [
  "import { mine } from './mine';",
  `export function ${name}(${written[name]![1]}) {`,
  `  return ${line(name)};`,
  '}',
  written[name]![2],
  '',
].join('\n')]));

it('runs what the mainline made reach the change under the name of its import, a parameter or a local included', async () => {
  const { home, origin, ci, first } = await firstCheckout({
    'src/mine.ts': sourceOf('mine', 0),
    ...sources(() => '0'),
    ...Object.fromEntries(names.map((name) => [testOf(name), testing(name)])),
  });
  await publishRecord(home, ci, first, Object.fromEntries(names.map((name) => [name, { [`src/${name}.ts`]: [name] }])));
  await commit(ci, 'main moves on', sources((name) => written[name]![0]));
  await git(ci, 'push', '--quiet', 'origin', 'main');
  const root = await cloneOf(home, origin);
  await git(root, 'checkout', '--quiet', '-b', 'mine');
  await commit(root, 'mine', { 'src/mine.ts': sourceOf('mine', 1) });
  vi.stubEnv('VARIANCE_AUTHORITY_CACHE', join(home, 'asking-cache'));
  await updateSourceIndex(root);

  const { skip, reading } = await selectSuite({ root, ...SUITE });

  expect(names.filter((name) => !skip.has(testOf(name)))).toEqual(['calling', 'handed', 'returned', 'stored', 'filled']);
  expect(reading.mainline).toEqual([testOf('apart')]);
});
