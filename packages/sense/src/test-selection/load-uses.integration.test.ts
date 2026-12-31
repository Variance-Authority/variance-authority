import { execFile } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { dependenciesOf, idOf, relationsOfFiles } from '@variance-authority/core/relate';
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
  let ask: (scope?: ReadonlySet<string>, ...modes: readonly ('presence' | 'entries')[]) => Promise<LoadUses>;

  beforeAll(async () => {
    directory = await mkdtemp(resolve(tmpdir(), 'variance-authority-loads-'));
    const relations = relationsOfFiles(await scanRelations({ root: repository, dirs: [relative(repository, fixture)] }));
    // Stands for the published source tree's walk, which this checkout may not have prepared.
    const node = (file: string) => idOf(relations, 'file', file)!;
    const reaches = (entries: string[], files: string[]) => {
      const { mask } = dependenciesOf(relations, entries.map(node));
      return files.map((file) => mask[node(file)] === 1);
    };
    const record = async (mode: string) => {
      const snapshot = resolve(directory, mode, 'coverage.bin');
      await execute(
        process.execPath,
        [resolve(repository, 'node_modules/vitest/vitest.mjs'), 'run', '--config', resolve(fixture, 'vitest.config.ts')],
        { cwd: fixture, env: { ...process.env, LOADS_MODE: mode, VARIANCE_AUTHORITY_COVERAGE: snapshot, VARIANCE_AUTHORITY_CACHE: resolve(directory, mode) } },
      );
      return snapshot;
    };
    const recorded = { presence: await record('presence'), entries: await record('entries') };
    ask = async (scope, ...modes) => loadUses(repository, {
      records: modes.map((mode) => ({ snapshot: recorded[mode] })), harness: [at('src/setup.ts')], reaches, ...(scope === undefined ? {} : { scope }),
    });
    loads = await ask(undefined, 'presence');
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

  it('keeps one list when no source tree says what the imports reach', () => {
    const whole = loadUses(repository, { records: [{ snapshot: resolve(directory, 'presence', 'coverage.bin') }], harness: [at('src/setup.ts')] });

    expect(whole).not.toHaveProperty('setup');
    expect(whole.uses.map(said)).toContainEqual(['src/setup.ts', 3, 'call', 'polyfill', './polyfill', 2]);
  });

  it('names only the files in scope', async () => {
    expect(await ask(new Set([at('src/clock.ts')]), 'presence')).toEqual({ uses: [], setup: [], unread: [], unplaced: [] });
  });

  it('says a use ran when one suite confirms it, whichever suite is read first', async () => {
    const scope = new Set([at('src/flags.ts')]);
    const both = [
      ['src/flags.ts', 3, 'call', 'freeze', './clock', 1],
      ['src/flags.ts', 4, 'call', 'freeze', './clock', 1],
      ['src/flags.ts', 6, 'maybe call', 'freeze', './clock', 1],
      ['src/flags.ts', 9, 'call', 'freeze', './clock', 1],
      ['src/flags.ts', 9, 'maybe call', 'freeze', './clock', 1],
    ];

    expect((await ask(scope, 'presence', 'entries')).uses.map(said)).toEqual(both);
    expect((await ask(scope, 'entries', 'presence')).uses.map(said)).toEqual(both);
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
