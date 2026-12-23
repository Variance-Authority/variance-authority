import { describe, expect, it } from 'vitest';
import type { ExecutionNarrowing } from '@variance-authority/sense/narrowing';
import { skippableTests } from './select.js';
import { startedNotes } from './select-notes.js';

/** What the run says about the tests it keeps because each started a Node program. */

const read = (over: Partial<ExecutionNarrowing>): ExecutionNarrowing =>
  ({ whole: [], entered: [], unread: [], stale: [], because: [], ...over });

describe('the notes about started programs', () => {
  it('names the tests, the module that starts the program, and the line that would let selection follow it', () => {
    const started = [{ caller: 'test/helper.ts', program: 'src/cli.ts' }];
    expect(startedNotes(read({ unfollowed: [{ test: 'test/a.test.ts', started }, { test: 'test/b.test.ts', started }] }))).toEqual([
      'test/a.test.ts and test/b.test.ts run because test/helper.ts starts src/cli.ts, a Node process the record did not follow; ' +
        '`/// <depends path="../src/cli.ts" />` in test/helper.ts lets selection follow it',
    ]);
  });

  it('writes the path of a program beside its caller as a relative one', () => {
    expect(startedNotes(read({ unfollowed: [{ test: 'test/a.test.ts', started: [{ caller: 'test/a.test.ts', program: 'test/worker.mjs' }] }] })))
      .toEqual([expect.stringContaining('`/// <depends path="./worker.mjs" />` in test/a.test.ts lets selection follow it')]);
  });

  it('says a program with no file is declared by what it loads', () => {
    expect(startedNotes(read({ unfollowed: [{ test: 'test/a.test.ts', started: [{ caller: 'test/a.test.ts', program: null }] }] }))).toEqual([
      'test/a.test.ts runs because test/a.test.ts starts a program with no file in the source, a Node process the record did not follow; ' +
        '`/// <depends path="…" />` in test/a.test.ts names what the program loads',
    ]);
  });

  it('names five programs and counts the rest', () => {
    const unfollowed = Array.from({ length: 7 }, (_, at) => ({ test: `test/${at}.test.ts`, started: [{ caller: `test/${at}.test.ts`, program: null }] }));
    const notes = startedNotes(read({ unfollowed }));
    expect(notes).toHaveLength(6);
    expect(notes[5]).toBe('2 more started programs keep their tests in the run; `--format json` names each');
  });

  it('says nothing of a test the change entered, which runs for that', () => {
    expect(startedNotes(read({ entered: ['test/a.test.ts'], unfollowed: [{ test: 'test/a.test.ts', started: 'unwatched' }] }))).toEqual([]);
  });

  it('says which tests nobody watched, and how many ran where nobody can', () => {
    expect(startedNotes(read({ unfollowed: [{ test: 'test/a.test.ts', started: 'unwatched' }], unwatchable: 2 }))).toEqual([
      'test/a.test.ts was not watched for the Node programs a test starts, so it runs until a recording watches it',
      '2 test files ran where a started Node program cannot be seen, so a change to what such a program loads selects them only by its other evidence',
    ]);
  });
});

it('a run with no test left to rule out says the started programs are why', () => {
  const unfollowed = [{ test: 'test/a.test.ts', started: 'unwatched' as const }];
  const said = skippableTests({ at: 'coverage.bin', commit: 'c0ffee', ground: { kind: 'read', narrowing: read({ incomplete: ['test/a.test.ts'], unfollowed }) } });
  expect(said).toMatchObject({
    skip: [],
    unfollowed,
    widened: 'every test file recorded whole may have started a Node program the record did not follow',
    because: 'what the started programs load is unknown, so every test file runs',
  });
});

it('an answer from a journey file says it holds no started programs', () => {
  const said = skippableTests({ at: 'journeys.bin', given: true, ground: { kind: 'read', narrowing: read({ whole: ['test/a.test.ts'] }) } });
  expect(said.notes).toContainEqual(expect.stringContaining('a journey file does not hold which Node programs a test started'));
});
