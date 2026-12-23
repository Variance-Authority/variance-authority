import { describe, expect, it } from 'vitest';
import type { ExecutionNarrowing } from '@variance-authority/sense/narrowing';
import { skippableTests } from './select.js';
import { startedNotes } from './select-notes.js';

/** What the run says about the tests it keeps because each started a Node program. */

const read = (over: Partial<ExecutionNarrowing>): ExecutionNarrowing =>
  ({ whole: [], entered: [], unread: [], stale: [], because: [], ...over });

const CLI = { caller: 'test/helper.ts', program: 'src/cli.ts' };
const INLINE = { caller: 'test/a.test.ts', program: null, why: 'unread' } as const;

describe('the notes about started programs', () => {
  it('names the tests, the module that starts the program, and the line that would let selection follow it', () => {
    const started = [{ ...CLI, why: 'undeclared' as const }];
    expect(startedNotes(read({ unfollowed: [{ test: 'test/a.test.ts', started }, { test: 'test/b.test.ts', started }] }))).toEqual([
      'test/a.test.ts and test/b.test.ts cannot be ruled out, because test/helper.ts starts src/cli.ts, a Node process the record did not follow; ' +
        '`/// <depends path="../src/cli.ts" />` in test/helper.ts lets selection follow it',
    ]);
  });

  it('writes the path of a program beside its caller as a relative one', () => {
    const started = [{ caller: 'test/a.test.ts', program: 'test/worker.mjs', why: 'undeclared' as const }];
    expect(startedNotes(read({ unfollowed: [{ test: 'test/a.test.ts', started }] })))
      .toEqual([expect.stringContaining('`/// <depends path="./worker.mjs" />` in test/a.test.ts lets selection follow it')]);
  });

  it.each([
    [null, 'a program with no file in the source'],
    ['bin/tool', 'bin/tool'],
  ])('asks for what the program loads when selection cannot read it: %s', (program, spelled) => {
    expect(startedNotes(read({ unfollowed: [{ test: 'test/a.test.ts', started: [{ ...INLINE, program }] }] }))).toEqual([
      `test/a.test.ts cannot be ruled out, because test/a.test.ts starts ${spelled}, a Node process the record did not follow; ` +
        '`/// <depends path="…" />` in test/a.test.ts names what the program loads',
    ]);
  });

  it('offers no line for a program the change touches and selection cannot read', () => {
    const started = [{ ...CLI, program: 'bin/tool', why: 'changed' as const }];
    expect(startedNotes(read({ unfollowed: [{ test: 'test/a.test.ts', started }] }))).toEqual([
      'test/a.test.ts cannot be ruled out, because test/helper.ts starts bin/tool, which the change touches and selection does not read',
    ]);
  });

  it('names five programs and counts the rest', () => {
    const unfollowed = Array.from({ length: 7 }, (_, at) => ({ test: `test/${at}.test.ts`, started: [{ ...INLINE, caller: `test/${at}.test.ts` }] }));
    const notes = startedNotes(read({ unfollowed }));
    expect(notes).toHaveLength(6);
    expect(notes[5]).toBe('2 more started programs leave tests that cannot be ruled out; `--format json` names each');
  });

  it('says nothing of a test the change entered, which is selected for that', () => {
    const entered = ['test/a.test.ts'];
    expect(startedNotes(read({ entered, unfollowed: [{ test: 'test/a.test.ts', started: 'unwatched' }] }))).toEqual([]);
    expect(startedNotes(read({ entered, vouched: [{ test: 'test/a.test.ts', started: [CLI] }] }))).toEqual([]);
  });

  it('says which tests nobody watched, and how many ran where nobody can', () => {
    expect(startedNotes(read({ unfollowed: [{ test: 'test/a.test.ts', started: 'unwatched' }], unwatchable: 2 }))).toEqual([
      'test/a.test.ts was not watched for the Node programs a test starts, so it cannot be ruled out until a recording watches it',
      '2 test files ran where a started Node program cannot be seen, so a change to what such a program loads selects them only by its other evidence',
    ]);
  });

  it('says which tests are ruled out on a declaration selection cannot check', () => {
    const inline = { caller: 'test/b.test.ts', program: null };
    const vouched = [{ test: 'test/a.test.ts', started: [CLI] }, { test: 'test/b.test.ts', started: [CLI, inline] }];
    expect(startedNotes(read({ whole: ['test/a.test.ts', 'test/b.test.ts'], vouched }))).toEqual([
      'test/a.test.ts and test/b.test.ts are ruled out by the files a `/// <depends>` names, because selection does not read what they start: ' +
        `${CLI.program} and a program with no file in the source; a file missing from those lines selects no test`,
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
