import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { updateSourceIndex } from '@variance-authority/sense/published';
import { cacheRootFor } from '@variance-authority/sense/cache-root';
import { declaredSuites } from '@variance-authority/sense/suites';
import { mainlineReadRoot } from '@variance-authority/sense/mainline';
import { EXIT_CLEAN } from '../exit.js';
import { writeMissedMainline } from './mainline-missed.js';
import { runProves } from './proves.js';

// `variance proves` over a suite recorded through the real Rstest seam, into a
// cache of its own, and asked with the command that runs it.
const here = dirname(fileURLToPath(import.meta.url));
const repository = resolve(here, '../../../..');
const fixture = 'packages/sense/test/fixtures/proves-rstest';
const rstest = [process.execPath, resolve(repository, 'node_modules/@rstest/core/bin/rstest.js'), 'run', '--config', resolve(repository, fixture, 'rstest.config.mjs')] as const;
const suite = declaredSuites(repository)?.[0]?.name;
let cache: string;
let previous: string | undefined;

beforeAll(async () => {
  cache = await mkdtemp(join(tmpdir(), 'variance-proves-rstest-'));
  previous = process.env['VARIANCE_AUTHORITY_CACHE'];
  process.env['VARIANCE_AUTHORITY_CACHE'] = cache;
  await promisify(execFile)(rstest[0], rstest.slice(1), { cwd: repository });
  await updateSourceIndex(repository);
  // The root is this repository, whose share is its real remote: its line is noted as having given nothing, so the
  // questions read the run above and the network plays no part.
  await writeMissedMainline(mainlineReadRoot(cacheRootFor(repository), suite!), {
    mainline: 'main',
    at: new Date().toISOString(),
    miss: { kind: 'unreadable', detail: 'not asked here' },
  });
}, 120_000);

afterAll(async () => {
  if (previous === undefined) delete process.env['VARIANCE_AUTHORITY_CACHE'];
  else process.env['VARIANCE_AUTHORITY_CACHE'] = previous;
  await rm(cache, { recursive: true, force: true });
});

/** What `variance proves` prints for `file` and `source`, or every file its tests entered where `source` is undefined, run by Rstest on that file alone, the file asked as `spelt`. */
async function proves(file: string, source: string | undefined, spelt = `${fixture}/${file}`, run: readonly string[] = rstest): Promise<string[]> {
  let out = '';
  const code = await runProves(
    { command: 'proves', file: spelt, ...(source === undefined ? {} : { source: `${fixture}/${source}` }), run: [...run, `${fixture}/${file}`] },
    { out: (text) => { out += text; } },
    repository,
  );
  expect(code).toBe(EXIT_CLEAN);
  return out.split('\n');
}

/** The rows of `answer`, the fixture's folder left off and its seconds left out. */
const rowsOf = (answer: readonly string[]): string[] => answer.map((line) => line.replaceAll(`${fixture}/`, '').replace(/(,| in) [\d.]+ s$/, ''));

describe('variance proves under Rstest', () => {
  it('judges the breaks of a source file Rspack reads below Node, as served', async () => {
    const answer = rowsOf(await proves('test/price.case.ts', 'src/price.ts'));
    expect(answer).toEqual(expect.arrayContaining([
      expect.stringMatching(/^  src\/price\.ts:1-5  function total  returns nothing  1\/1 failed: 1 at test\/price\.case\.ts:5$/),
      expect.stringMatching(/^  src\/price\.ts:7-12  function label  returns nothing  0\/1 failed; survived: label runs$/),
    ]));
  }, 300_000);

  it('judges the canary and each break by its run when a run on new text starts slower than five times the unbroken one', async () => {
    const price = resolve(repository, fixture, 'src/price.ts');
    const digest = createHash('sha256').update(await readFile(price)).digest('hex');
    const cold = [process.execPath, resolve(repository, fixture, 'cold-start.mjs'), join(cache, 'cold-start-runs'), price, digest, ...rstest];
    const answer = rowsOf(await proves('test/price.case.ts', 'src/price.ts', undefined, cold));
    expect(answer.filter((line) => line.includes('canary'))).toEqual([]);
    expect(answer).toEqual(expect.arrayContaining([
      expect.stringMatching(/^  src\/price\.ts:1-5  function total  returns nothing  1\/1 failed: 1 at test\/price\.case\.ts:5$/),
      expect.stringMatching(/^  src\/price\.ts:7-12  function label  returns nothing  0\/1 failed; survived: label runs$/),
    ]));
  }, 300_000);
});
