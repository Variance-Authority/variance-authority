import { describe, expect, it } from 'vitest';
import type { ExecutionNarrowing } from '@variance-authority/sense/narrowing';
import { formatSelection, selectionNotes } from './select.js';
import { skippableTests } from './select-reading.fixture.js';

/**
 * The one command that hands its answer to a runner this tool does not drive.
 *
 * Every assertion here is about the same asymmetry, one step sharper than the
 * one `journey.test.ts` is about. There, a subject skipped in error is a green
 * run over an unwatched surface. Here the consumer is a `vitest` or a `jest`
 * that will never know this tool was asked: a path that reaches its command
 * line wrongly is a test file that stops running, in a suite that stays green
 * and gets faster. So the cases below are mostly the ways this must decline to
 * narrow, and the two that check what reaches *stdout* — because stdout is the
 * part a shell substitutes without reading.
 */

const WHOLE = ['test/alpha.test.ts', 'test/beta.test.ts', 'test/gamma.test.ts'];

function reading(over: Partial<ExecutionNarrowing> = {}): ExecutionNarrowing {
  return { whole: WHOLE, entered: [], unread: [], stale: [], because: [], ...over };
}

describe('what a foreign runner may skip', () => {
  it('skips a recorded test file this diff never entered', () => {
    const { skip, widened, because } = skippableTests({
      at: '/cache/coverage.bin',
      commit: 'c0ffee',
      ground: { kind: 'read', narrowing: reading({ entered: ['test/beta.test.ts'] }) },
    });

    expect(skip).toEqual(['test/alpha.test.ts', 'test/gamma.test.ts']);
    expect(widened).toBeUndefined();
    expect(because).toContain('a test file this record does not hold runs when it imports a changed file');
  });

  it('skips every recorded test file when the diff entered none, and never says run nothing', () => {
    // `entered: []` is the trap this command exists inside. Read as a *run*
    // list it is "run nothing" and the suite silently stops; read as the skip
    // list it is, it is the largest honest answer — every test the journal
    // recorded whole, and nothing it has never seen.
    const { skip, widened } = skippableTests({
      at: '/cache/coverage.bin',
      commit: 'c0ffee',
      ground: { kind: 'read', narrowing: reading() },
    });

    expect(skip).toEqual(WHOLE);
    expect(widened).toBeUndefined();
  });

  it('narrows past a changed file nothing recorded holds, and names it', () => {
    // `unread` is a report. A path the journal, the preconditions and the graph
    // all hold nothing about keeps no test in the run: the skip list is the one
    // `entered` gave, and the path is named so a fixture read undeclared can be
    // recognised and declared.
    const selection = skippableTests({
      at: '/cache/coverage.bin',
      commit: 'c0ffee',
      ground: {
        kind: 'read',
        narrowing: reading({
          entered: ['test/beta.test.ts'],
          unread: ['docs/selecting.md'],
          readings: [{ file: 'docs/selecting.md', unread: 'nothing' }],
        }),
      },
    });

    expect(selection.skip).toEqual(['test/alpha.test.ts', 'test/gamma.test.ts']);
    expect(selection.widened).toBeUndefined();
    expect(selection.unread).toEqual(['docs/selecting.md']);
    expect(selection.notes.join('\n')).toContain('the journal records nothing about 1 changed file');
    expect(selection.notes.join('\n')).toContain('a file read without importing it is named by a `/// <depends>` in the module that reads it');
    expect(selection.notes.join('\n')).not.toContain('precondition');
    expect(selectionNotes(selection)).toContain('read docs/selecting.md: unread (the record and the file graph hold nothing about it)');
    expect(selectionNotes(selection)).not.toContain('skipping nothing');
  });

  it('counts the unread paths, leaving each to name itself on its own line', () => {
    const { notes } = skippableTests({
      at: '/cache/coverage.bin',
      commit: 'c0ffee',
      ground: { kind: 'read', narrowing: reading({ unread: ['a.md', 'b.md', 'c.md', 'd.md'] }) },
    });

    expect(notes.join('\n')).toContain('4 changed files, so');
    expect(notes.join('\n')).not.toContain('a.md');
  });

  it('narrows past a file a suite declining relations did not measure, and names it declined, not unread', () => {
    // The graph was not asked, so "records nothing" would be a claim nobody
    // checked: the suite said its unmeasured files go nowhere, and the note says so.
    const selection = skippableTests({
      at: '/cache/coverage.bin',
      commit: 'c0ffee',
      ground: {
        kind: 'read',
        narrowing: reading({
          entered: ['test/beta.test.ts'],
          declined: ['src/added.ts'],
          readings: [{ file: 'src/added.ts', unread: 'declined' }],
        }),
      },
    });

    expect(selection.skip).toEqual(['test/alpha.test.ts', 'test/gamma.test.ts']);
    expect(selection.declined).toEqual(['src/added.ts']);
    expect(selection.notes.join('\n')).toContain('the suite declines relations');
    expect(selectionNotes(selection)).toContain('read src/added.ts: unread (the suite declines relations and its record did not measure it)');
    expect(selection.notes.join('\n')).not.toContain('records nothing');
    expect(JSON.parse(formatSelection(selection, 'json', '/repo'))).toMatchObject({ unread: [], declined: ['src/added.ts'] });
  });

  it('leaves declined out of an answer from a suite that asks the graph', () => {
    const selection = skippableTests({ at: '/cache/coverage.bin', ground: { kind: 'read', narrowing: reading() } });

    expect(selection.declined).toBeUndefined();
    expect(JSON.parse(formatSelection(selection, 'json', '/repo'))).not.toHaveProperty('declined');
  });

  it('skips nothing when every test was recorded in part, and says so without widening', () => {
    // A journal exists and holds no complete observation, so no absence in it is
    // evidence. That is the record's own answer for those tests, not a missing
    // record: nothing else is asked about them.
    const { skip, widened, because } = skippableTests({
      at: '/cache/coverage.bin',
      ground: { kind: 'read', narrowing: reading({ whole: [] }) },
    });

    expect(skip).toEqual([]);
    expect(widened).toBeUndefined();
    expect(because).toContain('no test file is recorded whole');
  });

  it('names where a recording would have been when there is none', () => {
    const { skip, widened } = skippableTests({
      at: '/cache/variance-authority/test-selection/abc/coverage.bin',
      ground: { kind: 'no-journal' },
    });

    expect(skip).toEqual([]);
    // The path, because a repository whose build carries no probes has no other
    // way to learn the feature is there.
    expect(widened).toContain('/cache/variance-authority/test-selection/abc/coverage.bin');
  });

  it('refuses to narrow when the diff itself could not be read', () => {
    // An empty diff and an unobtainable one look identical, and one of them
    // means skip the entire suite.
    const { skip, widened } = skippableTests({
      at: '/cache/coverage.bin',
      ground: { kind: 'no-diff', from: 'origin/main' },
    });

    expect(skip).toEqual([]);
    expect(widened).toContain('origin/main');
  });

  it('refuses to narrow when the install could not be compared', () => {
    // A bump moves no line a test covered, so a journal read over it would skip
    // every test that imports the package.
    const { skip, widened } = skippableTests({
      at: '/cache/coverage.bin',
      ground: { kind: 'no-install', whole: 'yarn.lock is not in the tree at the base of this diff' },
    });

    expect(skip).toEqual([]);
    expect(widened).toContain('yarn.lock is not in the tree');
  });

  it('reports a module recorded from another text, having already widened for it', () => {
    // `stale` cannot make the skip list wrong — every region of such a module
    // was charged, so its tests are in `entered` already. It is printed because
    // it is a fact about the recording: a text the landing did not keep, which
    // the next run that loads the module records again.
    const selection = skippableTests({
      at: '/cache/coverage.bin',
      commit: 'c0ffee',
      ground: {
        kind: 'read',
        narrowing: reading({
          entered: WHOLE,
          stale: ['src/other.ts', 'src/widget.ts'],
          readings: [{ file: 'src/other.ts', unread: 'stale' }, { file: 'src/widget.ts', unread: 'stale' }],
        }),
      },
    });

    expect(selection.skip).toEqual([]);
    expect(selection.notes.join('\n')).toContain('2 changed modules were recorded');
    expect(selectionNotes(selection)).toContain('read src/widget.ts: unread (recorded from a text nobody kept)');
  });

  it('says a journal with no commit checked none of its line ranges', () => {
    const { notes } = skippableTests({
      at: '/cache/coverage.bin',
      ground: { kind: 'read', narrowing: reading({ entered: WHOLE }) },
    });

    expect(notes.join('\n')).toContain('names no commit');
  });
});

describe('what reaches the runner', () => {
  const selection = skippableTests({
    at: '/cache/coverage.bin',
    commit: 'c0ffee',
    ground: { kind: 'read', narrowing: reading({ entered: ['test/beta.test.ts'] }) },
  });

  it('writes bare paths by default, one per line, and nothing else', () => {
    expect(formatSelection(selection, 'plain', '/repo')).toBe(
      'test/alpha.test.ts\ntest/gamma.test.ts\n',
    );
  });

  it('writes vitest exclusions against the place on disk, not the path the journal counts from', () => {
    // A workspace is many vitest projects, and each one matches an exclude
    // pattern against its own directory. A pattern relative to the repository
    // root matches inside none of them, and an exclusion that matches nothing
    // is not an error in any runner — so a narrowed run would quietly be the
    // whole suite.
    expect(formatSelection(selection, 'vitest', '/repo')).toBe(
      '--exclude=/repo/test/alpha.test.ts\n--exclude=/repo/test/gamma.test.ts\n',
    );
  });

  it('hands jest back its own node_modules default, which the flag would otherwise replace', () => {
    // `--testPathIgnorePatterns` is not additive: jest's default is
    // `["/node_modules/"]` and one on the command line takes its place. A skip
    // list that forgot it would make a narrowed run walk `node_modules`.
    expect(formatSelection(selection, 'jest', '/repo').split('\n')).toEqual([
      '--testPathIgnorePatterns=/node_modules/',
      '--testPathIgnorePatterns=/test/alpha\\.test\\.ts$',
      '--testPathIgnorePatterns=/test/gamma\\.test\\.ts$',
      '',
    ]);
  });

  it('writes nothing at all to a shell when nothing is skipped', () => {
    // The reading a shell already has: `vitest $(variance select --format
    // vitest)` with nothing substituted is `vitest`, the whole suite. Every
    // sentence about why goes to the other stream, so a substitution cannot
    // pick one up and hand it to a runner as a path.
    const widened = skippableTests({ at: '/cache/coverage.bin', ground: { kind: 'no-journal' } });

    for (const format of ['plain', 'vitest', 'jest'] as const) {
      expect(formatSelection(widened, format, '/repo')).toBe('');
    }
    expect(selectionNotes(widened)).toContain('skipping nothing');
  });

  it('carries the whole reading under json, where the field names keep the two apart', () => {
    const said = JSON.parse(formatSelection(selection, 'json', '/repo')) as {
      skip: readonly string[];
      journal: { at: string; commit: string; recorded: { whole: number; entered: number } };
    };

    expect(said.skip).toEqual(['test/alpha.test.ts', 'test/gamma.test.ts']);
    expect(said.journal).toEqual({
      at: '/cache/coverage.bin',
      commit: 'c0ffee',
      recorded: { whole: 3, entered: 1 },
    });
  });
});
