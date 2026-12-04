import { describe, expect, it } from 'vitest';
import { attemptsKept, keptAttemptsOf, layAttempts, retriedRows } from './attempts-kept.js';
import type { RecordedAttempt } from './attempts-record.js';
import { attemptsSection } from './__fixtures__/attempts.js';
import { compress, TEXT } from './column-codec.js';
import { encodeAsSetExecutionIndex } from './execution-set-format.js';

const failed = (id: string, attempt: number): RecordedAttempt =>
  ({ case: id, attempt, ended: 'failed', duration: 12, message: 'expected 1 to be 2', frame: 'test/a.test.ts:7' });
const passed = (id: string, attempt: number): RecordedAttempt => ({ case: id, attempt, ended: 'passed', duration: 3 });
/** A case index of `cases` in row order, each of its own file `<id>.test.ts`. */
const indexOf = (cases: readonly string[]): Uint8Array =>
  encodeAsSetExecutionIndex({ tests: cases.map((id) => ({ id, file: `${id}.test.ts`, name: id, stopped: false })), modules: [] });
const section = (rows: readonly RecordedAttempt[], cases: readonly string[]) => attemptsSection(rows, cases);
/** What `bytes`, laid beside `cases`, holds of every case. */
const laid = (bytes: Uint8Array | undefined, cases: readonly string[]) => (bytes === undefined ? undefined : keptAttemptsOf(bytes, indexOf(cases), cases));
const written = (body: object) => compress(Buffer.from(`${JSON.stringify(body)}\n`), TEXT);

describe('whether a record kept attempts', () => {
  const cases = ['a', 'b'];

  it('is so of a section that reads against the index beside it, one with no row included', () => {
    expect(attemptsKept(section([], cases), indexOf(cases))).toBe(true);
    expect(laid(section([], cases), cases)).toEqual([]);
  });

  it('is not of a section absent, beside no index, laid over another, of a layout before this one, or damaged — never an error', () => {
    expect(attemptsKept(undefined, indexOf(cases))).toBe(false);
    expect(attemptsKept(section([], cases), undefined)).toBe(false);
    expect(attemptsKept(section([], cases), indexOf(['a']))).toBe(false);
    expect(attemptsKept(written({ version: 1, attempts: [] }), indexOf(cases))).toBe(false);
    expect(attemptsKept(written({ version: 3, cases: [null, null] }), indexOf(cases))).toBe(false);
    expect(attemptsKept(written({ version: 2, cases: [[{ attempt: 0, ended: 'passed' }], null] }), indexOf(cases))).toBe(false);
    expect(attemptsKept(written({ version: 2, cases: [[{ attempt: 1 }], null] }), indexOf(cases))).toBe(false);
    expect(attemptsKept(Buffer.from('{"version":2}'), indexOf(cases))).toBe(false);
    expect(retriedRows(written({ version: 1, attempts: [] }), indexOf(cases))).toBeUndefined();
    expect(keptAttemptsOf(section([], cases), indexOf(['a']), cases)).toBeUndefined();
  });
});

describe('the attempts of a retried case', () => {
  it('are those of a case that was entered more than once, a gap included, by row', () => {
    const cases = ['once', 'twice', 'gap'];
    const { case: _, ...gap } = passed('gap', 2);
    const { case: __, ...first } = failed('twice', 1);
    const { case: ___, ...second } = passed('twice', 2);
    expect(retriedRows(section([passed('once', 1), failed('twice', 1), passed('twice', 2), passed('gap', 2)], cases), indexOf(cases)))
      .toEqual([{ row: 1, attempts: [first, second] }, { row: 2, attempts: [gap] }]);
  });
});

describe('the attempts a run lays', () => {
  const cases = ['a', 'b', 'c'];
  const run = (rows: readonly RecordedAttempt[] | undefined, ran: readonly string[], over = cases) =>
    ({ ...(rows === undefined ? {} : { section: section(rows, over) }), index: indexOf(over), ran: [...ran] });

  it('replaces the attempts of a case that ran, keeps those of a case that did not, and drops a case the index lost', () => {
    const prior = [failed('a', 1), passed('a', 2), failed('b', 1), passed('b', 2), failed('gone', 1), passed('gone', 2)];
    const held = ['a', 'b', 'c', 'gone'];
    expect(laid(layAttempts(section(prior, held), indexOf(held), [run([failed('c', 1), failed('c', 2)], ['a', 'c'])], indexOf(cases)), cases))
      .toEqual([failed('b', 1), passed('b', 2), failed('c', 1), failed('c', 2)]);
  });

  it('writes a section with no row for a run that kept attempts and retried nothing, and none for a run that kept none', () => {
    expect(laid(layAttempts(undefined, undefined, [run([], cases)], indexOf(cases)), cases)).toEqual([]);
    expect(layAttempts(undefined, undefined, [run(undefined, ['a'])], indexOf(cases))).toBeUndefined();
  });

  it('does not lay what the run holds of a case it did not run, as a shard\'s seed carries it', () => {
    const prior = section([], cases);
    expect(laid(layAttempts(prior, indexOf(cases), [run([failed('a', 1), passed('a', 2), failed('b', 1), passed('b', 2)], ['a'])], indexOf(cases)), cases))
      .toEqual([failed('a', 1), passed('a', 2)]);
  });

  it('takes the cases a run ran from the test files it was handed', () => {
    const shard = { section: section([failed('a', 1), passed('a', 2), failed('b', 1)], cases), index: indexOf(cases), files: ['a.test.ts'] };
    expect(laid(layAttempts(section([], cases), indexOf(cases), [shard], indexOf(cases)), cases)).toEqual([failed('a', 1), passed('a', 2)]);
  });

  it('lays two runs\' attempts of one case as one, an attempt both report kept once, whichever run came first', () => {
    const twice = (first: readonly RecordedAttempt[], then: readonly RecordedAttempt[]) =>
      laid(layAttempts(undefined, undefined, [run(first, cases), run(then, ['a'])], indexOf(cases)), cases);
    expect(twice([failed('a', 1)], [passed('a', 1), passed('a', 2)])).toEqual([failed('a', 1), passed('a', 2)]);
    expect(twice([passed('a', 1), passed('a', 2)], [failed('a', 1)])).toEqual([failed('a', 1), passed('a', 2)]);
  });
});

describe('a laid record that claims no more than was observed', () => {
  const cases = ['a', 'b'];
  const retried = [failed('a', 1), passed('a', 2), failed('b', 1), passed('b', 2)];
  const run = (rows: readonly RecordedAttempt[] | undefined, ran: readonly string[]) =>
    ({ ...(rows === undefined ? {} : { section: section(rows, cases) }), index: indexOf(cases), ran: [...ran] });

  it('has no section once a run that kept no attempts ran one of its cases: that case is not "not retried"', () => {
    expect(layAttempts(section(retried, cases), indexOf(cases), [run(undefined, ['a'])], indexOf(cases))).toBeUndefined();
  });

  it('has no section when a run that kept attempts carries cases of a record that kept none, or one this build does not read', () => {
    expect(layAttempts(undefined, undefined, [run([failed('a', 1), passed('a', 2)], ['a'])], indexOf(cases))).toBeUndefined();
    expect(layAttempts(written({ version: 1, attempts: [] }), indexOf(cases), [run([failed('a', 1), passed('a', 2)], ['a'])], indexOf(cases))).toBeUndefined();
    expect(laid(layAttempts(undefined, undefined, [run([failed('a', 1), passed('a', 2)], ['a', 'b'])], indexOf(cases)), cases)).toEqual([failed('a', 1), passed('a', 2)]);
  });
});
