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

/** A test that spawns a script, which loads a file the test itself never enters. */
const SPAWNING: Files = {
  'src/rate.json': '1\n',
  'tools/print.ts': "import { other } from '../src/other';\nconsole.log(other(1));\n",
  'test/total.test.ts': `/// <depends path="../tools/print.ts" />\nimport { total } from '../src/total';\nimport { it } from 'vitest';\nit('totals', () => { total(1); });\n`,
};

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

describe('`variance select` over a source index that could not be updated', () => {
  it('runs every test when the change holds a file the record holds no measurement of', async () => {
    const { dir } = await changed({ 'src/rate.json': '2\n' });

    const said = await selectOutput({ cwd: dir, format: 'plain' });

    expect(said.out).toBe('');
    expect(said.err).toContain(`${STALE}, and the record holds no measurement of src/rate.json`);
  });

  it('skips by the record when it holds every changed file', async () => {
    const { dir } = await changed({ 'src/other.ts': OTHER.replace('price + 1', 'price + 2') });

    expect((await selectOutput({ cwd: dir, format: 'plain' })).out).toBe('test/total.test.ts\n');
  });

  it('runs a test that loaded a changed file, though the older graph lacks its import', async () => {
    const { dir } = await changed({ 'src/rate.ts': RATE.replace('1;', '2;') }, {
      start: { 'src/rate.ts': RATE },
      base: { 'src/total.ts': `import { rate } from './rate';\n${TOTAL.replace('0.9', 'rate')}` },
      entered: { 'src/rate.ts': { 'test/total.test.ts': [2, 4] } },
    });

    expect((await selectOutput({ cwd: dir, format: 'plain' })).out).toBe('test/other.test.ts\n');
  });

  it('runs every test when the change holds an unmeasured file another test declares', async () => {
    const { dir } = await changed({ 'src/rate.json': '2\n' }, { preconditions: { 'test/other.test.ts': ['src/rate.json'] } });

    const said = await selectOutput({ cwd: dir, format: 'plain' });

    expect(said.out).toBe('');
    expect(said.err).toContain(`${STALE}, and the record holds no measurement of src/rate.json`);
  });

  it('runs every test when a script a test declares loads the changed file, which only a graph says', async () => {
    const { dir } = await changed({ 'src/other.ts': OTHER.replace('price + 1', 'price + 2') }, { start: SPAWNING });

    const said = await selectOutput({ cwd: dir, format: 'plain' });

    expect(said.out).toBe('');
    expect(said.err).toContain(`${STALE}, and what a \`/// <depends>\` names loads src/other.ts`);
  });

  it.each(['file', 'symbol'])('runs every test of a suite that selects by the graph, at precision `%s`', async (precision) => {
    const config = { suites: { unit: { kind: 'unit', carry: 'share', precision } }, share: shareConfig(home()).share };
    const { dir } = await changed({ 'src/other.ts': OTHER.replace('price + 1', 'price + 2') }, {
      start: { 'src/rate.json': '1\n', 'variance.config.json': JSON.stringify(config) },
    });

    const said = await selectOutput({ cwd: dir, format: 'plain' });

    expect(said.out).toBe('');
    expect(said.err).toContain(`${STALE}, and the suite selects by the import graph`);
  });

  it('runs whole only the group whose own change holds such a file', () => {
    const placed = { diff: '', changed: ['src/other.ts'] };
    const changed = ['src/rate.json'];
    const stand = { commit: 'b'.repeat(40), tests: ['test/total.test.ts'], changed, whole: [] };
    const unplaced = { stand, diff: '', changed };

    const hits = unreadHits([placed, unplaced], new Map(), STALE, changed);

    expect([...hits]).toEqual([[unplaced, { kind: 'install', whole: `${STALE}, and the record holds no measurement of src/rate.json` }]]);
  });

  describe('with `--execution`', () => {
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

    it('runs every test when the change holds a file the journeys hold no measurement of', async () => {
      const { dir, base } = await changed({ 'src/rate.json': '2\n' });
      const execution = await journeys(dir);

      const said = await selectOutput({ cwd: dir, format: 'plain', execution, since: base });

      expect(said.out).toBe('');
      expect(said.err).toContain(`${STALE}, and the record holds no measurement of src/rate.json`);
    });

    it('runs a test whose journey entered a changed file, though the older graph lacks its import', async () => {
      const { dir, base } = await changed({ 'src/rate.ts': RATE.replace('1;', '2;') }, {
        start: { 'src/rate.ts': RATE },
        base: { 'src/total.ts': `import { rate } from './rate';\n${TOTAL.replace('0.9', 'rate')}` },
      });
      const execution = await journeys(dir, [['src/rate.ts', 1, 4, 2]]);

      const said = await selectOutput({ cwd: dir, format: 'plain', execution, since: base });

      expect(said.out).toBe('test/other.test.ts\n');
    });

    it('runs every test when a script a test declares loads the changed file', async () => {
      const { dir, base } = await changed({ 'src/other.ts': OTHER.replace('price + 1', 'price + 2') }, { start: SPAWNING });
      const execution = await journeys(dir);

      const said = await selectOutput({ cwd: dir, format: 'plain', execution, since: base });

      expect(said.out).toBe('');
      expect(said.err).toContain(`${STALE}, and what a \`/// <depends>\` names loads src/other.ts`);
    });

    it('skips by the journeys when they hold every changed file', async () => {
      const { dir, base } = await changed({ 'src/other.ts': OTHER.replace('price + 1', 'price + 2') });
      const execution = await journeys(dir);

      const said = await selectOutput({ cwd: dir, format: 'plain', execution, since: base });

      expect(said.out).toBe('test/total.test.ts\n');
    });
  });
});
