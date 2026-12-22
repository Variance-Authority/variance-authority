import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { policiesOf, rounds, unread, wrongAnswers } from './tla-plan-answers.mjs';
import { leftOut, replayResults } from './tla-plan-replay-verdict.mjs';

const exported = [{ scenario: 'healthy', runs: ['a'] }, { scenario: 'refused', runs: [] }];

describe('what the replays of a plan have to run', () => {
  let root: string;

  beforeEach(() => {
    root = realpathSync(mkdtempSync(join(tmpdir(), 'tla-replays-')));
    writeFileSync(join(root, 'plan.cases.json'), JSON.stringify(exported));
  });

  afterEach(() => rmSync(root, { recursive: true }));

  /** A real run, because what a test says about its case has to survive the runner's own report. */
  function run(replay: string, env: Record<string, string> = {}) {
    writeFileSync(join(root, 'plan.test.ts'), `
      import { replaying } from ${JSON.stringify(resolve('tools/tla-plan-replaying.js'))};
      import cases from './plan.cases.json';
      ${replay}
    `);
    const report = join(root, 'report.json');
    const { status, stderr } = spawnSync(process.execPath, [
      resolve('node_modules/vitest/vitest.mjs'), 'run', '--root', root, '--globals', '--reporter=json', `--outputFile=${report}`,
    ], { encoding: 'utf8', env: { ...process.env, ...env } });
    return { status, stderr, reports: replayResults('unit', JSON.parse(readFileSync(report, 'utf8'))) };
  }

  const plan = () => ({ path: 'plan.json', replays: [join(root, 'plan.test.ts')], exported: [{ file: 'plan.cases.json', cases: exported }] });
  const each = "it.each(cases)('$scenario', (plan) => { replaying(plan); });";

  it('is every exported case', () => {
    const { status, stderr, reports } = run(each);
    expect(status, stderr).toBe(0);
    expect(leftOut(plan(), reports)).toEqual([]);
  });

  it('is named with its plan when a passing replay leaves it out', () => {
    const { status, stderr, reports } = run("it('healthy', () => { replaying(cases.find((plan) => plan.scenario === 'healthy')); });");
    expect(status, stderr).toBe(0);
    expect(leftOut(plan(), reports)).toEqual([
      'plan.json: no replay ran 1 of the cases in plan.cases.json:\n  {"scenario":"refused","runs":[]}',
    ]);
  });

  it('is not met by a replay that reads the cases and says none of them', () => {
    const { status, stderr, reports } = run("it.each(cases)('$scenario', () => {});");
    expect(status, stderr).toBe(0);
    expect(leftOut(plan(), reports)).toEqual([expect.stringContaining('no replay ran 2 of the cases')]);
  });

  it("is not met by another plan's replay of the same case", () => {
    const { status, stderr, reports } = run(each);
    expect(status, stderr).toBe(0);
    const other = { ...plan(), path: 'other.json', replays: [join(root, 'other.test.ts')] };
    expect(leftOut(other, reports)).toEqual([expect.stringContaining('other.json: no replay ran 2 of the cases')]);
  });

  /** Replays the plan with each wrong answer of `runs`, as the plan job does. */
  function replaced(replay: string) {
    const policy = { path: 'plan.json', policy: 'skip-everything', cases: exported.map((row) => ({ ...row, runs: ['b'] })) };
    const replays = [join(root, 'plan.test.ts')];
    const swaps = wrongAnswers({ path: 'plan.json', cases: exported, answers: ['runs'], policies: [policy] }).map((swap) => ({ ...swap, replays }));
    const first = run(replay);
    expect(first.status, first.stderr).toBe(0);
    return rounds(swaps, first.reports).flatMap((round) => {
      const answers = join(root, 'answers.json');
      writeFileSync(answers, JSON.stringify(round));
      return unread(round, run(replay, { TLA_PLAN_WRONG_ANSWERS: answers }).reports);
    });
  }
  const runsOf = "const runs = { healthy: ['a'], refused: [] };";

  it('is each answer, compared', () => {
    expect(replaced(`${runsOf} it.each(cases)('$scenario', (exported) => {
      const plan = replaying(exported);
      expect(runs[plan.scenario]).toEqual(plan.runs);
    });`)).toEqual([]);
  });

  it('is not met by a branch that leaves the answer unread', () => {
    expect(replaced(`${runsOf} it.each(cases)('$scenario', (exported) => {
      const plan = replaying(exported);
      if (plan.scenario === 'healthy') expect(runs.healthy).toEqual(plan.runs);
    });`)).toEqual([[
      'plan.json: no replay compares runs',
      '  the model answers [], and the replays also pass with ["b"] from skip-everything',
      '  in {"scenario":"refused","runs":[]}',
    ].join('\n')]);
  });

  it('is not met by a replay that reads the answer from the import', () => {
    expect(replaced(`${runsOf} it.each(cases)('$scenario', (plan) => {
      replaying(plan);
      expect(runs[plan.scenario]).toEqual(plan.runs);
    });`)).toHaveLength(2);
  });
});

describe('the wrong answers of a plan', () => {
  const right = { asked: 'a', expected: { exit: 0, files: ['a', 'b'] } };
  const given = (policies: Record<string, object[]>, cases: object[] = [right]) => wrongAnswers({
    path: 'plan.json', cases, answers: ['expected'],
    policies: Object.entries(policies).map(([policy, rows]) => ({ path: 'plan.json', policy, cases: rows })),
  });

  it('replace one field at a time, so an unread one is not hidden by one that is compared', () => {
    const wrong = { asked: 'a', expected: { exit: 1, files: ['a'] } };
    expect(given({ first: [wrong], second: [wrong] })).toEqual([
      { path: 'plan.json', case: right, field: ['expected', 'exit'], policies: ['first', 'second'], swapped: { asked: 'a', expected: { exit: 1, files: ['a', 'b'] } } },
      { path: 'plan.json', case: right, field: ['expected', 'files'], policies: ['first', 'second'], swapped: { asked: 'a', expected: { exit: 0, files: ['a'] } } },
    ]);
  });

  it('are none from a policy that answers every question rightly', () => {
    expect(given({ harmless: [right] })).toEqual([]);
  });

  it('refuse a plan that calls an answer a question', () => {
    expect(() => given({ wrong: [{ ...right, asked: 'b' }] })).toThrow('plan.json/wrong: its cases and the plan\'s do not share the question');
    expect(() => given({}, [right, { asked: 'a', expected: {} }])).toThrow('two cases differ only in their answers (expected)');
  });

  it('come from every wrong policy the plan declares, or are refused', () => {
    const plan = { path: 'plan.json', checks: [{ name: 'right' }, { name: 'first', violates: 'Law' }, { name: 'second', violates: 'Law' }] };
    const first = { path: 'plan.json', policy: 'first', cases: [right] };
    const second = { ...first, policy: 'second' };
    expect(policiesOf(plan, [first, { ...first, path: 'other.json' }, second])).toEqual([first, second]);
    expect(() => policiesOf(plan, [first, { ...second, path: 'other.json' }])).toThrow('plan.json: the wrong cases hold none of second');
  });

  it('are not noticed by a replay that timed out', () => {
    const [swap] = given({ first: [{ asked: 'a', expected: { exit: 1, files: ['a', 'b'] } }] }).map((one) => ({ ...one, replays: ['x.test.ts'] }));
    const ended = (message: string) => [{ name: 'x.test.ts', assertionResults: [{ status: 'failed', failureMessages: [message], meta: { replayed: [right] } }] }];
    expect(() => unread([swap], ended('Error: Test timed out in 5000ms.'))).toThrow('timed out with expected.exit replaced');
    expect(unread([swap], ended('AssertionError: expected 0 to be 1'))).toEqual([]);
  });

  it('meet no test twice in one run', () => {
    const swaps = given({ first: [{ asked: 'a', expected: { exit: 1, files: [] } }] }).map((swap) => ({ ...swap, replays: ['x.test.ts'] }));
    const reports = [{ name: 'x.test.ts', assertionResults: [{ status: 'passed', meta: { replayed: [right] } }] }];
    expect(rounds(swaps, reports).map((round: object[]) => round.length)).toEqual([1, 1]);
  });
});
