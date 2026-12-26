import { rm, writeFile } from 'node:fs/promises';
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

/** `src/other.ts` importing the locked package since before the index was built. */
const USING: Files = { ...lockfile('1.0.0'), 'src/other.ts': `import 'left';\n${OTHER}` };
const TRACED = `${STALE}, so the changed install's reach could not be established, so only the tests the older index reaches were selected for it`;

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
  it('selects no test for a changed file neither the record nor the graph can place, and names it', async () => {
    const { dir } = await changed({ 'src/rate.json': '2\n' });

    const said = await selectOutput({ cwd: dir, format: 'plain' });

    expect(said.out).toBe('test/other.test.ts\ntest/total.test.ts\n');
    expect(said.err).toContain(`${STALE}, and the record holds no measurement of src/rate.json`);
  });

  it('skips by the record when it holds every changed file', async () => {
    const { dir } = await changed({ 'src/other.ts': OTHER.replace('price + 1', 'price + 2') });

    expect((await selectOutput({ cwd: dir, format: 'plain' })).out).toBe('test/total.test.ts\n');
  });

  it('answers by imports only the group whose own install moved', () => {
    const stand = (commit: string) => ({ commit: commit.repeat(40), tests: ['test/total.test.ts'], changed: [], whole: [] });
    const still = { stand: stand('a'), diff: '', changed: [] };
    const moved = { stand: stand('b'), diff: '', changed: ['package-lock.json'] };

    const hits = unreadHits([still, moved], new Map([[moved.stand, { packages: ['left'], moved: [] }]]), STALE);

    expect([...hits]).toEqual([[moved, { kind: 'install', whole: `${STALE}, so the changed install's reach could not be established`, older: true }]]);
  });

  it('runs the test the older graph reaches from a moved package, and says a newer import is not seen', async () => {
    const { dir } = await changed(lockfile('2.0.0'), USING);

    const said = await selectOutput({ cwd: dir, format: 'plain' });

    expect(said.out).toBe('test/total.test.ts\n');
    expect(said.err).toContain(TRACED);
  });

  it('runs it with no record too', async () => {
    const { dir, base } = await changed(lockfile('2.0.0'), USING);
    await rm(join(dir, 'node_modules'), { recursive: true, force: true });
    vi.stubEnv('VARIANCE_AUTHORITY_CACHE', join(dir, '..', 'empty'));

    const said = await selectOutput({ cwd: dir, format: 'plain', since: base });

    expect(said.out).toBe('test/total.test.ts\n');
    expect(said.err).toContain(TRACED);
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

    it('selects no test for a changed file neither the journeys nor the graph can place, and names it', async () => {
      const { dir, base } = await changed({ 'src/rate.json': '2\n' });
      const execution = await journeys(dir);

      const said = await selectOutput({ cwd: dir, format: 'plain', execution, since: base });

      expect(said.out).toBe('test/other.test.ts\ntest/total.test.ts\n');
      expect(said.err).toContain(`${STALE}, and the record holds no measurement of src/rate.json`);
    });

    it('selects by the graph it has when a package moved', async () => {
      const { dir, base } = await changed(lockfile('2.0.0'), lockfile('1.0.0'));
      const execution = await journeys(dir);

      const said = await selectOutput({ cwd: dir, format: 'plain', execution, since: base });

      expect(said.out).toBe('test/other.test.ts\ntest/total.test.ts\n');
      expect(said.err).toContain(`${STALE}, so the changed install's reach could not be established`);
    });

    it('selects the test the older graph reaches from a moved package', async () => {
      const { dir, base } = await changed(lockfile('2.0.0'), USING);
      const execution = await journeys(dir);

      const said = await selectOutput({ cwd: dir, format: 'plain', execution, since: base });

      expect(said.out).toBe('test/total.test.ts\n');
      expect(said.err).toContain(TRACED);
    });

    it('skips by the journeys when they hold every changed file', async () => {
      const { dir, base } = await changed({ 'src/other.ts': OTHER.replace('price + 1', 'price + 2') });
      const execution = await journeys(dir);

      const said = await selectOutput({ cwd: dir, format: 'plain', execution, since: base });

      expect(said.out).toBe('test/total.test.ts\n');
    });
  });
});
