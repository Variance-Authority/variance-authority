import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import filter from './jest-filter.cjs';
import { placingSequencer, type PlacingOptions } from './jest-placing.js';
import { selectedHops, selectingFilter } from './jest-selection.js';
import Sequencer from './jest-sequencer.cjs';

const root = resolve('/checkout');
/** A directory that resolves the Jest this repository tests against. */
const rootDir = fileURLToPath(new URL('.', import.meta.url));
const HANDED = Symbol.for('variance-authority:jest-selection');
const files = ['a.test.ts', 'b.test.ts', 'c.test.ts'];
const held = async () => ({ recording: 'coverage.bin', times: new Map([['a.test.ts', 10], ['b.test.ts', 300], ['c.test.ts', 90]]) });
const unread = async (): Promise<never> => { throw new Error('read'); };

let directory: string;
beforeEach(async () => { directory = await mkdtemp(resolve(tmpdir(), 'variance-jest-order-')); });
afterEach(async () => {
  delete (globalThis as { [HANDED]?: unknown })[HANDED];
  await rm(directory, { recursive: true, force: true });
});

const test = (file: string) => ({
  path: resolve(root, file),
  context: { hasteFS: { getSize: () => 1 }, config: { id: 'unit', rootDir: root, cacheDirectory: directory, cache: true, haste: {} } },
});
const sequencer = (globalConfig: object = {}) => new Sequencer({ contexts: [], globalConfig: { maxWorkers: 1, ...globalConfig } } as never);
const sorted = async (globalConfig?: object) =>
  (await sequencer(globalConfig).sort(files.map(test)) as { path: string }[]).map((one) => one.path.slice(root.length + 1));
const configured = (options: Partial<PlacingOptions>, config = {}) =>
  placingSequencer(config, { root, rootDir, times: unread, say: () => {}, argv: ['jest'], ...options });

describe('the order Jest is handed the files it runs', () => {
  it('is the recorded times, longest first, when nothing says how near a file is', async () => {
    configured({ ordering: held });

    expect(await sorted()).toEqual(['b.test.ts', 'c.test.ts', 'a.test.ts']);
  });

  it('is nearest the change first on one worker, where no order finishes sooner', async () => {
    const hops = new Map([['a.test.ts', 0], ['b.test.ts', 4], ['c.test.ts', 1]]);
    selectingFilter({}, { root, rootDir, selection: async () => ({ whole: new Set(), skip: new Set(), notes: [], hops }), argv: ['jest'], say: () => {} });
    configured({ ordering: held, hops: selectedHops });
    await filter(files.map((file) => resolve(root, file)));

    expect(await sorted()).toEqual(['a.test.ts', 'c.test.ts', 'b.test.ts']);
  });

  it('puts a file that failed last time ahead of both', async () => {
    configured({ ordering: held });
    const failure = { testFilePath: resolve(root, 'a.test.ts'), skipped: false, numFailingTests: 1, perfStats: { start: 0, end: 1, runtime: 1 } };
    (sequencer() as unknown as { cacheResults(tests: unknown[], results: unknown): void }).cacheResults([test('a.test.ts')], { testResults: [failure] });

    expect(await sorted()).toEqual(['a.test.ts', 'b.test.ts', 'c.test.ts']);
  });

  it('reads the times a shard was placed by, not a second set', async () => {
    configured({ times: held, ordering: unread });
    const shard = await sequencer().shard(files.map(test) as never, { shardIndex: 1, shardCount: 1 }) as unknown[];
    expect(shard).toHaveLength(3);

    expect(await sorted()).toEqual(['b.test.ts', 'c.test.ts', 'a.test.ts']);
  });

  it('is Jest\'s own when the times a shard asked for could not be read', async () => {
    const said: string[] = [];
    configured({ times: unread, ordering: held, say: (line) => said.push(line) });
    await expect(sequencer().shard(files.map(test) as never, { shardIndex: 1, shardCount: 1 })).rejects.toThrow('read');
    const ordered = await sorted();
    expect(said).toEqual(["variance-authority: files start in the runner's own order; no times at the record: Error: read"]);

    configured({});
    expect(ordered).toEqual(await sorted());
  });

  it('is the project\'s own sequencer\'s, and reads no times for it', async () => {
    await writeFile(resolve(directory, 'own.cjs'), 'module.exports = class { sort(tests) { return [...tests].reverse(); } };\n');
    configured({ rootDir: directory, ordering: unread }, { testSequencer: '<rootDir>/own.cjs' });

    expect(await sorted()).toEqual(['c.test.ts', 'b.test.ts', 'a.test.ts']);
  });

  it('is Jest\'s own when the record holds no times, and the run says so', async () => {
    const said: string[] = [];
    configured({ ordering: async () => ({ unread: 'nothing is recorded there' }), say: (line) => said.push(line) });
    const ordered = await sorted();
    configured({});

    expect(ordered).toEqual(await sorted());
    expect(said).toEqual(["variance-authority: files start in the runner's own order; no times at the record: nothing is recorded there"]);
  });

  it('is Jest\'s own in watch mode, and reads no times for it', async () => {
    configured({ ordering: unread });

    expect(await sorted({ watch: true })).toHaveLength(3);
  });
});
