import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { wholeEntry, withoutFiles } from './diff-files.js';
import { readingFrom, standDiff } from './stands.js';

/**
 * A file charged whole for a stand is read whole, so its sections are cut out
 * of the hunk diff it would otherwise be read through. Git names a file in a
 * section header quoted or bare depending on the path and `core.quotePath`,
 * and the cut has to find it either way.
 */

let at: string;

afterEach(async () => {
  await rm(at, { recursive: true, force: true });
});

/** A repository holding `src/far.ts` and `src/near.ts` at one commit, and a `git` run inside it. */
async function repository(): Promise<(...args: string[]) => string> {
  at = await mkdtemp(resolve(tmpdir(), 'va-stands-'));
  const git = (...args: string[]): string =>
    execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...args], {
      cwd: at,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
  git('init', '-q', '-b', 'work');
  await mkdir(resolve(at, 'src'));
  await writeFile(resolve(at, 'src/far.ts'), 'export const far = 1;\n');
  await writeFile(resolve(at, 'src/near.ts'), 'export const near = 1;\n');
  git('add', '.');
  git('commit', '-q', '-m', 'H');
  return git;
}

describe('a file charged whole is cut out of the hunk diff by its header, however git spells it', () => {
  it('drops every section of a named file and keeps the rest', async () => {
    const git = await repository();
    await writeFile(resolve(at, 'src/far.ts'), 'export const far = 3;\n');
    await writeFile(resolve(at, 'src/near.ts'), 'export const near = 2;\n');
    const diff = git('diff', '--no-renames', 'HEAD');

    const cut = withoutFiles(diff, ['src/far.ts', 'src/*.ts']);
    expect(cut).toContain('+++ b/src/near.ts');
    expect(cut).not.toContain('src/far.ts');
    expect(withoutFiles(diff, [])).toBe(diff);
  });

  it('reads a quoted header back to the path, whether git quoted it or not', async () => {
    const git = await repository();
    await writeFile(resolve(at, 'src/été "x".ts'), '1\n');
    await writeFile(resolve(at, 'src/a b.ts'), '1\n');
    await writeFile(resolve(at, 'src/tab\tname.ts'), '1\n');
    await writeFile(resolve(at, 'src/back\\slash.ts'), '1\n');
    git('add', '.');
    const quoted = git('diff', '--cached', 'HEAD');
    expect(quoted).toContain('"a/src/\\303\\251t\\303\\251 \\"x\\".ts"');
    expect(quoted).toContain('"a/src/tab\\tname.ts"');

    for (const diff of [quoted, git('-c', 'core.quotePath=false', 'diff', '--cached', 'HEAD')]) {
      const cut = withoutFiles(diff, ['src/été "x".ts', 'src/a b.ts', 'src/tab\tname.ts', 'src/back\\slash.ts']);
      expect(cut.trim()).toBe('');
    }
    expect(wholeEntry('src/a.ts')).toBe('diff --git a/src/a.ts b/src/a.ts');
  });
});

describe('a reading held to the merge base with a ref', () => {
  it('reads a test that ran past the merge base whole from it: what changed since', async () => {
    const git = await repository();
    git('branch', 'main');
    const base = git('rev-parse', 'HEAD').trim();
    await writeFile(resolve(at, 'src/near.ts'), 'export const near = 2;\n');
    git('commit', '-qam', 'S');
    const stood = git('rev-parse', 'HEAD').trim();
    git('commit', '-q', '--allow-empty', '-m', 'T');
    const commit = git('rev-parse', 'HEAD').trim();

    const { stands } = readingFrom({
      commit,
      ref: 'main',
      runs: { commit, latest: '2026-01-01T00:00:00.000Z', runs: 1, landings: [], standing: [{ commit: stood, files: ['a.test.ts'] }] },
      tests: ['a.test.ts'],
      git,
    });

    expect(stands).toEqual([
      { commit: base, tests: ['a.test.ts'], changed: ['src/near.ts'], whole: ['src/near.ts'] },
    ]);
  });

  it('reads what changed since a stand when the operator set an order file git cannot open', async () => {
    const git = await repository();
    const stood = git('rev-parse', 'HEAD').trim();
    git('mv', 'src/near.ts', 'src/next.ts');
    git('commit', '-qm', 'S');
    const commit = git('rev-parse', 'HEAD').trim();
    git('config', 'diff.orderFile', '/no/such/file');

    const reading = readingFrom({
      commit,
      runs: { commit, latest: '2026-01-01T00:00:00.000Z', runs: 1, landings: [], standing: [{ commit: stood, files: ['a.test.ts'] }] },
      tests: ['a.test.ts'],
      git,
    });

    expect(reading.stands).toEqual([{ commit: stood, tests: ['a.test.ts'], changed: ['src/near.ts', 'src/next.ts'], whole: [] }]);
  });
});

describe('a run an earlier build kept among the commits’ over uncommitted edits', () => {
  it.each([
    ['the texts it ran over', { texts: { 'src/near.ts': 'sha256:edited' } }],
    ['that an edited file may be missing from them', { texts: {}, measuredOnly: true as const }],
  ])('leaves its test no commit to be read from when the record names %s', async (_, over) => {
    const git = await repository();
    const commit = git('rev-parse', 'HEAD').trim();
    const landed = { first: '2026-01-01T00:00:00.000Z', latest: '2026-01-01T00:00:00.000Z', runs: 1 };

    const { stands } = readingFrom({
      commit,
      ref: undefined,
      runs: {
        commit,
        latest: landed.latest,
        runs: 2,
        landings: [
          { ...landed, files: ['edited.test.ts'], ...over },
          { ...landed, files: ['clean.test.ts'], texts: {} },
        ],
      },
      tests: ['clean.test.ts', 'edited.test.ts'],
      git,
    });

    expect(stands).toMatchObject([{ commit, tests: ['edited.test.ts'], unread: expect.stringContaining('over uncommitted edits') }]);
  });
});

describe('the change from the snapshot’s commit back to a stand', () => {
  it.each([
    ['diff.noprefix', 'true'],
    ['diff.mnemonicPrefix', 'true'],
    ['diff.srcPrefix', 'x/'],
    ['diff.dstPrefix', 'y/'],
    ['diff.interHunkContext', '10'],
    ['diff.orderFile', '/no/such/file'],
  ])('holds the changed lines alone when the operator set `%s`', async (key, value) => {
    const git = await repository();
    await writeFile(resolve(at, 'src/far.ts'), '1\n2\n3\n4\n5\n');
    git('commit', '-qam', 'stand');
    await writeFile(resolve(at, 'src/far.ts'), '1\n20\n3\n40\n5\n');
    git('commit', '-qam', 'record');
    git('config', key, value);

    expect(standDiff(git, 'HEAD', 'HEAD~1')).toContain('--- a/src/far.ts\n+++ b/src/far.ts\n@@ -2 +2 @@\n-20\n+2\n@@ -4 +4 @@\n-40\n+4\n');
  });

  it('starts an inserted function at its comment when the operator set `diff.indentHeuristic` off', async () => {
    const git = await repository();
    const documented = (name: string) => `/**\n * ${name}\n */\nfunction ${name}() {\n  one();\n}\n\n`;
    await writeFile(resolve(at, 'src/far.ts'), documented('a') + documented('b') + documented('c'));
    git('commit', '-qam', 'stand');
    await writeFile(resolve(at, 'src/far.ts'), documented('a') + documented('c'));
    git('commit', '-qam', 'record');
    git('config', 'diff.indentHeuristic', 'false');

    expect(standDiff(git, 'HEAD', 'HEAD~1')).toContain('@@ -7,0 +8,7 @@');
  });
});
