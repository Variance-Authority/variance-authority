import { describe, expect, it } from 'vitest';
import { keptAttemptsOf } from './attempts-kept.js';
import { attemptsOfCases, encodeRecordedAttempts, endedDifferently, frameIn, type RecordedAttempt } from './attempts-record.js';
import { encodeAsSetExecutionIndex } from './execution-set-format.js';

const failed = (id: string, attempt: number): RecordedAttempt =>
  ({ case: id, attempt, ended: 'failed', duration: 12, message: 'expected 1 to be 2', frame: 'test/a.test.ts:7' });
const passed = (id: string, attempt: number): RecordedAttempt => ({ case: id, attempt, ended: 'passed', duration: 3 });
const index = ['a', 'b', 'c', 'gone'];
/** A case index of `cases`, in row order. */
const indexOf = (cases: readonly string[]): Uint8Array =>
  encodeAsSetExecutionIndex({ tests: cases.map((id) => ({ id, file: 'a.test.ts', name: id, stopped: false })), modules: [] });
/** What the section `encodeRecordedAttempts` writes of `rows` reads back as, by case in row order. */
const kept = (rows: readonly RecordedAttempt[], cases: readonly string[] = index) =>
  keptAttemptsOf(encodeRecordedAttempts(rows, cases), indexOf(cases), cases);

describe('the attempts section', () => {
  it('reads back what it was written with, by case and then by attempt, whatever order the rows came in', () => {
    const rows = [passed('b', 2), failed('a', 1), failed('b', 1), passed('a', 2)];
    expect(kept(rows)).toEqual([failed('a', 1), passed('a', 2), failed('b', 1), passed('b', 2)]);
    expect(Buffer.from(encodeRecordedAttempts(rows, index))).toEqual(Buffer.from(encodeRecordedAttempts([...rows].reverse(), index)));
  });

  it('lays each case at its row of the index, compressed, so no row repeats the case\'s id', () => {
    const cases = Array.from({ length: 1000 }, (_, row) => `packages/a/src/deep/folder/file-${row % 40}.test.ts > the payment form > charges case ${row}`);
    const rows = cases.map((id, row) => ({ case: id, attempt: 1, ended: 'passed', duration: row % 90 }));
    const bytes = Buffer.from(encodeRecordedAttempts(rows, cases));
    expect(bytes.includes(cases[0]!)).toBe(false);
    expect(bytes.length).toBeLessThan(cases.length * 4);
    expect(keptAttemptsOf(bytes, indexOf(cases), cases)).toEqual(rows);
  });

  it('refuses an attempt of a case the index does not hold', () => {
    expect(() => encodeRecordedAttempts([failed('z', 1)], index)).toThrow('an attempt names a case the index does not hold: z');
  });

  it('refuses attempts past what the record keeps of its cases, which a reader would take for damage', () => {
    const rows = Array.from({ length: 400 }, (_, at) => ({ case: 'a', attempt: at + 1, ended: 'failed', message: 'x'.repeat(500) }));
    expect(() => encodeRecordedAttempts(rows, ['a'])).toThrow('past what the record keeps');
  });
});

describe('the frame of a checkout whose path a URL escapes', () => {
  it('is found under the path as the disk spells it', () => {
    const stack = 'Error: boom\n    at file:///private/tmp/pr1322%20space/failure.mjs:2:15';
    expect(frameIn(stack, '/private/tmp/pr1322 space')).toBe('failure.mjs:2');
  });
});

describe('the frame a failure names', () => {
  const stack = [
    'AssertionError: expected 1 to be 2',
    '    at Proxy.<anonymous> (/repo/node_modules/chai/index.js:10:5)',
    '    at helper (file:///repo/test/helpers.ts:4:9)',
    '    at /repo/test/a.test.ts:7:22',
  ].join('\n');

  it('is the first one inside the checkout and outside node_modules, as a path from the root and a line', () => {
    expect(frameIn(stack, '/repo')).toBe('test/helpers.ts:4');
    expect(frameIn('Error: x\n    at run (/elsewhere/a.js:1:1)', '/repo')).toBeUndefined();
    expect(frameIn(undefined, '/repo')).toBeUndefined();
  });

  it('is never the module the seam wrote into the checkout to wrap the case', () => {
    const wrapped = 'Error: timed out\n    at wrap (/repo/.variance-authority/test-selection-setup-1.mjs:50:3)';
    expect(frameIn(wrapped, '/repo')).toBeUndefined();
    expect(frameIn(`${wrapped}\n    at /repo/test/a.test.ts:7:22`, '/repo')).toBe('test/a.test.ts:7');
  });
});

describe('one attempt two shards both handed over', () => {
  it('is kept once, as the row whose JSON text sorts first by code unit, whichever shard came first', () => {
    const failed = { case: 'a.test.ts > flaky', attempt: 1, ended: 'failed', message: 'boom' };
    const passed = { case: 'a.test.ts > flaky', attempt: 1, ended: 'passed' };
    expect(kept([passed, failed], [failed.case])).toEqual([failed]);
    expect(kept([failed, passed], [failed.case])).toEqual([failed]);
  });
});

describe('the attempts of a run\'s cases, as a driver observed them', () => {
  it('join each case by the id the run gives it, keep the one end of a case that ran once, and take the colour off its message', () => {
    const stack = 'Error: boom\n    at /repo/tests/a.spec.ts:3:1';
    expect(attemptsOfCases([
      { file: 'tests/a.spec.ts', name: 'retried', id: '1', attempts: [
        { attempt: 2, ended: 'passed', duration: 5 },
        { attempt: 1, ended: 'timedOut', duration: 30_000, message: '\u001b[31mboom\u001b[39m\nmore', stack },
      ] },
      { file: 'tests/a.spec.ts', name: 'once', id: '2', attempts: [{ attempt: 1, ended: 'passed', duration: 5 }] },
      { file: 'tests/a.spec.ts', name: 'unobserved', id: '3' },
    ], '/repo')).toEqual([
      { case: 'tests/a.spec.ts > once', attempt: 1, ended: 'passed', duration: 5 },
      { case: 'tests/a.spec.ts > retried', attempt: 1, ended: 'timedOut', duration: 30_000, message: 'boom\nmore', frame: 'tests/a.spec.ts:3' },
      { case: 'tests/a.spec.ts > retried', attempt: 2, ended: 'passed', duration: 5 },
    ]);
  });
});

describe('attempts that ended differently', () => {
  it('are two endings, or an attempt that left no row', () => {
    expect(endedDifferently([failed('a', 1), passed('a', 2)])).toBe(true);
    expect(endedDifferently([failed('a', 1), failed('a', 2)])).toBe(false);
    expect(endedDifferently([passed('a', 2)])).toBe(true);
    expect(endedDifferently([])).toBe(false);
  });
});
