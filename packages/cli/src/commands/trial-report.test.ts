import { describe, expect, it } from 'vitest';
import { missBound, trialLine, trialReport } from './trial-report.js';
import { outcomeOf, type KeptRow, type TrialRow } from './trial-row.js';

const row = (pull: number, over: Partial<KeptRow> = {}): TrialRow => ({
  format: 1, version: '1.0.0', suite: 'unit', pull, at: '2026-01-02T00:00:00.000Z',
  selection: { skip: ['b.test.ts'] },
  ran: { 'a.test.ts': 100, 'b.test.ts': 300 }, failed: [], ...over,
});
const failing = (file: string): Partial<KeptRow> => ({ failed: [{ file, cases: ['works'] }] });

describe('the bound on the miss rate', () => {
  it.each([[0, 1, 0.95], [0, 59, 0.0495], [0, 10_000, 0.0003], [1, 20, 0.2161], [3, 3, 1]])('is exact for %i of %i', (missed, of, bound) => {
    expect(missBound(missed, of)).toBeCloseTo(bound, 4);
  });
});

describe('what a run did', () => {
  const ran = new Map([['a.test.ts', 1], ['b.test.ts', 1]]);
  const unfinished = { file: 'a.test.ts', cases: [] };

  it('is no failure where the command passed and a filter by name left a case out', () => {
    expect(outcomeOf({ ran, failed: [unfinished] }, 0)).toMatchObject({ failed: [] });
  });

  it('is what the record names where the command passed over a failed test', () => {
    const failed = [unfinished, { file: 'b.test.ts', cases: ['works'] }];
    expect(outcomeOf({ ran, failed }, 0)).toMatchObject({ failed });
  });

  it('is an unfinished file where the command failed', () => {
    expect(outcomeOf({ ran, failed: [unfinished] }, 1)).toMatchObject({ failed: [unfinished] });
  });

  it('is not known where the command failed and the record names no failure', () => {
    expect(outcomeOf({ ran, failed: [] }, 3)).toEqual({ unread: 'the test command ended with exit code 3 and the record names no test that failed' });
  });
});

describe('the line of one run', () => {
  it('says how many ran, and never that all did where the tests stopped early', () => {
    expect(trialLine(row(1))).toContain('All 2 ran.');
    const line = trialLine(row(1, { ran: { 'a.test.ts': 100 }, ...failing('a.test.ts') }));
    expect(line).not.toContain('All');
    expect(line).toContain('did not finish 1 test file that selection would have skipped');
  });

  it('says why selection would have run the whole suite', () => {
    expect(trialLine(row(1, { selection: { skip: [], widened: 'vitest.config.ts changed' } })))
      .toBe('Selection trial: selection would have run the whole suite, because vitest.config.ts changed.');
  });

  it('names every failure selection would have skipped, in one order, and why imports chose', () => {
    const failed = ['c.test.ts', 'b.test.ts'].map((file) => ({ file, cases: ['works'] }));
    const selection = {
      skip: ['b.test.ts', 'c.test.ts'],
      fell: { rung: 'importers', from: 'no recording', left: [], selected: [] },
    } as const;
    const line = trialLine(row(1, { failed, selection, ran: { 'a.test.ts': 100, 'b.test.ts': 300, 'c.test.ts': 300 } }));
    expect(line).toContain('1 of 3 test files');
    expect(line).toContain(', chosen by imports because no recording. ');
    expect(line).toContain('It would have skipped `b.test.ts` and `c.test.ts`, which failed.');
  });
});

describe('the trial report', () => {
  it('prints the bound when no failure was missed', () => {
    const report = trialReport(Array.from({ length: 59 }, (_, at) => row(at + 1, failing('a.test.ts'))));
    expect(report).toContain('on 0 of the 59 pull requests that failed a test and had tests to skip (0.0%). With 95% confidence the rate is at most 5.0%.');
  });

  it('gives no rate when no pull request could have shown a miss', () => {
    expect(trialReport([row(1)])).toContain('says nothing yet about how often selection misses a failure');
  });

  it('counts a pull request once however many of its runs missed', () => {
    const report = trialReport([row(1, { ...failing('b.test.ts') }), row(1, { ...failing('b.test.ts') })]);
    expect(report).toContain('1 pull request, 2 runs');
    expect(report).toContain('on 1 of the 1 pull request ');
    expect(report.match(/Missed: #1 b\.test\.ts/gu)).toHaveLength(1);
  });

  it('counts a selection that could not be computed as a run of the whole suite, with its reason', () => {
    const { selection: _, ...refused } = row(1, { refused: 'the record is of another format' });
    const report = trialReport([refused]);
    expect(report).toContain('0.0% of the test files that ran (0 of 2)');
    expect(report).toContain('1 of 1 fell back');
    expect(report).toContain('1 run to the whole suite: the record is of another format.');
  });

  it('tells a fallback to imports apart, and still names what it would have missed', () => {
    // The selector's sentence counts the files it chose, so one cause is spelled differently on each pull request.
    const fell = (chose: number) => ({
      skip: ['b.test.ts'], because: `no recording, so imports chose: the test files that import the changed files, by the source index, ${chose} of 9 test files`,
      fell: { rung: 'importers', from: 'no recording', left: ['b.test.ts'], selected: [] }, unread: ['config.yml'],
    } as const);
    const report = trialReport([row(1, { ...failing('b.test.ts'), selection: fell(1) }), row(2, { selection: fell(2) })]);
    expect(report).toContain('2 runs to the tests that import the change: no recording (2 times).');
    expect(report).toContain('Missed: #1 b.test.ts: works (status change; the record says nothing about config.yml)');
  });

  it('gives no share of the time when no file recorded one', () => {
    const report = trialReport([row(1, { ran: { 'a.test.ts': null, 'b.test.ts': null } })]);
    expect(report).toContain('50.0% of the test files that ran (1 of 2). 2 test files recorded no time');
  });

  it('counts apart the runs whose tests did not finish or left nothing to read, and names the pull requests of each reason', () => {
    const { ran: _, failed: __, ...start } = row(2) as KeptRow;
    const unfinished = { ...start, unread: 'the tests left no record of this run' };
    const report = trialReport([row(1), unfinished, unfinished, { ...unfinished, pull: 4 }, { ...unfinished, pull: 3, unread: 'no record' }]);
    expect(report).toContain('1 pull request, 1 run,');
    expect(report).toContain('4 more runs are not counted:\n  #2, #4: the tests left no record of this run\n  #3: no record\n');
    expect(trialReport([unfinished])).toMatch(/nothing to report\.\n1 more run is not counted/u);
  });

  it('does not call a skipped file that never finished a miss, and leaves its pull request out of the rate', () => {
    const stopped = row(1, { failed: [{ file: 'a.test.ts', cases: ['works'] }, { file: 'b.test.ts', cases: [] }] });
    const report = trialReport([stopped, row(2, failing('a.test.ts'))]);
    expect(report).not.toContain('Missed:');
    expect(report).toContain('  Not known: #1 b.test.ts did not finish, and selection would have skipped it');
    expect(report).toContain('on 0 of the 1 pull request ');
    expect(report).toContain('1 pull request is left out of the rate');
    expect(report).toContain('Each may be a missed failure: a file that throws in a hook or while it loads does not finish, and neither does one a suite never reached because it stopped at its first failure. Read the run of each file marked `Not known`.');
  });

  it('says a skipped file is not known when the run failed and stopped before reaching it', () => {
    const report = trialReport([row(1, { ...failing('a.test.ts'), ran: { 'a.test.ts': 100 } })]);
    expect(report).toContain('  Not known: #1 b.test.ts did not finish');
    expect(report).toContain('says nothing yet about how often selection misses a failure');
  });

  it('names every skipped file that did not finish, one to a line', () => {
    const selection = { skip: ['b.test.ts', 'c.test.ts'] };
    const report = trialReport([row(1, { ...failing('a.test.ts'), selection, ran: { 'a.test.ts': 100 } })]);
    expect(report).toContain('  Not known: #1 b.test.ts did not finish, and selection would have skipped it\n  Not known: #1 c.test.ts did not finish, and selection would have skipped it\n');
  });

  it('counts the miss a run did see, whatever else did not finish', () => {
    const selection = { skip: ['b.test.ts', 'c.test.ts'] };
    expect(trialReport([row(1, { ...failing('b.test.ts'), selection })])).toContain('on 1 of the 1 pull request ');
  });

  it('says how many files recorded no time, and which versions selected', () => {
    const report = trialReport([row(1), row(2, { version: '1.1.0', ran: { 'a.test.ts': 100, 'b.test.ts': null } })]);
    expect(report).toContain('60.0% of the test time (300 ms of 500 ms). 1 test file recorded no time and is left out of the time.');
    expect(report).toContain('Versions 1.0.0, 1.1.0 computed the selections.');
  });
});
