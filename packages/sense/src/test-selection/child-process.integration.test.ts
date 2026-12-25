import { execFile } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { relationsOfFiles, type Relations } from '@variance-authority/core/relate';
import { scanRelations } from '../test-support/scan.js';
import type { ExecutionNarrowing } from './narrowing.js';
import { narrowByExecution } from './file-readers.js';

/**
 * `program.mjs` runs only in a Node process a test starts, so no test's row
 * enters it or `status.mjs`, which it loads. `direct.test.js` starts it itself,
 * `helped.test.js` through `helper.js`, and `declared.test.js` names it with a
 * `/// <depends>`. `git.test.js` starts `git`. `beside.mjs` is loaded by
 * `beside.test.js` in its own process, and by no program.
 */

const execute = promisify(execFile);
const here = dirname(fileURLToPath(import.meta.url));
const repository = resolve(here, '../../../..');
const fixture = resolve(repository, 'packages/sense/test/fixtures/child-process-vitest');
const vitest = resolve(repository, 'node_modules/vitest/vitest.mjs');
const named = (path: string): string => `${relative(repository, fixture)}/${path}`;
const tests = (...names: string[]): string[] => names.map((name) => named(`test/${name}.test.js`));

let directory: string;
let coverageFile: string;
let relations: Relations;

beforeAll(async () => {
  directory = await mkdtemp(resolve(tmpdir(), 'variance-authority-child-process-'));
  coverageFile = resolve(directory, 'coverage.bin');
  await execute(process.execPath, [vitest, 'run', '--config', resolve(fixture, 'vitest.config.ts')], {
    cwd: fixture,
    env: { ...process.env, VARIANCE_AUTHORITY_COVERAGE: coverageFile, VARIANCE_AUTHORITY_CACHE: directory },
  });
  relations = relationsOfFiles(await scanRelations({ root: repository, dirs: [relative(repository, fixture)] }));
});

afterAll(async () => {
  await rm(directory, { recursive: true, force: true });
});

/** The recorded text is the file on disk: the recording was made from it a moment ago. */
const sourceAt = (file: string): string | undefined => {
  const path = resolve(repository, file);
  return existsSync(path) ? readFileSync(path, 'utf8') : undefined;
};

/** What a change of the number `file` returns selects. */
async function afterEdit(file: string): Promise<ExecutionNarrowing> {
  const before = readFileSync(resolve(repository, file), 'utf8');
  const after = resolve(directory, 'after.mjs');
  await writeFile(after, before.replace(/return \d;/, 'return 7;'));
  const diff = await execute('git', ['diff', '--no-index', '--', resolve(repository, file), after]).then(
    () => '',
    (error: { stdout: string }) => error.stdout,
  );
  expect(diff).toContain('return 7;');
  const own = diff
    .split('\n')
    .map((line) => (line.startsWith('--- ') ? `--- a/${file}` : line.startsWith('+++ ') ? `+++ b/${file}` : line))
    .join('\n');
  return narrowByExecution(coverageFile, own, { relations, sourceAt });
}

/** The recorded tests the change leaves out: a whole row the change did not enter. */
function leftOut({ whole, entered }: ExecutionNarrowing): string[] {
  return whole.filter((test) => !entered.includes(test));
}

describe('a test that starts a Node program', () => {
  it('runs when a module only the program loads changes, by the path through the program to whoever started it', async () => {
    const narrowed = await afterEdit(named('src/status.mjs'));
    expect(leftOut(narrowed)).toEqual(tests('beside', 'git'));
    const by = (caller: string) => [{ kind: 'importer', trail: [named('src/status.mjs'), named('src/program.mjs'), named(caller)] }];
    expect(narrowed.because).toEqual([
      { test: named('test/declared.test.js'), via: by('test/declared.test.js') },
      { test: named('test/direct.test.js'), via: by('test/direct.test.js') },
      { test: named('test/helped.test.js'), via: by('test/helper.js') },
    ]);
  });

  it('is left out of a change its program does not load, declared or not', async () => {
    expect(leftOut(await afterEdit(named('src/beside.mjs')))).toEqual(tests('declared', 'direct', 'git', 'helped'));
  });
});
