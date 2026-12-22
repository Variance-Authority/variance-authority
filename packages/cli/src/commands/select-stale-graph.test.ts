import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { encodeExecutionIndex } from '@variance-authority/sense/execution';
import { indexOutput } from './index-command.js';
import { git, shareConfig } from './mainline-fixture.js';
import { selectOutput } from './select-command.js';
import { unreadHits } from './select-groups.js';
import { OTHER, TOTAL, queued, scratch, type Files, type Queue, type Queued } from './select-tested.fixture.js';

/**
 * `variance select` over a source index that holds an older commit and could
 * not be brought up to the checkout.
 *
 * `src/total.ts` starts importing `src/rate.json` after the index was built,
 * and the record is made after that. No run measures a JSON file, so only that
 * import says which test a change to it reaches, and the old graph lacks it.
 * Nor can the record vouch for a measured file: a script a test spawns may have
 * started loading it since.
 */

const STALE = 'the source index at /cache/index could not be updated to the checkout: EACCES';
vi.mock('./source-graph.js', async (original) => ({
  ...await original<typeof import('./source-graph.js')>(),
  indexUpToCheckout: async () => STALE,
}));

const home = scratch();

const IMPORTING = `import rate from './rate.json';\n${TOTAL}`;

/** A value at the top level, which no function's lines hold: the reading asks the graph who reads it. */
const RATE = 'export const rate = 1;\nexport function base(): number {\n  return 2;\n}\n';

/** `src/total.ts` imports `src/rate.ts` past the index, and its test entered a function there. */
const LOADED: Partial<Queue> = {
  start: { 'src/rate.ts': RATE, 'src/rate.json': '1\n' },
  base: { 'src/total.ts': `import { rate } from './rate';\n${TOTAL.replace('0.9', 'rate')}` },
  entered: { 'src/rate.ts': { 'test/total.test.ts': [2, 4] } },
};

/** A test spawns a script, which starts loading `src/other.ts` past the index; no record names what it loads. */
const SPAWNING: Partial<Queue> = {
  start: {
    'tools/print.ts': 'console.log(1);\n',
    'test/total.test.ts': `/// <depends path="../tools/print.ts" />\nimport { total } from '../src/total';\nimport { it } from 'vitest';\nit('totals', () => { total(1); });\n`,
  },
  base: { 'tools/print.ts': "import { other } from '../src/other';\nconsole.log(other(1));\n" },
};

const UNKNOWN = `${STALE}, so the reach of the change could not be established`;
const EDITED: Files = { 'src/other.ts': OTHER.replace('price + 1', 'price + 2') };

/** A checkout holding `change` past the record, and the graph of the commit before the import. */
async function changed(change: Files, over: Partial<Queue> = {}): Promise<Queued> {
  const queue = await queued(home(), {
    start: { 'src/rate.json': '1\n' },
    base: { 'src/total.ts': IMPORTING },
    recordAt: 'base',
    prs: [change],
    ...over,
  });
  await git(queue.dir, 'checkout', '--quiet', queue.fork);
  process.chdir(queue.dir);
  await indexOutput({ cwd: queue.dir });
  await git(queue.dir, 'checkout', '--quiet', '-');
  return queue;
}

/** The journeys of a whole run, kept outside the checkout: each test entered its own module's function. */
async function journeys(dir: string, more: readonly (readonly [file: string, test: number, endLine: number, startLine: number])[] = []): Promise<string> {
  const file = join(dir, '..', 'journeys.bin');
  const block = { path: '', startLine: 1, source: true };
  const module = (file: string, test: number, endLine: number, startLine = 1) => ({
    file,
    blocks: [
      { ...block, kind: 'module' as const, name: '', endLine, crossings: [{ test, distance: 0 }] },
      { ...block, kind: 'function' as const, name: 'body', path: 'body', startLine, endLine, crossings: [{ test, distance: 0 }] },
    ],
  });
  await writeFile(file, encodeExecutionIndex({
    tests: ['other', 'total'].map((name) => ({ id: `test/${name}.test.ts > ${name}s`, file: `test/${name}.test.ts`, name: `${name}s` })),
    modules: [module('src/other.ts', 0, 3), ...more.map((one) => module(...one)), module('src/total.ts', 1, 4)],
  }));
  return file;
}

describe('`variance select` over a source index that could not be updated', () => {
  describe.each(['the record', '`--execution`'])('read from %s', (from) => {
    const select = async (change: Files, over: Partial<Queue> = {}, local = false) => {
      const { dir, base } = await changed(change, over);
      const journey = from === 'the record' ? {} : { execution: await journeys(dir, over === LOADED ? [['src/rate.ts', 1, 4, 2]] : []), since: base };
      return await selectOutput({ cwd: dir, format: 'plain', ...journey, ...(local ? { local } : {}) });
    };

    it.each<[string, Files, Partial<Queue>]>([
      ['a file no test was measured in', { 'src/rate.json': '2\n' }, {}],
      ['a file a script a test declares started loading', EDITED, SPAWNING],
      ['a file every test was measured against', EDITED, {}],
    ])('runs every test when the change holds %s', async (_, change, over) => {
      const said = await select(change, over);

      expect(said.out).toBe('');
      expect(said.err).toContain(UNKNOWN);
    });

    it('keeps under `--local` the tests that entered the change, though the older graph lacks their import', async () => {
      const change = { 'src/rate.ts': RATE.replace('return 2', 'return 3'), 'src/rate.json': '2\n' };

      expect((await select(change, LOADED, true)).out).toBe('test/other.test.ts\n');
    });

    it('keeps under `--local` the tests that loaded a changed value', async () => {
      expect((await select({ 'src/rate.ts': RATE.replace('1;', '2;') }, LOADED, true)).out).toBe('test/other.test.ts\n');
    });

    it('keeps under `--local` the tests the older graph does reach, and skips the rest', async () => {
      const over = { start: { 'src/rate.json': '1\n', 'src/total.ts': IMPORTING }, base: { 'README.md': 'later\n' } };

      expect((await select({ 'src/rate.json': '2\n' }, over, true)).out).toBe('test/other.test.ts\n');
    });
  });

  it.each(['file', 'symbol'])('answers `--local` by the record too in a suite at precision `%s`', async (precision) => {
    const config = JSON.stringify({ suites: { unit: { kind: 'unit', carry: 'share', precision } }, share: shareConfig(home()).share });
    const { dir } = await changed({ 'src/rate.ts': RATE.replace('return 2', 'return 3') }, { ...LOADED, start: { ...LOADED.start, 'variance.config.json': config } });

    expect((await selectOutput({ cwd: dir, format: 'plain', local: true })).out).toBe('test/other.test.ts\n');
  });

  it('runs whole only the groups that hold a change', () => {
    const still = { diff: '', changed: [] };
    const stand = { commit: 'b'.repeat(40), tests: ['test/total.test.ts'], changed: ['src/other.ts'], whole: [] };
    const moved = { stand, diff: '', changed: ['src/other.ts'] };

    expect([...unreadHits([still, moved], new Map(), STALE)]).toEqual([[moved, { kind: 'install', whole: UNKNOWN }]]);
  });
});
