import { describe, expect, it } from 'vitest';
import { formatSelection, selectionNotes, type TestSelection } from './select.js';

/**
 * The one command that hands its answer to a runner this tool does not drive.
 *
 * Every assertion here is about the same asymmetry, one step sharper than the
 * one `journey.test.ts` is about. There, a subject skipped in error is a green
 * run over an unwatched surface. Here the consumer is a `vitest` or a `jest`
 * that will never know this tool was asked: a path that reaches its command
 * line wrongly is a test file that stops running, in a suite that stays green
 * and gets faster. So the cases below check what reaches *stdout*, the part a
 * shell substitutes without reading.
 */

describe('what reaches the runner', () => {
  const selection: TestSelection = {
    ground: 'read',
    skip: ['test/alpha.test.ts', 'test/gamma.test.ts'],
    because: 'skipping 2 of 3 recorded whole',
    notes: [],
    at: '/cache/coverage.bin',
    commit: 'c0ffee',
    recorded: { whole: 3, entered: 1 },
    unread: [],
    stale: [],
  };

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
    const widened: TestSelection = { ...selection, ground: 'no-journal', skip: [], widened: 'no execution journal at /cache/coverage.bin' };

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
