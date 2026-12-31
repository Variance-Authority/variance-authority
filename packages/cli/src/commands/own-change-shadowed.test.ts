import { join } from 'node:path';
import { updateSourceIndex } from '@variance-authority/sense/published';
import { afterEach, expect, it, vi } from 'vitest';
import { cloneOf, git } from './mainline-fixture.js';
import { SUITE, commit, firstCheckout, publishRecord, sourceOf, testOf, testing } from './recorded-checkout.fixture.js';
import { selectSuite } from './select-command.js';

afterEach(() => {
  vi.unstubAllEnvs();
});

/** Imports `mine`, and on the line `main` edits gives the name to a parameter, or calls the import. */
const reader = (name: string, line: string) =>
  `import { mine } from './mine';\nexport function ${name}() {\n  return ${line};\n}\nexport const other = () => mine();\n`;

it('leaves a test to the mainline where the line the mainline wrote only gives an import\'s name to a parameter', async () => {
  const { home, origin, ci, first } = await firstCheckout({
    'src/mine.ts': sourceOf('mine', 0),
    'src/shadowed.ts': reader('shadowed', '0'),
    'src/calling.ts': reader('calling', '0'),
    [testOf('shadowed')]: testing('shadowed'),
    [testOf('calling')]: testing('calling'),
  });
  await publishRecord(home, ci, first, {
    shadowed: { 'src/shadowed.ts': ['shadowed'] },
    calling: { 'src/calling.ts': ['calling'] },
  });
  await commit(ci, 'main moves on', {
    'src/shadowed.ts': reader('shadowed', '[1].map((mine) => mine)[0]'),
    'src/calling.ts': reader('calling', '[1].map(() => mine())[0]'),
  });
  await git(ci, 'push', '--quiet', 'origin', 'main');
  const root = await cloneOf(home, origin);
  await git(root, 'checkout', '--quiet', '-b', 'mine');
  await commit(root, 'mine', { 'src/mine.ts': sourceOf('mine', 1) });
  vi.stubEnv('VARIANCE_AUTHORITY_CACHE', join(home, 'asking-cache'));
  await updateSourceIndex(root);

  const { skip, reading } = await selectSuite({ root, ...SUITE });

  expect(['shadowed', 'calling'].filter((name) => !skip.has(testOf(name)))).toEqual(['calling']);
  expect(reading.mainline).toEqual([testOf('shadowed')]);
});
