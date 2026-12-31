import { join } from 'node:path';
import { updateSourceIndex } from '@variance-authority/sense/published';
import { afterEach, expect, it, vi } from 'vitest';
import { cloneOf, git } from './mainline-fixture.js';
import { SUITE, commit, firstCheckout, publishRecord, sourceOf, testOf, testing } from './recorded-checkout.fixture.js';
import { selectSuite } from './select-command.js';

afterEach(() => {
  vi.unstubAllEnvs();
});

/** The parameter that takes the import, spelled like it and not. */
const handing: Record<string, string> = { handed: 'mine', renamed: 'held' };

/** The local that is read back from where the import was stored, spelled like it and not. */
const storing: Record<string, string> = { stored: 'mine', kept: 'held' };

/** Imports `mine`, reads it hands it to `name` or stores it on its last line, and has `main` edit the line inside `name`. */
const reader = (name: string, line: string) => [
  "import { mine } from './mine';",
  `export function ${name}(${handing[name] ?? ''}) {`,
  `  return ${line};`,
  '}',
  `export const other = () => ${name in handing ? `${name}(mine)` : name in storing ? '(ref.current = mine)' : 'mine'};`,
  '',
].join('\n');

const written = {
  /** Gives the import's name to a parameter that never holds the import. */
  shadowed: '[1].map((mine) => mine)[0]',
  /** Calls the import. */
  calling: '[1].map(() => mine())[0]',
  /** Call a parameter that `other` hands the import to. */
  handed: 'mine()',
  renamed: 'held()',
  /** Call what the file reads back from the place `other` stores the import in. */
  stored: '(() => { const mine = ref.current; return mine(); })()',
  kept: '(() => { const held = ref.current; return held(); })()',
};
const names = Object.keys(written) as (keyof typeof written)[];
const sources = (line: (name: keyof typeof written) => string) =>
  Object.fromEntries(names.map((name) => [`src/${name}.ts`, reader(name, line(name))]));

it('runs what the mainline made reach the change, by the import, a parameter handed it or a place it was stored in, and leaves the rest', async () => {
  const { home, origin, ci, first } = await firstCheckout({
    'src/mine.ts': sourceOf('mine', 0),
    ...sources(() => '0'),
    ...Object.fromEntries(names.map((name) => [testOf(name), testing(name)])),
  });
  await publishRecord(home, ci, first, Object.fromEntries(names.map((name) => [name, { [`src/${name}.ts`]: [name] }])));
  await commit(ci, 'main moves on', sources((name) => written[name]));
  await git(ci, 'push', '--quiet', 'origin', 'main');
  const root = await cloneOf(home, origin);
  await git(root, 'checkout', '--quiet', '-b', 'mine');
  await commit(root, 'mine', { 'src/mine.ts': sourceOf('mine', 1) });
  vi.stubEnv('VARIANCE_AUTHORITY_CACHE', join(home, 'asking-cache'));
  await updateSourceIndex(root);

  const { skip, reading } = await selectSuite({ root, ...SUITE });

  expect(names.filter((name) => !skip.has(testOf(name)))).toEqual(['calling', 'handed', 'renamed', 'stored', 'kept']);
  expect(reading.mainline).toEqual([testOf('shadowed')]);
});
