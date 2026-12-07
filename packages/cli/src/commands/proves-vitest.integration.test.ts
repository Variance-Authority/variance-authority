import { execFile } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { updateSourceIndex } from '@variance-authority/sense';
import { cacheRootFor, declaredSuites, mainlineReadRoot } from '@variance-authority/sense/test-selection';
import { EXIT_CLEAN } from '../exit.js';
import { writeMissedMainline } from './mainline-missed.js';
import { runProves } from './proves.js';

// `variance proves` over a suite recorded through the real Vitest seam, into a
// cache of its own, and asked with the command that runs it.
const here = dirname(fileURLToPath(import.meta.url));
const repository = resolve(here, '../../../..');
const fixture = 'packages/sense/test/fixtures/proves-vitest';
const vitest = [process.execPath, resolve(repository, 'node_modules/vitest/vitest.mjs'), 'run', '--config', resolve(repository, fixture, 'vitest.config.ts')] as const;
const suite = declaredSuites(repository)?.[0]?.name;
let cache: string;
let previous: string | undefined;

beforeAll(async () => {
  cache = await mkdtemp(join(tmpdir(), 'variance-proves-vitest-'));
  previous = process.env['VARIANCE_AUTHORITY_CACHE'];
  process.env['VARIANCE_AUTHORITY_CACHE'] = cache;
  await promisify(execFile)(vitest[0], vitest.slice(1), { cwd: repository });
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

/** What `variance proves` prints for `file` and `source`, run by Vitest on that file alone. */
async function proves(file: string, source: string): Promise<string[]> {
  let out = '';
  const code = await runProves(
    { command: 'proves', file: `${fixture}/${file}`, source: `${fixture}/${source}`, run: [...vitest, `${fixture}/${file}`] },
    { out: (text) => { out += text; } },
    repository,
  );
  expect(code).toBe(EXIT_CLEAN);
  return out.split('\n');
}

/** The rows of `answer`, the fixture's folder left off and its seconds left out. */
const rowsOf = (answer: readonly string[]): string[] => answer.map((line) => line.replaceAll(`${fixture}/`, '').replace(/(,| in) [\d.]+ s$/, ''));

describe('variance proves under Vitest', () => {
  it('judges every break a case reached in one run, and the one its module reaches as it loads in a run of its own', async () => {
    const answer = rowsOf(await proves('test/many.case.ts', 'src/many.ts'));
    const first = Array.from({ length: 20 }, (_, at) => {
      const head = `  src/many.ts:${at + 2}  function f${String(at).padStart(2, '0')}`;
      return [
        `${head}  returns nothing  1/2 noticed: 1 at test/many.case.ts:7; survived: calls every function and reads nothing`,
        `${head}  throws  2/2 noticed: 2 on the break`,
      ];
    }).flat();

    expect(answer.join('\n')).not.toContain('not tried');
    // Each row is what a run of its own per break gives.
    expect(answer.slice(0, 6)).toEqual([
      'test/many.case.ts  in src/many.ts  3 tests, 22 regions, 42 breaks in one run and 2 in runs of their own',
      '',
      '  src/many.ts:22  function f20  returns nothing  0/1 noticed; survived: calls every function and reads nothing',
      '  src/many.ts:22  function f20  throws  1/1 noticed: 1 on the break',
      '  src/many.ts:23  function boot  returns nothing  1/1 noticed: 1 at test/many.case.ts:15',
      '  src/many.ts:23  function boot  throws  0/1 noticed; 1 not judged',
    ]);
    expect(answer.slice(6, 46)).toEqual(first);
  }, 300_000);

  it('names a break a case hung on in the one run as hung, and gives each break that run never reached a run of its own', async () => {
    const answer = rowsOf(await proves('test/loop.case.ts', 'src/loop.ts'));

    expect(answer.slice(0, 6)).toEqual([
      'test/loop.case.ts  in src/loop.ts  2 tests, 2 regions, 1 break in one run and 3 in runs of their own',
      '',
      '  src/loop.ts:2  function step  returns nothing  0/1 noticed; 1 hung',
      '  src/loop.ts:2  function step  throws  1/1 noticed: 1 on the break',
      '  src/loop.ts:3  function label  returns nothing  1/1 noticed: 1 at test/loop.case.ts:11',
      '  src/loop.ts:3  function label  throws  1/1 noticed: 1 on the break',
    ]);
  }, 300_000);

  it('gives each break of a file whose cases run at once a run of its own', async () => {
    const [header] = rowsOf(await proves('test/concurrent.case.ts', 'src/pair.ts'));

    expect(header).toBe('test/concurrent.case.ts  in src/pair.ts  2 tests, 2 regions, 4 runs');
  }, 300_000);
});
