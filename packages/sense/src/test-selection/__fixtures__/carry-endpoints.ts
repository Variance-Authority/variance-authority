/// <depends path="../../../../cli/src/bin.ts" />
// compass: variance-authority.reach.crossings
/**
 * The endpoints of a walk's cases: each test asks one per label it hits, and
 * one party the run names answers them all, so what a case holds says which run
 * of it is kept.
 */

import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { caseSectionsAt } from '../case-record.js';
import { decodeExecutionIndex } from '../execution-format.js';
import type { ExecutionTest } from '../reverse.js';
import { BIN, caseOf, cliEnv, commit, runElsewhere, runTests, selected, touching, walking, type Walk } from './carry-contract.js';
import { A, B, check, effects } from './carry-stories.js';

type Endpoints = NonNullable<ExecutionTest['endpoints']>;
export type Answered = NonNullable<Endpoints[number]['answer']>;

/** What `test` asked in a run whose endpoints `answer` answered, or nothing kept where the run names nobody. */
export function endpointsIn(walk: Walk, test: string, answer: Answered | undefined): Pick<ExecutionTest, 'endpoints'> {
  return answer === undefined ? {} : { endpoints: walk.hits[test]!.map((label) => ({ method: 'GET', path: `/api/${label}`, answer })) };
}

/** The endpoints of `test`'s case as the record holds them, opened from disk; `null` where it keeps none. */
export async function endpointsInProcess(walk: Walk, test: string): Promise<Endpoints | null> {
  return decodeExecutionIndex(caseSectionsAt(walk.coverageFile).index!).tests.find(({ id }) => id === caseOf(test))!.endpoints ?? null;
}

/** The same endpoints as `variance story` answers them in a process of its own. */
export async function endpointsByCli(walk: Walk, test: string): Promise<Endpoints | null> {
  const { stdout } = await promisify(execFile)(process.execPath, [BIN, 'story', '--file', test, '--name', 'runs', '--format', 'json'], {
    cwd: walk.root, env: cliEnv(walk), maxBuffer: 64 * 1024 * 1024,
  });
  return (JSON.parse(stdout) as { readonly explained: { readonly endpoints?: Endpoints } }).explained.endpoints ?? null;
}

/**
 * Two tests recorded with who answered them, a comment, a run of other tests
 * that carries both, and a run of one of them answered by somebody else. The
 * test that did not run again keeps what it asked; the other has its newest
 * run's alone. An edit selects the test that ran it, as it does over a record
 * that kept no endpoints.
 */
export async function endpointsThenRunElsewhere(endpoints: (walk: Walk, test: string) => Promise<Endpoints | null>): Promise<void> {
  const hits = { [A]: ['top', 'outer', 'first'], [B]: ['top', 'outer', 'second'] };
  for (const answered of ['mocked', undefined] as const) {
    await walking(effects(), hits, async (walk) => {
      await runTests(walk, [A, B], answered === undefined ? {} : { answered });
      await commit(walk, effects({ note: true }), 'a comment');
      await runElsewhere(walk);
      const kept = (test: string, by: Answered | undefined) => endpointsIn(walk, test, by).endpoints ?? null;
      check(walk, 'the endpoints of A, carried', await endpoints(walk, A), kept(A, answered));
      check(walk, 'the endpoints of B, carried', await endpoints(walk, B), kept(B, answered));
      check(walk, 'an edit in the second effect', await selected(walk, touching(walk.text, 'second')), [B]);

      await runTests(walk, [A], { answered: 'server' });
      check(walk, 'the endpoints of A, run again', await endpoints(walk, A), kept(A, 'server'));
      check(walk, 'the endpoints of B, held', await endpoints(walk, B), kept(B, answered));
      check(walk, 'an edit in the first effect', await selected(walk, touching(walk.text, 'first')), [A]);
    });
  }
}
