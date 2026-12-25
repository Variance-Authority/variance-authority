import { describe, expect, it } from 'vitest';
import type { ExecutionNarrowing } from '@variance-authority/sense/narrowing';
import { skippableTests } from './select.js';
import { jsonOf } from './select-json.js';
import { startedNotes } from './select-notes.js';

/** What the run says about the tests it leaves out though each started a Node program selection cannot read. */

const read = (over: Partial<ExecutionNarrowing>): ExecutionNarrowing =>
  ({ whole: [], entered: [], unread: [], stale: [], because: [], ...over });

const TOOL = { caller: 'test/helper.ts', program: 'bin/tool' };
const INLINE = { caller: 'test/a.test.ts', program: null };

describe('the notes about started programs', () => {
  it('names the tests not run, the module that starts the program, and the declaration that would connect them', () => {
    const started = [TOOL];
    expect(startedNotes(read({ unfollowed: [{ test: 'test/a.test.ts', started }, { test: 'test/b.test.ts', started }] }))).toEqual([
      'test/a.test.ts and test/b.test.ts are not run for this change: test/helper.ts starts bin/tool, whose imports selection cannot all read; ' +
        'a `/// <depends>` in test/helper.ts, naming the source the program loads, makes a change there run them',
    ]);
  });

  it('says so of a program that has no file', () => {
    expect(startedNotes(read({ unfollowed: [{ test: 'test/a.test.ts', started: [INLINE] }] }))).toEqual([
      'test/a.test.ts is not run for this change: test/a.test.ts starts a program with no file in the source, whose imports selection cannot all read; ' +
        'a `/// <depends>` in test/a.test.ts, naming the source the program loads, makes a change there run it',
    ]);
  });

  it('asks for no declaration where one stands, and says it is all that is followed', () => {
    expect(startedNotes(read({ unfollowed: [{ test: 'test/a.test.ts', started: [{ ...TOOL, declared: true }] }] }))).toEqual([
      'test/a.test.ts is not run for this change: test/helper.ts starts bin/tool, whose imports selection cannot all read, ' +
        'so only the source a `/// <depends>` already names is followed',
    ]);
  });

  it('names the programs nobody declared anything for first', () => {
    const declared = Array.from({ length: 5 }, (_, at) => ({ test: `test/${at}.test.ts`, started: [{ ...INLINE, caller: `test/${at}.test.ts`, declared: true as const }] }));
    const notes = startedNotes(read({ unfollowed: [...declared, { test: 'test/z.test.ts', started: [INLINE] }] }));
    expect(notes[0]).toContain('test/z.test.ts is not run');
    expect(notes[5]).toContain('1 more started program');
  });

  it('names five programs and counts the rest', () => {
    const unfollowed = Array.from({ length: 7 }, (_, at) => ({ test: `test/${at}.test.ts`, started: [{ ...INLINE, caller: `test/${at}.test.ts` }] }));
    const notes = startedNotes(read({ unfollowed }));
    expect(notes).toHaveLength(6);
    expect(notes[5]).toBe('2 more started programs leave tests that are not run for this change; `--format json` names each');
  });

  it('says nothing of a test the change entered, which is selected for that', () => {
    const entered = ['test/a.test.ts'];
    expect(startedNotes(read({ entered, unfollowed: [{ test: 'test/a.test.ts', started: 'unwatched' }] }))).toEqual([]);
  });

  it('says which tests nobody watched, and how many ran where nobody can', () => {
    expect(startedNotes(read({ unfollowed: [{ test: 'test/a.test.ts', started: 'unwatched' }], unwatchable: 2 }))).toEqual([
      "test/a.test.ts was not watched for the Node programs a test starts, so it cannot be ruled out until this version's recorder records it",
      '2 test files ran where a started Node program cannot be seen, so a change to what such a program loads selects them only by its other evidence',
    ]);
  });
});

const answered = (narrowing: Partial<ExecutionNarrowing>) =>
  skippableTests({ at: 'coverage.bin', commit: 'c0ffee', ground: { kind: 'read', narrowing: read(narrowing) } });

it('leaves every recorded test out where each started a program selection cannot read, and names each', () => {
  const whole = Array.from({ length: 6 }, (_, at) => `test/${at}.test.ts`);
  const unfollowed = whole.map((test) => ({ test, started: [{ caller: test, program: null }] }));
  const said = answered({ whole, unfollowed });
  expect(said.skip).toEqual(whole);
  expect(said.widened).toBeUndefined();
  expect(JSON.parse(JSON.stringify(jsonOf(said)))).toMatchObject({ skip: whole, unfollowed });
});

it('a run of rows from before starts were recorded holds no whole observation', () => {
  const unfollowed = [{ test: 'test/a.test.ts', started: 'unwatched' as const }];
  expect(answered({ incomplete: ['test/a.test.ts'], unfollowed })).toMatchObject({
    skip: [],
    unfollowed,
    widened: 'the journal holds no whole observation of any test file',
    because: 'nothing recorded whole, so every test file runs',
  });
});

it('an answer from a journey file says it holds no started programs', () => {
  const said = skippableTests({ at: 'journeys.bin', given: true, ground: { kind: 'read', narrowing: read({ whole: ['test/a.test.ts'] }) } });
  expect(said.notes).toContainEqual(expect.stringContaining('a journey file does not hold which Node programs a test started'));
});
