import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import type { FullConfig, Suite, TestCase } from '@playwright/test/reporter';
import { moduleId, stageExecution, stagingDirectory, type ExecutionJournal } from '@variance-authority/sense/journal';
import { decodeTestCoverage } from '@variance-authority/sense/coverage';
import { decodeExecutionIndex } from '@variance-authority/sense/execution';
import { describe, expect, it } from 'vitest';
import { replaying } from '../../../tools/tla-plan-replaying.js';
import plans from './__fixtures__/partial-spec.cases.json' with { type: 'json' };
import ExecutionReporter from './reporter.js';

// Every history `tools/tla-test-plans/evidence/PartialSpec.tla` allows, through
// the real reporter and the record it writes: one spec, run and recorded a few
// times, whose case `removes` meets one fate in each run.

const OWNER = 'tests/cart.spec.ts';
const SOURCE = ['export function change(cart) {', '  return cart;', '}'].join('\n');

type Name = 'adds' | 'removes' | 'stopped';
type Fate = (typeof plans)[number]['runs'][number]['removes'];

/** The module a case enters in one run, a different one each time, so the record says which run it holds. */
const entered = (name: Name, run: number) => `${name}-${run}.js`;

const journal = (name: Name, run: number): ExecutionJournal => ({
  instrumentation: 'sense:instrument/presence-v6',
  modules: [{ id: moduleId(entered(name, run), SOURCE), hits: [0, 1], shared: [] }],
});

/** A collected case, as the reporter reads it once the run has ended. */
function collected(root: string, name: Name, { result, expected }: Pick<Fate, 'result' | 'expected'>): TestCase {
  return {
    id: name, title: name, annotations: [], tags: [], expectedStatus: expected,
    location: { file: resolve(root, OWNER), line: 1, column: 1 },
    titlePath: () => ['', '', 'cart.spec.ts', name],
    parent: { project: () => undefined },
    results: result === 'none' ? [] : [{ retry: 0, status: result }],
  } as unknown as TestCase;
}

/** One Playwright run of the spec, from `onBegin` to `onEnd`: `adds` in one worker, `removes` in the next. */
async function ran(root: string, run: number, { declared, planned, marked, ...end }: Fate): Promise<void> {
  const tests = [collected(root, 'adds', { result: 'passed', expected: 'passed' }), ...(planned ? [collected(root, 'removes', end)] : [])];
  const reporter = new ExecutionReporter({ root, cacheRoot: resolve(root, 'cache'), coverageFile: resolve(root, 'coverage.bin') });
  reporter.onBegin({ projects: [], shard: null } as unknown as FullConfig, { allTests: () => tests, suites: [] } as unknown as Suite);
  // A case cut short adds what it entered to what an earlier run showed of it, so it enters a module `recorded` does not read.
  const worker = (name: Name, complete: boolean, walked = journal(complete ? name : 'stopped', run)) => stageExecution(stagingDirectory()!, {
    subjects: [{ owner: OWNER, journal: walked, complete }],
    cases: [{ file: OWNER, name, id: name, stopped: !complete, journal: walked }],
    declared: { [OWNER]: declared ? 2 : 1 },
    // A stopped case is one its worker declared too, so its attempt is handed in with the rest.
    attempts: [`${name === 'stopped' ? 'removes' : name}#0`],
  });
  await worker('adds', true);
  if (marked !== 'nothing') await worker('removes', marked === 'finished');
  await reporter.onEnd();
}

/** Whether the record holds the spec whole, and the run that finished each case last, by the rows it left: 0 for none. */
async function recorded(root: string, runs: number) {
  const bytes = await readFile(resolve(root, 'coverage.bin'));
  const { modules } = decodeExecutionIndex(bytes);
  const row = (name: Name) => Array.from({ length: runs }, (_, at) => at + 1)
    .filter((run) => modules.some((module) => module.file === entered(name, run) && module.blocks.some((block) => block.crossings.length > 0)))
    .reduce((_, run) => run, 0);
  return { whole: decodeTestCoverage(bytes).tests.find((test) => test.file === OWNER)?.complete, rows: { adds: row('adds'), removes: row('removes') } };
}

describe('a Playwright run that reached part of a spec, by the plan', () => {
  it.each(plans.map((plan) => ({ plan, history: plan.runs.map((run) => run.fate).join(', then ') })))(
    'records `removes` $history',
    async ({ plan }) => {
      const { runs, expected } = replaying(plan);
      const root = await mkdtemp(resolve(tmpdir(), 'variance-partial-spec-'));
      try {
        // A case whose spec is gone from the checkout is retired, so the spec is there.
        await mkdir(resolve(root, 'tests'));
        await writeFile(resolve(root, OWNER), '');
        for (const [at, { removes }] of runs.entries()) {
          await Promise.all((['adds', 'removes', 'stopped'] as const).map((name) => writeFile(resolve(root, entered(name, at + 1)), SOURCE)));
          await ran(root, at + 1, removes);
        }
        expect(await recorded(root, runs.length)).toEqual(expected);
      } finally {
        await rm(root, { recursive: true, force: true });
      }
    },
  );
});
