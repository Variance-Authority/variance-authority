import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { recordedAttempts, retriedIn } from './recorded-attempts.js';
import type { RecordedAttempt } from './test-selection/attempts-record.js';
import { attemptsSection } from './test-selection/__fixtures__/attempts.js';
import { encodeReadings } from './test-selection/__fixtures__/readings.js';
import { withCaseSections } from './test-selection/case-record.js';
import { commitRunsFile } from './test-selection/commit-runs-read.js';
import { commitRunsText } from './test-selection/commit-runs-text.js';
import { encodeExecutionIndex } from './test-selection/execution-format.js';
import { encodeAsSetExecutionIndex } from './test-selection/execution-set-format.js';
import { encodeTestCoverage } from './test-selection/format.js';
import { testCoverageFile } from './test-selection/record-location.js';
import type { ExecutionIndex } from './test-selection/reverse.js';

/**
 * The reading `variance ask retried-tests` is made of: the cases a recorded
 * run entered more than once, and which of them ended differently from one
 * attempt to the next.
 */

const COMMIT = 'f'.repeat(40);
const LANDED = '2026-10-01T12:00:00.000Z';
const CASES: ExecutionIndex = {
  tests: [
    { id: 'a', file: 'test/a.test.ts', name: 'pays > twice', duration: 30, limit: 5_000 },
    { id: 'b', file: 'test/a.test.ts', name: 'never pays', duration: 20 },
    { id: 'c', file: 'test/b.test.ts', name: 'ran once', duration: 5, limit: 5_000 },
  ],
  modules: [],
};
const failed = (id: string, attempt: number): RecordedAttempt =>
  ({ case: id, attempt, ended: 'failed', duration: 12, message: 'expected 1 to be 2', frame: 'test/a.test.ts:7' });
const passed = (id: string, attempt: number): RecordedAttempt => ({ case: id, attempt, ended: 'passed', duration: 3 });

let root: string;

beforeEach(() => {
  vi.stubEnv('VARIANCE_AUTHORITY_CACHE', mkdtempSync(join(tmpdir(), 'va-attempts-cache-')));
  root = mkdtempSync(join(tmpdir(), 'va-attempts-'));
  execFileSync('git', ['init', '--quiet', root]);
});

afterEach(() => {
  vi.unstubAllEnvs();
});

function record(attempts?: readonly RecordedAttempt[] | Uint8Array, cases: ExecutionIndex | null = CASES, suite?: string): string {
  const at = testCoverageFile(root, { suite });
  mkdirSync(dirname(at), { recursive: true });
  const bytes = encodeTestCoverage({ version: 3, instrumentation: 'fixture-instrumentation', commit: COMMIT, tests: [], modules: [] });
  writeFileSync(at, cases === null ? bytes : withCaseSections(bytes, {
    index: encodeExecutionIndex(cases),
    ...(attempts === undefined ? {} : { attempts: attempts instanceof Uint8Array ? attempts : attemptsSection(attempts, cases.tests.map((test) => test.id)) }),
  }));
  writeFileSync(commitRunsFile(at), commitRunsText({ commit: COMMIT, latest: LANDED, runs: 1, landings: [] }));
  return at;
}

describe('the recorded cases whose attempts ended differently', () => {
  it('lists a case that failed and then passed with each attempt, its limit and the record it was read from', () => {
    const at = record([failed('a', 1), passed('a', 2), failed('b', 1), failed('b', 2), passed('c', 1)]);

    expect(recordedAttempts(root, 10)).toEqual([{
      recording: at,
      origin: 'own',
      commit: COMMIT,
      landed: LANDED,
      differed: [{
        file: 'test/a.test.ts',
        name: 'pays > twice',
        limit: 5_000,
        attempts: [
          { attempt: 1, ended: 'failed', duration: 12, message: 'expected 1 to be 2', frame: 'test/a.test.ts:7' },
          { attempt: 2, ended: 'passed', duration: 3 },
        ],
      }],
      differing: 1,
      retried: 2,
      cases: 3,
    }]);
  });

  it('shows at most the number asked for, in path and then name order, and counts them all', () => {
    record([failed('b', 1), passed('b', 2), failed('a', 1), passed('a', 2)]);

    const [suite] = recordedAttempts(root, 1);

    expect(suite).toMatchObject({ differed: [{ name: 'never pays' }], differing: 2, retried: 2 });
  });

  it('counts a case whose earlier attempt left no row as one that ended differently', () => {
    // The worker that ran attempt 1 died before it could say how the attempt ended.
    record([passed('a', 2)]);

    expect(recordedAttempts(root, 10)[0]).toMatchObject({ differed: [{ name: 'pays > twice', attempts: [{ attempt: 2 }] }], differing: 1, retried: 1 });
  });

  it('answers with no case for a run that kept attempts and retried none, each case ended once', () => {
    record([failed('b', 1), passed('c', 1)]);

    expect(recordedAttempts(root, 10)[0]).toMatchObject({ differed: [], differing: 0, retried: 0, cases: 3 });
  });

  it('says attempts were not kept of a record written before they were, rather than that no case was retried', () => {
    const at = record(undefined);

    const [suite] = recordedAttempts(root, 10);

    expect(suite).toEqual({ recording: at, origin: 'own', commit: COMMIT, landed: LANDED, unkept: true });
  });

  it('says why of a record with no case index, and of a checkout that recorded nothing', () => {
    const at = record(undefined, null);
    expect(recordedAttempts(root, 10)).toEqual([{ recording: at, origin: 'own', unread: 'no run kept its cases there' }]);

    const empty = mkdtempSync(join(tmpdir(), 'va-attempts-none-'));
    execFileSync('git', ['init', '--quiet', empty]);
    expect(recordedAttempts(empty, 10)).toEqual([{ recording: testCoverageFile(empty), origin: 'own', unread: 'nothing is recorded there' }]);
  });

  it('answers each declared suite from its own record', () => {
    writeFileSync(join(root, 'variance.config.json'), JSON.stringify({ suites: { unit: { kind: 'unit' }, site: { kind: 'e2e' } } }));
    const unit = record([failed('a', 1), passed('a', 2)], CASES, 'unit');
    const site = record(undefined, CASES, 'site');

    expect(recordedAttempts(root, 10)).toMatchObject([
      { suite: 'site', recording: site, unkept: true },
      { suite: 'unit', recording: unit, differing: 1, retried: 1 },
    ]);
  });

  it('reads attempts laid over another case index as not kept, never as another case\'s', () => {
    record(attemptsSection([failed('z', 1), passed('z', 2)], ['z']));

    expect(recordedAttempts(root, 10)[0]).toMatchObject({ unkept: true });
  });

  it('reads a section of the layout before this one as not kept, never as unread', () => {
    record(Buffer.from(`${JSON.stringify({ version: 1, attempts: [failed('a', 1), passed('a', 2)] })}\n`));

    expect(recordedAttempts(root, 10)[0]).toMatchObject({ unkept: true });
  });

  it('gives no retried cases of a record whose section this build does not read, as of one that kept none', () => {
    const v1 = record(Buffer.from(`${JSON.stringify({ version: 1, attempts: [failed('a', 1), passed('a', 2)] })}\n`));

    expect(retriedIn(readFileSync(v1))).toBeUndefined();
  });
});

describe('the recorded cases that passed in one run and threw in another over the same code', () => {
  /** A readings section keeping of each case one run per entry of `stopped`, each crossing nothing. */
  function readingsOf(kept: Readonly<Record<string, readonly boolean[]>>): Buffer {
    const text = (value: string) => [value.length, ...Buffer.from(value)];
    const ids = Object.keys(kept).sort();
    const own = (stopped: readonly boolean[]) => [0, stopped.length, ...stopped.flatMap((one) => [1, (one ? 3 : 1) | 4, 0])];
    return Buffer.from([ids.length, ...ids.flatMap((id) => [0, ...text(id), own(kept[id]!).length, ...own(kept[id]!)]), 0]);
  }
  function recordWithReadings(kept: Readonly<Record<string, readonly boolean[]>>, attempts?: readonly RecordedAttempt[]): void {
    const at = testCoverageFile(root);
    mkdirSync(dirname(at), { recursive: true });
    const bytes = encodeTestCoverage({ version: 3, instrumentation: 'fixture-instrumentation', commit: COMMIT, tests: [], modules: [] });
    writeFileSync(at, withCaseSections(bytes, {
      index: encodeAsSetExecutionIndex(CASES),
      readings: readingsOf(kept),
      ...(attempts === undefined ? {} : { attempts: attemptsSection(attempts, CASES.tests.map((test) => test.id)) }),
    }));
    writeFileSync(commitRunsFile(at), commitRunsText({ commit: COMMIT, latest: LANDED, runs: 2, landings: [] }));
  }

  it('lists a case whose readings hold both ends with how many runs read each', () => {
    recordWithReadings({ a: [false, true, true], b: [false, false] });

    expect(recordedAttempts(root, 10)[0]).toMatchObject({ ranBothWays: [{ file: 'test/a.test.ts', name: 'pays > twice', passed: 1, threw: 2 }], ranBothWaysTotal: 1 });
  });

  it('lists a case once when its attempts ended differently and its readings did too', () => {
    recordWithReadings({ a: [false, true] }, [failed('a', 1), passed('a', 2)]);

    expect(recordedAttempts(root, 10)[0]).toMatchObject({ differing: 1, ranBothWays: [], ranBothWaysTotal: 0 });
  });

  it('lists a case run once each way apart from one whose attempts differed while its runs agreed', () => {
    recordWithReadings({ a: [false, false], b: [false, true], c: [false] }, [failed('a', 1), passed('a', 2)]);

    expect(recordedAttempts(root, 10)[0]).toMatchObject({
      differing: 1,
      ranBothWays: [{ file: 'test/a.test.ts', name: 'never pays', passed: 1, threw: 1 }],
      ranBothWaysTotal: 1,
    });
  });

  it('compares the attempts of a case that failed and then passed, naming what only the failed one reached', () => {
    const cache = ['src/stock.ts', 'fromCache', 'fromCache', 1, 3, null] as const;
    const warehouse = ['src/stock.ts', 'fromWarehouse', 'fromWarehouse', 6, 8, null] as const;
    const at = record([failed('a', 1), passed('a', 2)]);
    writeFileSync(at, withCaseSections(encodeTestCoverage({ version: 3, instrumentation: 'fixture-instrumentation', commit: COMMIT, tests: [], modules: [] }), {
      index: encodeAsSetExecutionIndex(CASES),
      attempts: attemptsSection([failed('a', 1), passed('a', 2)], CASES.tests.map((test) => test.id)),
      readings: encodeReadings([['a', [{ count: 1, stopped: false, regions: [warehouse] }, { count: 1, stopped: true, regions: [cache] }]]], []),
    }));

    const [{ differed }] = recordedAttempts(root, 10) as [{ differed: readonly { compared?: unknown }[] }];
    expect(differed[0]!.compared).toMatchObject({
      passed: 1,
      threw: 1,
      onlyThrew: [{ file: 'src/stock.ts', name: 'fromCache', startLine: 1 }],
      onlyPassed: [{ file: 'src/stock.ts', name: 'fromWarehouse', startLine: 6 }],
    });
  });

  it('compares nothing of a retried case the record keeps no attempt readings of', () => {
    record([failed('a', 1), passed('a', 2)]);

    const [{ differed }] = recordedAttempts(root, 10) as [{ differed: readonly object[] }];
    expect(differed[0]).not.toHaveProperty('compared');
  });

  it('lists a case run both ways whose attempts differed too when the limit leaves it out of the attempts', () => {
    recordWithReadings({ a: [false, true], b: [false, true] }, [failed('a', 1), passed('a', 2), failed('b', 1), passed('b', 2)]);

    const [answer] = recordedAttempts(root, 1);
    const shown = answer && 'differed' in answer ? answer.differed?.map(({ name }) => name) : undefined;
    expect(shown).toHaveLength(1);
    expect(answer).toMatchObject({ differing: 2, ranBothWaysTotal: 1 });
    expect(answer && 'ranBothWays' in answer ? answer.ranBothWays?.map(({ name }) => name) : undefined)
      .toEqual(CASES.tests.filter((test) => test.id !== 'c').map((test) => test.name).filter((name) => !shown!.includes(name)));
  });

  it('says nothing of runs where the record keeps no readings', () => {
    record([failed('a', 1), passed('a', 2)]);

    expect(recordedAttempts(root, 10)[0]).not.toHaveProperty('ranBothWays');
  });
});
