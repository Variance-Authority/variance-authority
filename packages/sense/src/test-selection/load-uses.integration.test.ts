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
const said = (use: LoadUse) => [use.file.slice(at('').length), use.line, use.kind, use.name, use.from, use.testFiles];

describe('what a recorded run used as its modules loaded', () => {
  let directory: string;
  let loads: LoadUses;
  let ask: (scope?: ReadonlySet<string>) => LoadUses;

  beforeAll(async () => {
    directory = await mkdtemp(resolve(tmpdir(), 'variance-authority-loads-'));
    const snapshot = resolve(directory, 'coverage.bin');
    await execute(
      process.execPath,
      [resolve(repository, 'node_modules/vitest/vitest.mjs'), 'run', '--config', resolve(fixture, 'vitest.config.ts')],
      { cwd: fixture, env: { ...process.env, VARIANCE_AUTHORITY_COVERAGE: snapshot, VARIANCE_AUTHORITY_CACHE: directory } },
    );
    const relations = relationsOfFiles(await scanRelations({ root: repository, dirs: [relative(repository, fixture)] }));
    ask = (scope) => loadUses(repository, { records: [{ snapshot }], harness: [at('src/setup.ts')], relations, ...(scope === undefined ? {} : { scope }) });
    loads = ask();
  });

  afterAll(() => rm(directory, { recursive: true, force: true }));

  it('names each call, construction and extends that loading ran, with the test files that ran it, and nothing that waited for a call', () => {
    expect(loads.uses.map(said)).toEqual([
      ['src/cart.ts', 4, 'call', 'freeze', './clock', 2],
      ['src/cart.ts', 5, 'new', 'Clock', './clock', 2],
      ['src/cart.ts', 8, 'extends', 'Clock', './clock', 2],
      ['src/cart.ts', 9, 'call', 'freeze', './clock', 2],
      ['src/cart.ts', 19, 'call', 'register', undefined, 2],
    ]);
    expect(loads.unread).toEqual([]);
  });

  it('lists what only the setup file loaded apart', () => {
    expect(loads.setup.map(said)).toEqual([['src/setup.ts', 3, 'call', 'polyfill', './polyfill', 2]]);
  });

  it('names only the files in scope', () => {
    expect(ask(new Set([at('src/clock.ts')]))).toEqual({ uses: [], setup: [], unread: [] });
  });
});
