import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { afterEach, expect, it } from 'vitest';
import { lastCaseRunOf } from './case-last-run.js';
import { caseSectionsOf } from './case-record.js';
import { decodeExecutionIndex } from './execution-format.js';
import { combineRecords } from './record-combine.js';

const execute = promisify(execFile);
const repository = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..');
const fixture = resolve(repository, 'packages/sense/test/fixtures/external-vitest');
const vitest = resolve(repository, 'node_modules/vitest/vitest.mjs');
const at = (path: string): string => `${relative(repository, fixture)}/${path}`;
const temporary: string[] = [];

afterEach(async () => {
  await Promise.all(temporary.splice(0).map((path) => rm(path, { recursive: true, force: true })));
});

/** The record one shard writes into a checkout of its own: `file`, run under `config`. */
async function shard(config: string, file: string): Promise<string> {
  const directory = await mkdtemp(resolve(tmpdir(), 'variance-authority-skipped-shard-'));
  temporary.push(directory);
  const coverageFile = resolve(directory, 'coverage.bin');
  await execute(process.execPath, [vitest, 'run', file, '--config', resolve(fixture, config)], {
    cwd: fixture,
    env: { ...process.env, VARIANCE_AUTHORITY_COVERAGE: coverageFile, VARIANCE_AUTHORITY_CACHE: directory },
  });
  return coverageFile;
}

it('combines a shard whose every test was skipped with one that kept cases, and names both files in the run', async () => {
  const ran = await shard('vitest.config.ts', 'test/beta.case.ts');
  const skipped = await shard('vitest.skipped.config.ts', 'test/skipped.only.ts');
  const cases = async (path: string) => decodeExecutionIndex(caseSectionsOf(await readFile(path)).index!).tests.map((test) => [test.file, test.name]);
  const output = resolve(dirname(ran), 'combined.bin');

  for (const shards of [[ran, skipped], [skipped, ran]]) {
    combineRecords(shards, output, repository);

    expect(await cases(output)).toEqual(await cases(ran));
    expect((await cases(output)).map(([file]) => file)).toContain(at('test/beta.case.ts'));
    expect(lastCaseRunOf(caseSectionsOf(await readFile(output)))?.files).toEqual([at('test/beta.case.ts'), at('test/skipped.only.ts')]);
  }
}, 120_000);
