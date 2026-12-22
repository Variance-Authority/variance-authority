import type { DurationScope, RecordedCaseDurations, RecordedDurations } from '@variance-authority/sense/recorded';
import { describe, expect, it } from 'vitest';
import { spellingOf } from '@variance-authority/mcp/tools';
import { overOf, scopeOf, slowestTests } from './slowest-tests.js';
import { formatSlowest, spent } from './slowest-format.js';

const ANYWHERE = { unrecorded: [] };
const NO_CASES = { recording: '/cache/coverage.bin', unread: 'nothing is recorded there' };
const CASES_UNREAD = 'Slowest recorded test cases: none read from /cache/coverage.bin, nothing is recorded there.';
const NOW = Date.parse('2026-10-04T12:00:00Z');

const printed = (suites: readonly RecordedDurations[], scope: DurationScope = {}, over?: number): string =>
  formatSlowest(suites, scope, over, NOW);

/** A case index's reading, with nothing in it unless the test says. */
function read(cases: Partial<Extract<RecordedCaseDurations, { slowest: unknown }>>): RecordedCaseDurations {
  return {
    recording: '/cache/coverage.bin', slowest: [], closest: [], limited: 0, timed: 0, faster: 0, untimed: 0,
    scope: ANYWHERE, ...cases,
  };
}

/** A suite whose files are not the point of the test. */
function suite(cases: RecordedCaseDurations, record: object = {}): RecordedDurations {
  return {
    recording: '/cache/coverage.bin', origin: 'own', slowest: [], timed: 0, untimed: 0, scope: ANYWHERE, cases, ...record,
  };
}

describe('the slowest recorded test files, as printed', () => {
  it('lists each file with the duration its runner reported, and counts what it left out', () => {
    expect(printed([
      {
        suite: 'unit',
        recording: '/cache/suites/unit/coverage.bin',
        origin: 'own',
        slowest: [
          { file: 'test/b.test.ts', duration: 1250 },
          { file: 'test/a.test.ts', duration: 40 },
        ],
        timed: 5,
        untimed: 2,
        scope: ANYWHERE,
        cases: {
          recording: '/cache/suites/unit/coverage.bin',
          slowest: [{ file: 'test/b.test.ts', name: 'reads > twice', duration: 900 }],
          closest: [],
          limited: 0,
          timed: 8,
          faster: 0,
          untimed: 0,
          scope: ANYWHERE,
        },
      },
    ])).toBe([
      "Suite unit read this checkout's record, which names no commit, /cache/suites/unit/coverage.bin.",
      '',
      'Closest to their limit, suite unit: none of the 8 timed case(s) has a recorded limit, so they are listed by time alone.',
      '',
      'Slowest recorded test files, suite unit, as their runner timed them:',
      '  1.3 s  test/b.test.ts',
      '  40 ms  test/a.test.ts',
      '2 of 5 timed file(s) shown; 2 recorded file(s) have no duration.',
      '',
      'Slowest recorded test cases, suite unit, as their runner timed them:',
      '  900 ms  test/b.test.ts  reads > twice',
      '1 of 8 timed case(s) shown.',
    ].join('\n'));
  });

  it('says the recording holds no durations rather than listing nothing', () => {
    expect(printed([
      { recording: '/cache/coverage.bin', origin: 'own', slowest: [], timed: 0, untimed: 3, scope: ANYWHERE, cases: NO_CASES },
    ])).toBe(
      "Read this checkout's record, which names no commit, /cache/coverage.bin.\n\n" +
        'Slowest recorded test files: none of the 3 file(s) in /cache/coverage.bin has a recorded duration. ' +
        `The next recorded run stores what its runner reports.\n\n${CASES_UNREAD}`,
    );
  });

  it('says where it looked when nothing is recorded', () => {
    expect(printed([{ recording: '/cache/coverage.bin', origin: 'own', unread: 'nothing is recorded there', cases: NO_CASES }])).toBe(
      `Slowest recorded test files: none read from /cache/coverage.bin, nothing is recorded there.\n\n${CASES_UNREAD}`,
    );
  });

  it('names the scope it applied on the first line, and a `to` path with no row as unrecorded', () => {
    const answer = printed([{
      recording: '/cache/coverage.bin',
      origin: 'own',
      slowest: [{ file: 'test/b.test.ts', duration: 40 }],
      timed: 1,
      untimed: 0,
      scope: { declared: 3, entered: 1, unrecorded: ['src/gone.ts'] },
      cases: NO_CASES,
    }], { from: ['test'], to: ['src/read.ts', 'src/gone.ts'] });

    expect(answer.split('\n').slice(2, 6)).toEqual([
      'Slowest recorded test files, under test, that entered src/read.ts or src/gone.ts, as their runner timed them:',
      '  40 ms  test/b.test.ts',
      '1 of 1 timed file(s) shown.',
      'Unrecorded: `src/gone.ts` has no row in /cache/coverage.bin, which says nothing about whether a test enters it.',
    ]);
  });

  it('says which half of an empty scope matched nothing, never an empty table', () => {
    const empty = (scope: { declared?: number; entered?: number; unrecorded: readonly string[] }, asked: object) =>
      printed([{ recording: '/r', origin: 'own', slowest: [], timed: 0, untimed: 0, scope, cases: NO_CASES }], asked).split('\n')[2];

    expect(empty({ declared: 0, unrecorded: [] }, { from: ['lib'] }))
      .toBe('Slowest recorded test files, under lib: no recorded file in /r is declared under lib.');
    expect(empty({ entered: 0, unrecorded: [] }, { to: ['src/a.ts'] }))
      .toBe('Slowest recorded test files, that entered src/a.ts: no recorded file in /r entered src/a.ts.');
    expect(empty({ declared: 2, entered: 3, unrecorded: [] }, { from: ['lib'], to: ['src/a.ts'] }))
      .toBe('Slowest recorded test files, under lib, that entered src/a.ts: no recorded file under lib entered src/a.ts, in /r.');
    expect(empty({ entered: 0, unrecorded: ['src/a.ts'] }, { to: ['src/a.ts'] }))
      .toBe('Slowest recorded test files, that entered src/a.ts: /r holds no row at src/a.ts, so it cannot say which files entered it.');
  });

  it('ranks the files once for each class of machine they ran on, naming the machine, and counts what it left out once', () => {
    const answer = printed([{
      recording: '/cache/coverage.bin',
      origin: 'own',
      slowest: [{ file: 'test/b.test.ts', duration: 900 }, { file: 'test/c.test.ts', duration: 300 }],
      timed: 3,
      untimed: 1,
      machines: [
        { machine: { arch: 'x64', cores: 2, workers: 2 }, slowest: [{ file: 'test/b.test.ts', duration: 900 }], timed: 1 },
        { slowest: [{ file: 'test/c.test.ts', duration: 300 }, { file: 'test/a.test.ts', duration: 40 }], timed: 2 },
      ],
      scope: ANYWHERE,
      cases: NO_CASES,
    }]);

    expect(answer.split('\n').slice(2, 11)).toEqual([
      'Slowest recorded test files, on x64, 2 cores, 2 workers, as their runner timed them:',
      '  900 ms  test/b.test.ts',
      '1 of 1 timed file(s) shown.',
      '',
      'Slowest recorded test files, on a machine its run did not name, as their runner timed them:',
      '  300 ms  test/c.test.ts',
      '   40 ms  test/a.test.ts',
      '2 of 2 timed file(s) shown; 1 recorded file(s) have no duration.',
      '',
    ]);
    expect(answer.split('\n').at(-1)).toBe('Slowest recorded test cases, on 2 classes of machine together: none read from /cache/coverage.bin, nothing is recorded there.');
  });

  it('prints milliseconds under a second and tenths of a second above', () => {
    expect([0, 999, 1000, 12_345].map(spent)).toEqual(['0 ms', '999 ms', '1.0 s', '12.3 s']);
  });
});

describe('the record an answer read', () => {
  const said = (record: object): string | undefined =>
    printed([suite(NO_CASES, record)]).split('\n')[0];

  it('says whose record it is, at which commit, and when its latest run landed', () => {
    expect(said({ origin: 'mainline', commit: 'a'.repeat(40), landed: '2026-10-01T12:00:00Z' }))
      .toBe('Read the fetched mainline record at aaaaaaaaaaaa, landed 3 days ago, /cache/coverage.bin.');
    expect(said({ origin: 'primary', commit: 'b'.repeat(40), landed: '2026-10-04T11:30:00Z' }))
      .toBe("Read the primary checkout's record at bbbbbbbbbbbb, landed 30 minutes ago, /cache/coverage.bin.");
  });

  it('says so when the record holds no landing', () => {
    expect(said({ commit: 'c'.repeat(40) }))
      .toBe("Read this checkout's record at cccccccccccc, landed at a time the record does not hold, /cache/coverage.bin.");
  });
});

describe('the cases closest to their limit', () => {
  const closest = [
    { file: 'test/a.test.ts', name: 'nearly out', duration: 4_900, limit: 5_000 },
    { file: 'slow/b.test.ts', name: 'imports the world', duration: 40_000, limit: 60_000 },
  ];

  it('lists each as its run and its limit, before the files, and counts the cases with no limit', () => {
    const answer = printed([suite(read({ closest, limited: 2, timed: 3, slowest: closest }))]).split('\n');

    expect(answer.slice(2, 7)).toEqual([
      'Closest to their limit, each as run and limit:',
      '    4.9 s of 5.0 s  test/a.test.ts  nearly out',
      '  40.0 s of 60.0 s  slow/b.test.ts  imports the world',
      '2 of 2 limited case(s) shown; 1 timed case(s) have no recorded limit.',
      '',
    ]);
  });

  it('says a time asked for that tenths would move in milliseconds', () => {
    expect(printed([suite(read({ faster: 2 }))], {}, 4_960)).toContain('ran at least 4960 ms');
  });

  it('prints milliseconds where tenths would read a run as its whole limit', () => {
    const close = { file: 'test/a.test.ts', name: 'nearly', duration: 4_960, limit: 5_000 };

    expect(printed([suite(read({ closest: [close], limited: 1, timed: 1 }))])).toContain('4960 ms of 5000 ms');
  });

  it('names the absence on a record with no limits, and still lists the cases by time', () => {
    const slowest = [{ file: 'test/a.test.ts', name: 'old', duration: 900 }];

    const answer = printed([suite(read({ slowest, timed: 1 }))]);

    expect(answer).toContain('Closest to their limit: none of the 1 timed case(s) has a recorded limit, so they are listed by time alone.');
    expect(answer).toContain('  900 ms  test/a.test.ts  old');
  });
});

describe('cases over a time', () => {
  it('leaves the files out, says the time in each heading and counts what ran faster', () => {
    const slowest = [{ file: 'test/a.test.ts', name: 'slow', duration: 3_500, limit: 5_000 }];

    expect(printed([suite(read({ slowest, closest: slowest, limited: 1, timed: 1, faster: 4, untimed: 2 }))], { from: ['test'] }, 3_000).split('\n').slice(2)).toEqual([
      'Closest to their limit, under test, at least 3.0 s, each as run and limit:',
      '  3.5 s of 5.0 s  test/a.test.ts  slow',
      '1 of 1 limited case(s) shown.',
      '',
      'Slowest recorded test cases, under test, at least 3.0 s, as their runner timed them:',
      '  3.5 s  test/a.test.ts  slow',
      '1 of 1 timed case(s) shown; 4 ran faster; 2 recorded case(s) have no duration.',
    ]);
  });

  it('says none ran that long, rather than that the scope matched nothing', () => {
    expect(printed([suite(read({ faster: 4 }))], {}, 3_000).split('\n').slice(2)).toEqual([
      'Slowest recorded test cases, at least 3.0 s: none of the 4 timed case(s) ran at least 3.0 s.',
    ]);
  });

  it('reads seconds and milliseconds, and refuses anything else as the surface asked takes it', () => {
    const wire = spellingOf(undefined);
    expect(overOf({}, wire)).toBeUndefined();
    expect(['3s', '1.5s', '500ms'].map((over) => overOf({ over }, wire))).toEqual([3_000, 1_500, 500]);
    expect(() => overOf({ over: 'soon' }, wire)).toThrow('`over` takes a time such as `3s` or `500ms`; it was given `soon`.');
    expect(() => overOf({ over: '3' }, spellingOf({ shell: 'variance ask' })))
      .toThrow('`--over` takes a time such as `3s` or `500ms`; it was given `3`.');
  });
});

describe('how many rows it lists', () => {
  it('refuses a count that is not a whole number of rows, before it reads anything', () => {
    expect(() => slowestTests.run(undefined, { limit: 0 }, {})).toThrow(/takes a whole number of rows/);
  });

  it('declares the limit it reads in the schema the CLI and the server publish', () => {
    expect(slowestTests.inputSchema['properties']).toHaveProperty('limit.type', 'integer');
    expect(slowestTests.inputSchema['properties']).toHaveProperty('from.type', 'array');
    expect(slowestTests.inputSchema['properties']).toHaveProperty('to.type', 'array');
    expect(slowestTests.inputSchema['properties']).toHaveProperty('over.type', 'string');
  });
});

describe('the slowest statement of a listed case', () => {
  it('is one more line under the case: the file line, its time and its share of the case', () => {
    const slowest = [
      { file: 'test/a.test.ts', name: 'waits', duration: 1_400, times: [{ line: 10, time: 40 }, { line: 12, time: 1_204_000 }, { line: 11, time: 3_000 }] },
      { file: 'test/a.test.ts', name: 'uncut', duration: 250 },
      { file: 'test/b.test.ts', name: 'stopped', duration: 200, times: [{ line: 7, time: 230_000 }] },
      { file: 'test/c.test.ts', name: 'even', duration: 4, times: [{ line: 5, time: 1_999 }, { line: 6, time: 1_999 }] },
      { file: 'test/b.test.ts', name: 'quick', duration: 1, times: [{ line: 3, time: 2 }, { line: 4, time: 999 }] },
    ];

    const answer = printed([suite(read({ slowest, timed: 5 }))]).split('\n');

    // A case stopped among cases running at once is timed to where its file ended: never more than the whole case.
    // The slowest is read off every statement's time, the first reached among equals, from a millisecond, its share of the case
    // as `variance story` gives it: microseconds over the case's, before the time is rounded to print.
    expect(answer.slice(-10)).toEqual([
      'Slowest recorded test cases, as their runner timed them:',
      '   1.4 s  test/a.test.ts  waits',
      '          slowest statement test/a.test.ts:12, 1.2 s, 86% of the case',
      '  250 ms  test/a.test.ts  uncut',
      '  200 ms  test/b.test.ts  stopped',
      '          slowest statement test/b.test.ts:7, 230 ms, 100% of the case',
      '    4 ms  test/c.test.ts  even',
      '          slowest statement test/c.test.ts:5, 2 ms, 50% of the case',
      '    1 ms  test/b.test.ts  quick',
      '5 of 5 timed case(s) shown.',
    ]);
  });

  it('is under the case in each list that names it, when different cases top the two', () => {
    const near = { file: 'test/a.test.ts', name: 'near', duration: 900, limit: 1_000, times: [{ line: 4, time: 800_000 }] };
    const long = { file: 'test/b.test.ts', name: 'long', duration: 3_000, limit: 30_000, times: [{ line: 9, time: 1_500_000 }] };
    const bare = { file: 'test/c.test.ts', name: 'bare', duration: 500, limit: 1_000 };

    const answer = printed([suite(read({ closest: [near, bare, long], slowest: [long, near, bare], limited: 3, timed: 3 }))]);

    expect(answer.split('\n').slice(2, 9)).toEqual([
      'Closest to their limit, each as run and limit:',
      '  900 ms of 1.0 s  test/a.test.ts  near',
      '                   slowest statement test/a.test.ts:4, 800 ms, 89% of the case',
      '  500 ms of 1.0 s  test/c.test.ts  bare',
      '  3.0 s of 30.0 s  test/b.test.ts  long',
      '                   slowest statement test/b.test.ts:9, 1.5 s, 50% of the case',
      '3 of 3 limited case(s) shown.',
    ]);
    expect(answer).toContain('   3.0 s  test/b.test.ts  long\n          slowest statement test/b.test.ts:9, 1.5 s, 50% of the case');
  });

  it('says beside it what surrounded the statement as it ended, naming only the figures read', () => {
    const slowest = [
      { file: 'test/a.test.ts', name: 'renders', duration: 1_400, times: [{ line: 12, time: 1_204_000, load: 16.25, rss: 300, free: 0, added: 30_000 }] },
      { file: 'test/b.test.ts', name: 'node', duration: 200, times: [{ line: 7, time: 190_000, rss: 90, free: 2_048 }] },
    ];

    expect(printed([suite(read({ slowest, timed: 2 }))]).split('\n').slice(-5, -1)).toEqual([
      '   1.4 s  test/a.test.ts  renders',
      '          slowest statement test/a.test.ts:12, 1.2 s, 86% of the case; as it ended: load 16.25, RSS 300 MiB, 0 MiB free, 30000 nodes added',
      '  200 ms  test/b.test.ts  node',
      '          slowest statement test/b.test.ts:7, 190 ms, 95% of the case; as it ended: RSS 90 MiB, 2048 MiB free',
    ]);
  });
});

describe('where it looks', () => {
  it('reads a path or a list of them, and drops a leading `./`', () => {
    expect(scopeOf({})).toEqual({});
    expect(scopeOf({ from: './test', to: ['src/a.ts', ' ', 'src/b'] })).toEqual({ from: ['test'], to: ['src/a.ts', 'src/b'] });
  });

  it('refuses when the host named no checkout, rather than reading the working directory', () => {
    expect(() => slowestTests.run(undefined, {}, {})).toThrow(/named no checkout/);
  });
});
