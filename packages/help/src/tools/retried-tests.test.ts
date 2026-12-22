import type { RecordedAttempts } from '@variance-authority/sense/recorded';
import { describe, expect, it } from 'vitest';
import { formatRetried, retriedTests } from './retried-tests.js';

const NOW = Date.parse('2026-10-04T12:00:00Z');
const READ = { recording: '/cache/coverage.bin', origin: 'own', commit: 'f'.repeat(40), landed: '2026-10-01T12:00:00.000Z' } as const;
const RECORD = "Read this checkout's record at ffffffffffff, landed 3 days ago, /cache/coverage.bin.";
const printed = (suites: readonly RecordedAttempts[]): string => formatRetried(suites, NOW);

describe('the recorded cases whose attempts ended differently, as printed', () => {
  it('lists the case with each attempt as its runner said it ended, its limit, and the record it was read from', () => {
    expect(printed([{
      ...READ,
      differed: [{
        file: 'test/a.test.ts',
        name: 'pays > twice',
        limit: 5_000,
        attempts: [
          { attempt: 1, ended: 'failed', duration: 1250, message: 'expected 1 to be 2\n  at somewhere', frame: 'test/a.test.ts:7' },
          { attempt: 2, ended: 'passed', duration: 3 },
        ],
      }],
      differing: 1,
      retried: 3,
      cases: 40,
    }])).toBe([
      RECORD,
      '',
      'Ended differently across attempts:',
      '  test/a.test.ts  pays > twice  (limit 5.0 s)',
      '    attempt 1  failed  1.3 s  test/a.test.ts:7  expected 1 to be 2',
      '    attempt 2  passed  3 ms',
      '1 of 1 case(s) shown; 2 other retried case(s) ended the same way every attempt.',
    ].join('\n'));
  });

  it('names what only the attempts that threw reached, and what they reached under another test line', () => {
    const region = (name: string, startLine: number) => ({ file: 'src/stock.ts', name, path: 'entry', startLine, endLine: startLine + 2 });
    expect(printed([{
      ...READ,
      differed: [{
        file: 'test/stock.test.ts',
        name: 'reads the stock',
        attempts: [{ attempt: 1, ended: 'failed' }, { attempt: 2, ended: 'passed' }],
        compared: {
          file: 'test/stock.test.ts',
          name: 'reads the stock',
          passed: 1,
          threw: 1,
          onlyPassed: [region('fromWarehouse', 6)],
          onlyThrew: [region('fromCache', 1), region('stale', 10)],
          moved: [{ region: region('inStock', 12), passed: { line: 9 }, threw: { line: 9, hook: true } }],
          unsteady: 0,
          single: true,
        },
      }],
      differing: 1,
      retried: 1,
      cases: 40,
    }])).toBe([
      RECORD,
      '',
      'Ended differently across attempts:',
      '  test/stock.test.ts  reads the stock',
      '    attempt 1  failed',
      '    attempt 2  passed',
      '    one run on a side: what differs below may be a run that went another way, not the outcome',
      '    reached only when it threw: fromCache  src/stock.ts:1-3, and 1 more',
      '    reached only when it passed: fromWarehouse  src/stock.ts:6-8',
      '    charged to a hook only when it threw: inStock  src/stock.ts:12-14  line 9 when it passed, line 9, in a hook when it threw',
      "    compare them: variance story --compare outcome --file test/stock.test.ts --name 'reads the stock'",
      '1 of 1 case(s) shown.',
    ].join('\n'));
  });

  it('says no region or charge separates attempts that reached the same code, how many runs it read, and names the story that would', () => {
    expect(printed([{
      ...READ,
      differed: [{
        file: 'test/stock.test.ts',
        name: 'reads the stock',
        attempts: [{ attempt: 1, ended: 'failed' }, { attempt: 2, ended: 'passed' }],
        compared: { file: 'test/stock.test.ts', name: 'reads the stock', passed: 1, threw: 1, onlyPassed: [], onlyThrew: [], moved: [], unsteady: 0, single: true },
      }],
      differing: 1,
      retried: 1,
      cases: 40,
    }])).toBe([
      RECORD,
      '',
      'Ended differently across attempts:',
      '  test/stock.test.ts  reads the stock',
      '    attempt 1  failed',
      '    attempt 2  passed',
      '    no region or test-line charge separates the runs that passed from those that threw, these attempts among them, one run on a side; run it with VARIANCE_AUTHORITY_STORY=1 to record what each did, then compare them: ' +
        "variance story --compare outcome --file test/stock.test.ts --name 'reads the stock'",
      '1 of 1 case(s) shown.',
    ].join('\n'));
  });

  it('says nothing separates attempts whose difference differs between readings of one outcome too, and names the story that would', () => {
    expect(printed([{
      ...READ,
      differed: [{
        file: 'test/stock.test.ts',
        name: 'reads the stock',
        attempts: [{ attempt: 1, ended: 'failed' }, { attempt: 2, ended: 'passed' }],
        compared: { file: 'test/stock.test.ts', name: 'reads the stock', passed: 2, threw: 1, onlyPassed: [], onlyThrew: [], moved: [], unsteady: 2, single: true },
      }],
      differing: 1,
      retried: 1,
      cases: 40,
    }])).toBe([
      RECORD,
      '',
      'Ended differently across attempts:',
      '  test/stock.test.ts  reads the stock',
      '    attempt 1  failed',
      '    attempt 2  passed',
      '    nothing separates the outcomes: whatever differs between them differs between runs of one outcome too',
      '    left out, because they differ between runs of one outcome as well: 2 regions',
      "    run it with VARIANCE_AUTHORITY_STORY=1 to record what each did, then compare them: variance story --compare outcome --file test/stock.test.ts --name 'reads the stock'",
      '1 of 1 case(s) shown.',
    ].join('\n'));
  });

  it('names the suite, leaves out a limit and a duration nobody recorded, and counts what it did not show', () => {
    expect(printed([{
      ...READ,
      suite: 'unit',
      differed: [{ file: 'test/a.test.ts', name: 'pays', attempts: [{ attempt: 1, ended: 'timedOut' }, { attempt: 2, ended: 'passed' }] }],
      differing: 4,
      retried: 4,
      cases: 40,
    }])).toBe([
      "Suite unit read this checkout's record at ffffffffffff, landed 3 days ago, /cache/coverage.bin.",
      '',
      'Ended differently across attempts, suite unit:',
      '  test/a.test.ts  pays',
      '    attempt 1  timedOut',
      '    attempt 2  passed',
      '1 of 4 case(s) shown.',
    ].join('\n'));
  });

  it('says no case ran more than once, and says retried cases that ended the same way apart from that', () => {
    expect(printed([{ ...READ, differed: [], differing: 0, retried: 0, cases: 40 }]))
      .toBe(`${RECORD}\n\nEnded differently across attempts: none; no case of the 40 recorded ran more than once.`);
    expect(printed([{ ...READ, differed: [], differing: 0, retried: 2, cases: 40 }]))
      .toBe(`${RECORD}\n\nEnded differently across attempts: none; the 2 retried case(s) ended the same way every attempt.`);
  });

  it('says attempts were not kept, never that no case was retried, and promises nothing of the next run', () => {
    expect(printed([{ ...READ, unkept: true }])).toBe(
      `${RECORD}\n\nEnded differently across attempts: attempts were not kept in /cache/coverage.bin, so it does not say whether a case was retried. ` +
        'A run keeps them when its runner reports each attempt, every shard of it kept them, and so did the record it carries cases from.',
    );
  });

  it('prints an attempt the record has no row of as unreported, in its place', () => {
    const differed = [{ file: 'e2e/pay.spec.ts', name: 'pays', attempts: [{ attempt: 2, ended: 'passed', duration: 3 }] }];
    expect(printed([{ ...READ, differed, differing: 1, retried: 1, cases: 4 }]).split('\n').slice(3, 6)).toEqual([
      '  e2e/pay.spec.ts  pays',
      '    attempt 1  ended unreported',
      '    attempt 2  passed  3 ms',
    ]);
  });

  it('says why a record was not read, each suite under its own name', () => {
    expect(printed([
      { suite: 'unit', recording: '/cache/suites/unit/coverage.bin', origin: 'own', unread: 'nothing is recorded there' },
      { suite: 'e2e', recording: '/cache/suites/e2e/coverage.bin', origin: 'own', unread: 'no run kept its cases there' },
    ])).toBe(
      'Ended differently across attempts, suite unit: none read from /cache/suites/unit/coverage.bin, nothing is recorded there.\n\n' +
        'Ended differently across attempts, suite e2e: none read from /cache/suites/e2e/coverage.bin, no run kept its cases there.',
    );
  });
});

describe('the recorded cases that passed in one run and threw in another, as printed', () => {
  it('lists each beside the attempts, with how many runs read each end and the command that compares them', () => {
    expect(printed([{
      ...READ,
      differed: [],
      differing: 0,
      retried: 0,
      cases: 40,
      ranBothWays: [{ file: 'test/a.test.ts', name: "pays > it's twice", passed: 1, threw: 2 }],
      ranBothWaysTotal: 3,
    }])).toBe([
      RECORD,
      '',
      'Ended differently across attempts: none; no case of the 40 recorded ran more than once.',
      '',
      'Ended differently across runs over the same code:',
      "  test/a.test.ts  pays > it's twice  passed 1 run, threw 2 runs",
      "    compare them: variance story --compare outcome --file test/a.test.ts --name 'pays > it'\\''s twice'",
      '1 of 3 case(s) shown.',
    ].join('\n'));
  });

  it('says no case ended both ways across the runs the record kept, and says nothing where it kept none', () => {
    expect(printed([{ ...READ, unkept: true, ranBothWays: [], ranBothWaysTotal: 0 }]).split('\n').at(-1))
      .toBe('Ended differently across runs over the same code: none; no case the record kept runs of passed in one and threw in another.');
    expect(printed([{ ...READ, differed: [], differing: 0, retried: 0, cases: 40 }])).not.toContain('across runs');
  });

  it('says no other case ended both ways across runs where the cases above by their attempts are left out of them', () => {
    const differed = [{ file: 'test/a.test.ts', name: 'pays > twice', attempts: [{ attempt: 1, ended: 'failed' as const }, { attempt: 2, ended: 'passed' as const }] }];
    expect(printed([{ ...READ, differed, differing: 1, retried: 1, cases: 40, ranBothWays: [], ranBothWaysTotal: 0 }]).split('\n').at(-1))
      .toBe('Ended differently across runs over the same code: none beyond the cases above; no other case the record kept runs of passed in one and threw in another.');
  });
});

describe('the question', () => {
  it('refuses to read a checkout its host did not name', () => {
    expect(() => retriedTests.run(undefined, {})).toThrow(/named no checkout/);
  });
});
