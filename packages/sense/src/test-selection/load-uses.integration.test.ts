import { execFile } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { relationsOfFiles } from '@variance-authority/core/relate';
import { scanRelations } from '../test-support/scan.js';
import { loadUses, type LoadUse, type LoadUses } from './load-uses.js';

const execute = promisify(execFile);
const repository = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..');
const fixture = resolve(repository, 'packages/sense/test/fixtures/loads-vitest');
const at = (path: string): string => `${relative(repository, fixture)}/${path}`;
const said = (use: LoadUse) => [use.file.slice(at('').length), use.line, `${use.conditional === true ? 'maybe ' : ''}${use.kind}`, use.name, use.from, use.testFiles];

describe('what a recorded run used as its modules loaded', () => {
  let directory: string;
  let loads: LoadUses;
  let ask: (scope?: ReadonlySet<string>, mode?: 'entries') => Promise<LoadUses>;

  beforeAll(async () => {
    directory = await mkdtemp(resolve(tmpdir(), 'variance-authority-loads-'));
    const relations = relationsOfFiles(await scanRelations({ root: repository, dirs: [relative(repository, fixture)] }));
    const record = async (mode: string) => {
      const snapshot = resolve(directory, mode, 'coverage.bin');
      await execute(
        process.execPath,
        [resolve(repository, 'node_modules/vitest/vitest.mjs'), 'run', '--config', resolve(fixture, 'vitest.config.ts')],
        { cwd: fixture, env: { ...process.env, LOADS_MODE: mode, VARIANCE_AUTHORITY_COVERAGE: snapshot, VARIANCE_AUTHORITY_CACHE: resolve(directory, mode) } },
      );
      return snapshot;
    };
    const presence = await record('presence');
    ask = async (scope, mode) => loadUses(repository, {
      records: [{ snapshot: mode === undefined ? presence : await record(mode) }], harness: [at('src/setup.ts')], relations, ...(scope === undefined ? {} : { scope }),
    });
    loads = await ask();
  });

  afterAll(() => rm(directory, { recursive: true, force: true }));

  it('names each call, construction and extends that loading ran, with the test files that ran it, and nothing that waited for a call', () => {
    expect(loads.uses.map(said)).toEqual([
      ['src/cart.ts', 4, 'call', 'freeze', './clock', 2],
      ['src/cart.ts', 5, 'new', 'Clock', './clock', 2],
      ['src/cart.ts', 8, 'extends', 'Clock', './clock', 2],
      ['src/cart.ts', 9, 'call', 'freeze', './clock', 2],
      ['src/cart.ts', 19, 'call', 'register', undefined, 2],
      ['src/flags.ts', 3, 'call', 'freeze', './clock', 1],
      ['src/flags.ts', 4, 'call', 'freeze', './clock', 1],
      ['src/flags.ts', 9, 'call', 'freeze', './clock', 1],
      ['src/flags.ts', 9, 'maybe call', 'freeze', './clock', 1],
    ]);
    expect(loads.unread).toEqual([]);
  });

  it('lists what only the setup file loaded apart', () => {
    expect(loads.setup.map(said)).toEqual([['src/setup.ts', 3, 'call', 'polyfill', './polyfill', 2]]);
  });

  it('names only the files in scope', async () => {
    expect(await ask(new Set([at('src/clock.ts')]))).toEqual({ uses: [], setup: [], unread: [], unplaced: [] });
  });

  it('says a use may have run where the record holds the module and none of its branches', async () => {
    expect((await ask(new Set([at('src/flags.ts')]), 'entries')).uses.map(said)).toEqual([
      ['src/flags.ts', 3, 'call', 'freeze', './clock', 1],
      ['src/flags.ts', 4, 'maybe call', 'freeze', './clock', 1],
      ['src/flags.ts', 6, 'maybe call', 'freeze', './clock', 1],
      ['src/flags.ts', 9, 'maybe call', 'freeze', './clock', 1],
      ['src/flags.ts', 9, 'maybe call', 'freeze', './clock', 1],
    ]);
  });
});
