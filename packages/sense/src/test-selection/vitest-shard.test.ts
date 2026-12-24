import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { UserConfig } from 'vitest/config';
import { CACHE_VARIABLE } from './cache-layers.js';
import { writeFetchedMainline } from './mainline-layer.js';
import type { SequencerContext } from './vitest-sequencer.js';
import { withTestSelection } from './vitest.js';

describe('a Vitest configuration evaluated for a shard', () => {
  const roots: string[] = [];
  afterEach(async () => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    await Promise.all(roots.splice(0).map(async (root) => rm(root, { recursive: true, force: true })));
  });

  /** The wrapped configuration, evaluated under `argv`. */
  const configured = async (argv: readonly string[], config: UserConfig = {}): Promise<UserConfig> => {
    const root = await mkdtemp(resolve(tmpdir(), 'variance-vitest-shard-'));
    roots.push(root);
    vi.spyOn(process, 'argv', 'get').mockReturnValue(['node', 'vitest', 'run', ...argv]);
    return withTestSelection(config, { root, coverageFile: resolve(root, 'coverage.bin') });
  };

  // Vitest 4 refuses `--shard` with fewer files than shards before any
  // sequencer runs, unless the run passes with no tests; a shard left no file
  // is a placement, not a failure, as it is under Jest.
  it('passes with no tests under --shard, in either spelling', async () => {
    expect((await configured(['--shard', '3/3'])).test?.passWithNoTests).toBe(true);
    expect((await configured(['--shard=1/2'])).test?.passWithNoTests).toBe(true);
  });

  it('keeps what the configuration says, and says nothing unsharded', async () => {
    expect((await configured(['--shard', '3/3'], { test: { passWithNoTests: false } })).test?.passWithNoTests).toBe(false);
    expect((await configured([])).test?.passWithNoTests).toBeUndefined();
  });

  it.each([false, true])('places an injected reading by count without suiteTimes (old CLI installed: %s)', async (olderCli) => {
    const root = await mkdtemp(resolve(tmpdir(), 'variance-vitest-shard-'));
    roots.push(root);
    vi.stubEnv(CACHE_VARIABLE, resolve(root, 'cache'));
    await writeFile(resolve(root, 'variance.config.json'), JSON.stringify({ suites: { unit: { kind: 'unit' } } }));
    if (olderCli) {
      const cli = resolve(root, 'node_modules', '@variance-authority', 'cli');
      await mkdir(cli, { recursive: true });
      await writeFile(resolve(cli, 'package.json'), JSON.stringify({ name: '@variance-authority/cli', type: 'module', main: 'index.js' }));
      await writeFile(resolve(cli, 'index.js'), 'export const selectSuite = () => { throw new Error("use the injected selection"); };');
    }
    const selected = vi.fn(async () => ({ whole: new Set<string>(), skip: new Set<string>(), notes: [], read: 'sha256:selection' }));
    const config = withTestSelection({}, { root, suite: 'unit', selection: selected });
    const Sequencer = config.test!.sequence!.sequencer as unknown as new (ctx: SequencerContext) => { shard<T>(files: T[]): Promise<T[]> };
    const stderr = vi.spyOn(process.stderr, 'write').mockReturnValue(true);
    const files = ['a.test.ts', 'b.test.ts', 'c.test.ts', 'd.test.ts'].map((file) => ({ moduleId: resolve(root, file) }));
    const sequencer = new Sequencer({ config: { shard: { index: 1, count: 2 } }, state: { getPaths: () => [] } });

    await expect(sequencer.shard(files)).resolves.toEqual([files[0], files[2]]);
    expect(selected).toHaveBeenCalledOnce();
    expect(stderr).toHaveBeenCalledWith(expect.stringContaining('shard 1/2 by file count: 2 of 4 files'));
  });

  // A run `startVitest` shards, with no `--shard` on the command line, is still
  // one shard: handed a read, it records alone, so it must read that read, or
  // its later wave selects and places from what its earlier wave landed. Handed
  // none, it lands over its own record and reads that, as `variance shards` does.
  it.each([
    ['reads the record it was handed', true],
    ['reads its own record, handed none,', false],
  ])('%s when Vitest was given a shard the command line does not spell', async (_, handed) => {
    const asked: [string, boolean][] = [];
    (globalThis as { __beneath?: typeof asked }).__beneath = asked;
    vi.stubEnv('VARIANCE_AUTHORITY_SINCE', '');
    vi.stubEnv('VARIANCE_AUTHORITY_READING', '/plan/reading.json');
    const root = await mkdtemp(resolve(tmpdir(), 'variance-vitest-shard-'));
    roots.push(root);
    const cache = resolve(root, 'cache');
    vi.stubEnv(CACHE_VARIABLE, cache);
    if (handed) await writeFetchedMainline(cache, 'unit', { mainline: 'main', commit: 'a'.repeat(40), fetched: new Date().toISOString(), handed: true });
    await writeFile(resolve(root, 'variance.config.json'), JSON.stringify({ suites: { unit: { kind: 'unit' } } }));
    const cli = resolve(root, 'node_modules', '@variance-authority', 'cli');
    await mkdir(cli, { recursive: true });
    await writeFile(resolve(cli, 'package.json'), JSON.stringify({ name: '@variance-authority/cli', type: 'module', main: 'index.js' }));
    await writeFile(
      resolve(cli, 'index.js'),
      'export async function selectSuite(request) { globalThis.__beneath.push(["selection", request.beneath ?? false]); return { whole: new Set(), skip: new Set(), notes: [] }; }\n' +
        'export async function suiteTimes(request) { globalThis.__beneath.push(["times", request.beneath ?? false]); return { unread: "a fixture" }; }\n',
    );
    vi.spyOn(process, 'argv', 'get').mockReturnValue(['node', 'vitest', 'run']);
    const config = withTestSelection({}, { root, suite: 'unit' });
    const Sequencer = config.test!.sequence!.sequencer as unknown as new (ctx: SequencerContext) => { shard<T>(files: T[]): Promise<T[]> };
    vi.spyOn(process.stderr, 'write').mockReturnValue(true);

    // Vitest makes its sequencer with the resolved `shard` before it asks for anything.
    await new Sequencer({ config: { shard: { index: 1, count: 2 } }, state: { getPaths: () => [] } }).shard([{ moduleId: resolve(root, 'a.test.ts') }]);

    expect(asked).toEqual([['selection', handed], ['times', handed]]);
  });

  // Each shard would read the change for itself, and two reads can differ, so a selected file could run in none.
  it('refuses a shard that selects with no reading handed to it, before it places a file', async () => {
    const made = async (shard: object | undefined, config?: UserConfig) => {
      const Sequencer = (config ?? await configured([])).test!.sequence!.sequencer as unknown as new (ctx: SequencerContext) => object;
      return () => new Sequencer({ config: { shard }, state: { getPaths: () => [] } } as never);
    };
    const shard = { index: 1, count: 2 };
    vi.stubEnv('VARIANCE_AUTHORITY_READING', undefined);
    expect(await made(shard)).not.toThrow();

    vi.stubEnv('VARIANCE_AUTHORITY_SINCE', 'main');
    expect(await made(shard)).toThrow(/VARIANCE_AUTHORITY_READING.*variance shards .*--hand/u);
    expect(await made(undefined)).not.toThrow();
    const selection = async () => ({ whole: new Set<string>(), skip: new Set<string>(), notes: [] });
    expect(await made(shard, withTestSelection({}, { root: roots[0]!, coverageFile: resolve(roots[0]!, 'coverage.bin'), selection }))).not.toThrow();

    vi.stubEnv('VARIANCE_AUTHORITY_READING', '/plan/reading.json');
    expect(await made(shard)).not.toThrow();
  });
});
