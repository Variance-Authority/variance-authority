import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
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
  function run(replay: string) {
    writeFileSync(join(root, 'plan.test.ts'), `
      import { replaying } from ${JSON.stringify(resolve('tools/tla-plan-replaying.js'))};
      import cases from './plan.cases.json';
      ${replay}
    `);
    const report = join(root, 'report.json');
    const { status, stderr } = spawnSync(process.execPath, [
      resolve('node_modules/vitest/vitest.mjs'), 'run', '--root', root, '--globals', '--reporter=json', `--outputFile=${report}`,
    ], { encoding: 'utf8' });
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
});
