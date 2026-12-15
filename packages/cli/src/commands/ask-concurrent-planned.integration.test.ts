import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { concurrent } from '@variance-authority/help/tools';
import { describe, expect, it } from 'vitest';
import { EXIT_OPERATOR } from '../exit.js';
import { asked, commit, edit, lines, primary, worktree, write } from './ask-concurrent.fixture.js';
import { run } from './ask-packages.fixture.js';

/**
 * `variance ask concurrent --files`: the files and lines an agent plans to
 * change, named before any edit, set beside the other unmerged changes in
 * place of this checkout's diff.
 */

describe('variance ask concurrent --files', () => {
  /** A worktree `theirs` that changed lines 3 to 5 of `src/a.ts`, and an asker `mine` that changed nothing. */
  function planning(): { readonly mine: string; readonly theirs: string } {
    const root = primary();
    const theirs = worktree(root, 'theirs');
    for (const at of [3, 4, 5]) edit(theirs, 'src/a.ts', at, `export const line${String(at)} = ${String(at * 10)};`);
    commit(theirs, 'theirs: three to five');
    return { mine: worktree(root, 'mine'), theirs };
  }

  it('names a change to a file named with no lines by the file', async () => {
    const { mine, theirs } = planning();

    const out = await asked(mine, '--files', 'src/a.ts');
    expect(out).toContain(`worktree ${theirs} (theirs)`);
    expect(out).toContain('  same file: src/a.ts');
    expect(out).not.toContain('shares nothing');
  });

  it('names the lines where a named range meets the other change, or lies next to it, as git conflicts on both', async () => {
    const { mine, theirs } = planning();

    const out = await asked(mine, '--files', 'src/a.ts:4-6');
    expect(out).toContain(`worktree ${theirs} (theirs)`);
    // 4-5 are theirs too, and 3 lies next to 4.
    expect(out).toContain('  same lines: src/a.ts 3-5');
  });

  it('names a change to a named file by the file alone when the named lines lie apart from it', async () => {
    const { mine, theirs } = planning();

    const out = await asked(mine, '--files', 'src/a.ts:15-18');
    expect(out).toContain(`worktree ${theirs} (theirs)`);
    expect(out).toContain('  same file: src/a.ts');
    expect(out).not.toContain('same lines');
  });

  it('reads named lines as this checkout holds them, and names the meeting in its merge base numbers', async () => {
    const { mine, theirs } = planning();
    write(mine, 'src/a.ts', lines(2, 100) + readFileSync(join(mine, 'src/a.ts'), 'utf8')); // two lines on top, uncommitted

    const out = await asked(mine, '--files', 'src/a.ts:7-8');
    expect(out).toContain(`worktree ${theirs} (theirs)`);
    // Lines 7-8 here are 5-6 at the base: 5 is theirs too, and 4 lies next to it.
    expect(out).toContain('  same lines: src/a.ts 4-5');
  });

  it('places named lines this checkout rewrote itself on the lines they replaced in the merge base', async () => {
    const { mine, theirs } = planning();
    edit(mine, 'src/a.ts', 7, 'export const mine7 = 7;'); // uncommitted
    edit(mine, 'src/a.ts', 9, 'export const mine9 = 9;');

    // Line 7 replaced base line 7, apart from theirs at 3-5; line 9 is base 9.
    const apart = await asked(mine, '--files', 'src/a.ts:7-9');
    expect(apart).toContain(`worktree ${theirs} (theirs)`);
    expect(apart).toContain('  same file: src/a.ts');
    edit(mine, 'src/a.ts', 6, 'export const mine6 = 6;');
    // Lines 6 to 7 replaced base 6 to 7, and 6 lies next to theirs at 5.
    expect(await asked(mine, '--files', 'src/a.ts:6')).toContain('  same lines: src/a.ts 5');
  });

  it('places named lines this checkout only inserted after the base line they follow', async () => {
    const { mine, theirs } = planning();
    const body = readFileSync(join(mine, 'src/a.ts'), 'utf8').split('\n');
    body.splice(5, 0, 'export const mine6 = 6;', 'export const mine7 = 7;'); // after line 5, uncommitted
    write(mine, 'src/a.ts', body.join('\n'));

    const out = await asked(mine, '--files', 'src/a.ts:6-7');
    expect(out).toContain(`worktree ${theirs} (theirs)`);
    // They stand in the gap after base line 5, which is theirs, and 4 lies next to it.
    expect(out).toContain('  same lines: src/a.ts 4-5');
  });

  it('keeps the insertion point of a named range that holds both lines this checkout inserted and lines it kept', async () => {
    const root = primary();
    const theirs = worktree(root, 'theirs');
    for (const at of [3, 4]) edit(theirs, 'src/a.ts', at, `export const line${String(at)} = ${String(at * 10)};`);
    commit(theirs, 'theirs: three and four');
    const mine = worktree(root, 'mine');
    const body = readFileSync(join(mine, 'src/a.ts'), 'utf8').split('\n');
    body.splice(5, 0, 'export const mine6 = 6;'); // after base line 5, uncommitted
    write(mine, 'src/a.ts', body.join('\n'));

    const out = await asked(mine, '--files', 'src/a.ts:6-7');
    expect(out).toContain(`worktree ${theirs} (theirs)`);
    // Line 6 stands in the gap after base line 5, which lies next to theirs at 4; line 7 is base 6, apart from it.
    expect(out).toContain('  same lines: src/a.ts 4');
  });

  it('answers the `files` the `docs_concurrent` tool is given, and names the question in the wire spelling when nothing is', async () => {
    const { mine, theirs } = planning();

    expect(await concurrent.run(undefined, { files: ['src/a.ts:4'] }, { root: mine, mainline: { ref: 'refs/remotes/origin/main', remote: 'origin' } })).toContain(`worktree ${theirs} (theirs)\n  same lines: src/a.ts 3-5`);
    expect(await concurrent.run(undefined, {}, { root: mine, mainline: { ref: 'refs/remotes/origin/main', remote: 'origin' } })).toContain('`docs_concurrent` with `files`');
  });

  it('refuses lines whose first comes after their last', async () => {
    const { mine } = planning();
    process.chdir(mine);

    const answered = await run(['ask', 'concurrent', '--files', 'src/a.ts:6-4']);
    expect(answered.code).toBe(EXIT_OPERATOR);
    expect(answered.err).toContain('`src/a.ts:6-4` names lines 6 to 4');
  });

  it('counts the files named, not the diff, as what is compared', async () => {
    const { mine } = planning();
    edit(mine, 'src/c.ts', 2, 'export const line2 = 20;');

    const out = await asked(mine, '--files', 'src/a.ts,src/b.ts:1');
    expect(out).toContain('Planned: 2 files named');
    expect(out).not.toContain('src/c.ts');
  });

  it('says there is no change to compare when nothing is named and nothing is changed, and how to name files, and reads no other change', async () => {
    const { mine } = planning();

    const out = await asked(mine);
    expect(out).toContain('No change to compare');
    expect(out).toContain('variance ask concurrent --files');
    expect(out).not.toContain('No other unmerged change touches');
    expect(out).not.toContain('shares nothing');
    expect(out).not.toContain('pull requests were not read'); // nothing to compare, so `gh` is not asked
  });
});
