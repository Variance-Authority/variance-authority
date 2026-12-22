import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { encodeExecutionIndex } from '@variance-authority/sense/execution';
import { indexOutput } from './index-command.js';
import { git } from './mainline-fixture.js';
import { selectOutput } from './select-command.js';
import { unreadHits } from './select-groups.js';
import { OTHER, TOTAL, queued, scratch, type Files, type Queued } from './select-tested.fixture.js';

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

/** A lockfile holding one package at `version`. */
const lockfile = (version: string): Files => ({
  'package-lock.json': `${JSON.stringify({ name: 'app', lockfileVersion: 3, packages: { '': { name: 'app', dependencies: { left: '*' } }, 'node_modules/left': { version } } })}\n`,
});

/** A checkout holding `change` past the record, and the graph of the commit before the import. */
async function changed(change: Files, start: Files = {}): Promise<Queued> {
  const queue = await queued(home(), {
    start: { 'src/rate.json': '1\n', ...start },
    base: { 'src/total.ts': IMPORTING },
    recordAt: 'base',
    prs: [change],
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

  it('leaves `--local` to the importers it reads, whatever the record holds', async () => {
    const { dir } = await changed({ 'src/rate.json': '2\n' });

    const said = await selectOutput({ cwd: dir, format: 'plain', local: true });

    expect(said.out).toBe('test/other.test.ts\ntest/total.test.ts\n');
    expect(said.err).not.toContain(STALE);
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
    async function journeys(dir: string): Promise<string> {
      const file = join(dir, '..', 'journeys.bin');
      const block = { path: '', startLine: 1, source: true };
      const module = (file: string, test: number, endLine: number) => ({
        file,
        blocks: [
          { ...block, kind: 'module' as const, name: '', endLine, crossings: [{ test, distance: 0 }] },
          { ...block, kind: 'function' as const, name: 'body', path: 'body', endLine, crossings: [{ test, distance: 0 }] },
        ],
      });
      await writeFile(file, encodeExecutionIndex({
        tests: ['other', 'total'].map((name) => ({ id: `test/${name}.test.ts > ${name}s`, file: `test/${name}.test.ts`, name: `${name}s` })),
        modules: [module('src/other.ts', 0, 3), module('src/total.ts', 1, 4)],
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

    it('runs every test when a package moved, whose importers only the graph names', async () => {
      const { dir, base } = await changed(lockfile('2.0.0'), lockfile('1.0.0'));
      const execution = await journeys(dir);

      const said = await selectOutput({ cwd: dir, format: 'plain', execution, since: base });

      expect(said.out).toBe('');
      expect(said.err).toContain(`${STALE}, so the changed install's reach could not be established`);
    });

    it('leaves `--local` to the importers it reads, whatever the journeys hold', async () => {
      const { dir, base } = await changed({ 'src/rate.json': '2\n' });
      const execution = await journeys(dir);

      const said = await selectOutput({ cwd: dir, format: 'plain', execution, since: base, local: true });

      expect(said.out).toBe('test/other.test.ts\ntest/total.test.ts\n');
      expect(said.err).not.toContain(STALE);
    });

    it('skips by the journeys when they hold every changed file', async () => {
      const { dir, base } = await changed({ 'src/other.ts': OTHER.replace('price + 1', 'price + 2') });
      const execution = await journeys(dir);

      const said = await selectOutput({ cwd: dir, format: 'plain', execution, since: base });

      expect(said.out).toBe('test/total.test.ts\n');
    });
  });
});
