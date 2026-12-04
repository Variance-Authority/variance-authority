import { describe, expect, it } from 'vitest';
import {
  attemptsOfCases, decodeRecordedAttempts, encodeRecordedAttempts, endedDifferently, frameIn, layAttempts, readableAttempts, retriedAttempts,
  type RecordedAttempt,
} from './attempts-record.js';

const failed = (id: string, attempt: number): RecordedAttempt =>
  ({ case: id, attempt, ended: 'failed', duration: 12, message: 'expected 1 to be 2', frame: 'test/a.test.ts:7' });
const passed = (id: string, attempt: number): RecordedAttempt => ({ case: id, attempt, ended: 'passed', duration: 3 });
const index = ['a', 'b', 'c', 'gone'];
const laid = (bytes: Uint8Array | undefined, cases: readonly string[] = ['a', 'b', 'c']) => (bytes === undefined ? undefined : decodeRecordedAttempts(bytes, cases));
const kept = (rows: readonly RecordedAttempt[], cases: readonly string[] = index) => decodeRecordedAttempts(encodeRecordedAttempts(rows, cases), cases);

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
    expect(decodeRecordedAttempts(bytes, cases)).toEqual(rows.toSorted((x, y) => (x.case < y.case ? -1 : 1)));
  });

  it('refuses an attempt of a case the index does not hold', () => {
    expect(() => encodeRecordedAttempts([failed('z', 1)], index)).toThrow('an attempt names a case the index does not hold: z');
  });

  it('refuses a section of another layout or version, one laid over another index, and an attempt that names no attempt and ending', () => {
    expect(() => decodeRecordedAttempts(Buffer.from('{"version":1,"attempts":[]}\n'), [])).toThrow('is not one this build reads');
    expect(() => decodeRecordedAttempts(encodeRecordedAttempts([], ['a', 'b']), ['a'])).toThrow('was laid over another case index');
    const section = (body: object) => Buffer.concat([Buffer.of(0), Buffer.from(JSON.stringify(body))]);
    expect(() => decodeRecordedAttempts(section({ version: 3, cases: [] }), [])).toThrow('is not version 2');
    for (const attempt of [{ attempt: 0, ended: 'passed' }, { attempt: 1 }]) {
      expect(() => decodeRecordedAttempts(section({ version: 2, cases: [[attempt]] }), ['a']))
        .toThrow('holds a row that names no case, attempt and ending');
    }
  });

  it('reads as not kept when it is absent, unreadable or has no index to read it against, and as kept with no row when the runner reported none', () => {
    expect(readableAttempts(undefined, index)).toBeUndefined();
    expect(readableAttempts(Buffer.from('{"version":2}'), index)).toBeUndefined();
    expect(readableAttempts(encodeRecordedAttempts([], index), undefined)).toBeUndefined();
    expect(readableAttempts(encodeRecordedAttempts([], index), ['a'])).toBeUndefined();
    expect(readableAttempts(encodeRecordedAttempts([], index), index)).toEqual([]);
  });
});

describe('the attempts a run lays', () => {
  const cases = () => ['a', 'b', 'c'];

  it('replaces the attempts of a case that ran, keeps those of a case that did not, and drops a case the index lost', () => {
    const prior = [failed('a', 1), passed('a', 2), failed('b', 1), passed('b', 2), failed('gone', 1), passed('gone', 2)];
    expect(laid(layAttempts(prior, [failed('c', 1), failed('c', 2)], cases, ['a', 'c'])))
      .toEqual([failed('b', 1), passed('b', 2), failed('c', 1), failed('c', 2)]);
  });

  it('writes a section with no row for a run that kept attempts and retried nothing, and none for a run that kept none', () => {
    expect(laid(layAttempts(undefined, [], cases, ['a', 'b', 'c']))).toEqual([]);
    expect(layAttempts(undefined, undefined, cases, ['a'])).toBeUndefined();
  });

  it('does not lay what the run holds of a case it did not record, as a shard\'s seed carries it', () => {
    expect(laid(layAttempts([], [failed('a', 1), passed('a', 2), failed('b', 1), passed('b', 2)], cases, ['a'])))
      .toEqual([failed('a', 1), passed('a', 2)]);
  });

  it('refuses an attempt whose case the run did not record', () => {
    expect(() => layAttempts(undefined, [failed('z', 1), passed('z', 2)], cases, ['z']))
      .toThrow('an attempt names a case the run did not record: z');
  });
});

describe('a laid record that claims no more than was observed', () => {
  const cases = () => ['a', 'b'];
  const retried = [failed('a', 1), passed('a', 2), failed('b', 1), passed('b', 2)];

  it('has no section once a run that kept no attempts ran one of its cases: that case is not "not retried"', () => {
    expect(layAttempts(retried, undefined, cases, ['a'])).toBeUndefined();
  });

  it('has no section when a run that kept attempts carries cases of a record that kept none', () => {
    expect(layAttempts(undefined, [failed('a', 1), passed('a', 2)], cases, ['a'])).toBeUndefined();
    expect(laid(layAttempts(undefined, [failed('a', 1), passed('a', 2)], cases, ['a', 'b']), cases())).toEqual([failed('a', 1), passed('a', 2)]);
  });
});

describe('the frame of a checkout whose path a URL escapes', () => {
  it('is found under the path as the disk spells it', () => {
    const stack = 'Error: boom\n    at file:///private/tmp/pr1322%20space/failure.mjs:2:15';
    expect(frameIn(stack, '/private/tmp/pr1322 space')).toBe('failure.mjs:2');
  });
});

describe('the attempts of a retried case', () => {
  it('are those of a case that was entered more than once, a gap included', () => {
    expect(retriedAttempts([passed('once', 1), failed('twice', 1), passed('twice', 2), passed('gap', 2)]))
      .toEqual([passed('gap', 2), failed('twice', 1), passed('twice', 2)]);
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
