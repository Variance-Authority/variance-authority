import { mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { appendFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { sourceCut } from '../test-selection/coverage-rows.js';
import caseBreaks from '../test-selection/case-breaks.cjs';
import { EXTREME } from './extreme-policy.js';
import { repeatedRun, type RepeatRun } from './repeated.js';

const SOURCE = ['export function one() {', '  return 1;', '}', 'export function two() {', '  return 2;', '}', ''].join('\n');

let root: string;

beforeEach(async () => {
  root = await realpath(await mkdtemp(join(tmpdir(), 'variance-repeated-')));
  await writeFile(join(root, 'a.test.ts'), '');
});

afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

/** A break of each function of the file, the first entered by the case `one`, the second by `two`. */
function breaks() {
  const functions = (sourceCut(SOURCE, 'src.js', 'presence')?.blocks ?? []).filter(({ kind }) => kind === 'function');
  return functions.map((span, at) => ({ path: join(root, 'src.js'), source: SOURCE, span, operator: 'returnsNothing' as const, tests: [at === 0 ? 'one' : 'two'] }));
}

/** A runner that counts its runs and, as a seam would, says it planned `planned` cases. */
function runner(planned: number | undefined): { run: RepeatRun; runs: () => number } {
  let runs = 0;
  const run: RepeatRun = async (_files, _deadline, { env }) => {
    runs += 1;
    if (planned !== undefined) {
      const { out } = JSON.parse(await readFile(env[caseBreaks.PLAN_VARIABLE]!, 'utf8')) as { out: string };
      appendFileSync(join(out, `${runs}.jsonl`), `${JSON.stringify({ planned })}\n`);
    }
    return { served: { late: false, unread: [] } };
  };
  return { run, runs: () => runs };
}

describe('repeatedRun', () => {
  it('starts the rest of the split once the first run says what it planned, nothing included, since the cases it declined may not be the others\' kind', async () => {
    for (const planned of [1, 0]) {
      const { run, runs } = runner(planned);
      const repeating = repeatedRun(run, join(root, `scratch-${planned}`), root, 'a.test.ts', breaks(), EXTREME, 4);

      expect(await repeating.judged(new Set(['one', 'two']))).toEqual([undefined, undefined]);
      expect(runs()).toBe(2);
    }
  });

  it('runs once when the runner says nothing, and leaves every break to a run of its own', async () => {
    const { run, runs } = runner(undefined);
    const repeating = repeatedRun(run, join(root, 'scratch'), root, 'a.test.ts', breaks(), EXTREME, 4);

    expect(await repeating.judged(new Set(['one', 'two']))).toEqual([undefined, undefined]);
    expect(runs()).toBe(1);
  });
});
