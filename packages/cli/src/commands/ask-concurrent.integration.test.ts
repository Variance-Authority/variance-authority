import { execFileSync } from 'node:child_process';
import { chmodSync, mkdirSync, readFileSync, rmSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { concurrent } from '@variance-authority/help/tools';
import { describe, expect, it, vi } from 'vitest';
import { EXIT_CLEAN } from '../exit.js';
import { asked, commit, edit, git, home, lines, primary, publish, worktree, write } from './ask-concurrent.fixture.js';
import { run } from './ask-packages.fixture.js';

/**
 * `variance ask concurrent`, through the command a person types, over the
 * worktrees of a repository whose mainline is a remote-tracking ref.
 */

describe('variance ask concurrent', () => {
  it('names a worktree that changed the same lines, from either side, with the lines', async () => {
    const root = primary();
    const mine = worktree(root, 'mine');
    const theirs = worktree(root, 'theirs');
    edit(mine, 'src/a.ts', 5, 'export const line5 = 50;');
    commit(mine, 'mine: five');
    edit(theirs, 'src/a.ts', 5, 'export const line5 = 500;'); // uncommitted

    const fromMine = await asked(mine);
    expect(fromMine).toContain(`worktree ${theirs} (theirs)`);
    expect(fromMine).toContain('  same lines: src/a.ts 5');

    const fromTheirs = await asked(theirs);
    expect(fromTheirs).toContain(`worktree ${mine} (mine)`);
    expect(fromTheirs).toContain('  same lines: src/a.ts 5');
  });

  it('names the same file apart from the same lines', async () => {
    const root = primary();
    const mine = worktree(root, 'mine');
    const theirs = worktree(root, 'theirs');
    edit(mine, 'src/a.ts', 2, 'export const line2 = 20;');
    edit(theirs, 'src/a.ts', 18, 'export const line18 = 180;');

    const out = await asked(mine);
    expect(out).toContain(`worktree ${theirs} (theirs)`);
    expect(out).toContain('  same file: src/a.ts');
    expect(out).not.toContain('same lines');
  });

  it('names lines changed next to each other as the same lines, since git conflicts on them', async () => {
    const root = primary();
    const mine = worktree(root, 'mine');
    const theirs = worktree(root, 'theirs');
    edit(mine, 'src/a.ts', 5, 'export const line5 = 50;');
    edit(theirs, 'src/a.ts', 6, 'export const line6 = 60;');

    expect(await asked(mine)).toContain('  same lines: src/a.ts 5-6');
  });

  it('finds the same lines when the mainline moved them between the two bases', async () => {
    const root = primary();
    const theirs = worktree(root, 'theirs');
    edit(theirs, 'src/a.ts', 10, 'export const line10 = 100;');
    commit(theirs, 'theirs: ten');
    // The mainline then puts three lines on top of the file, and mine is cut after it.
    write(root, 'src/a.ts', lines(3, 100) + readFileSync(join(root, 'src/a.ts'), 'utf8'));
    commit(root, 'three on top');
    publish(root);
    const mine = worktree(root, 'mine');
    edit(mine, 'src/a.ts', 13, 'export const line10 = 1000;');

    const out = await asked(mine);
    expect(out).toContain(`worktree ${theirs} (theirs)`);
    expect(out).toContain('  same lines: src/a.ts 13');
  });

  it('names by name an untracked file the mainline added since, and carries the lines of one it did not', async () => {
    const root = primary();
    const theirs = worktree(root, 'theirs');
    write(theirs, 'src/new.ts', lines(20));
    edit(theirs, 'src/new.ts', 15, 'export const line15 = 150;'); // untracked
    write(theirs, 'src/extra.ts', lines(2)); // untracked, and only theirs
    write(root, 'src/new.ts', lines(20));
    commit(root, 'the mainline adds it');
    publish(root);
    const mine = worktree(root, 'mine');
    edit(mine, 'src/new.ts', 3, 'export const line3 = 30;');
    write(mine, 'src/extra.ts', lines(1));

    expect(await asked(mine)).toContain(`worktree ${theirs} (theirs)\n  same lines: src/extra.ts 1\n  same file: src/new.ts`);
  });

  it('reads an untracked file whose name starts with a dash as a path, from another base', async () => {
    const root = primary();
    const theirs = worktree(root, 'theirs');
    write(theirs, '-notes.ts', lines(2)); // untracked
    edit(root, 'src/c.ts', 1, 'export const line1 = 10;');
    commit(root, 'the mainline moves on');
    publish(root);
    const mine = worktree(root, 'mine');
    write(mine, '-notes.ts', lines(1));

    expect(await asked(mine)).toContain(`worktree ${theirs} (theirs)\n  same lines: -notes.ts 1`);
  });

  it('names a file whose mode alone another change moved as the same file', async () => {
    const root = primary();
    const mine = worktree(root, 'mine');
    const theirs = worktree(root, 'theirs');
    edit(mine, 'src/a.ts', 2, 'export const line2 = 20;');
    chmodSync(join(theirs, 'src/a.ts'), 0o755);

    expect(await asked(mine)).toContain(`worktree ${theirs} (theirs)\n  same file: src/a.ts`);
  });

  it('counts a change that shares nothing and does not list it', async () => {
    const root = primary();
    const mine = worktree(root, 'mine');
    const theirs = worktree(root, 'theirs');
    edit(mine, 'src/a.ts', 2, 'export const line2 = 20;');
    edit(theirs, 'src/b.ts', 2, 'export const line2 = 20;');

    const out = await asked(mine);
    expect(out).not.toContain(theirs);
    expect(out).toContain('1 other change shares nothing with this one.');
  });

  it('reads no line of a change that shares no file with this one', async () => {
    const root = primary();
    const mine = worktree(root, 'mine');
    const theirs = worktree(root, 'theirs');
    edit(mine, 'src/a.ts', 2, 'export const line2 = 20;');
    edit(theirs, 'src/b.ts', 2, 'export const line2 = 20;');
    write(theirs, 'src/extra.ts', lines(2)); // untracked
    const trace = join(home, 'git-trace');
    vi.stubEnv('GIT_TRACE', trace);

    expect(await asked(mine)).toContain('1 other change shares nothing with this one.');
    vi.unstubAllEnvs();

    // Only this checkout's own change is read as a patch: the others are read by name.
    const patches = readFileSync(trace, 'utf8').split('\n').filter((line) => /trace: built-in: git (diff-index|diff-tree|diff) (.* )?(-p|--no-index)( |$)/u.test(line));
    expect(patches).toHaveLength(1);
  });

  it('counts no worktree whose only change is a file git does not track, beside what this one changed', async () => {
    const root = primary();
    const mine = worktree(root, 'mine');
    const theirs = worktree(root, 'theirs');
    edit(mine, 'src/a.ts', 2, 'export const line2 = 20;');
    write(theirs, 'notes/scratch.md', lines(2)); // untracked, and no file of this change

    const out = await asked(mine);
    expect(out).toContain('No other unmerged change touches what this one does.');
    expect(out).not.toContain('shares nothing');
  });

  it('names no change whose file only had its stat moved, though this one changed that file', async () => {
    const root = primary();
    const mine = worktree(root, 'mine');
    const theirs = worktree(root, 'theirs');
    edit(mine, 'src/b.ts', 2, 'export const line2 = 20;');
    const later = new Date(Date.now() + 60_000);
    utimesSync(join(theirs, 'src/b.ts'), later, later);

    const out = await asked(mine);
    expect(out).not.toContain(theirs);
  });

  it('reads an untracked file as the addition a committed one is', async () => {
    const root = primary();
    const mine = worktree(root, 'mine');
    const theirs = worktree(root, 'theirs');
    write(mine, 'src/new.ts', lines(3));
    write(theirs, 'src/new.ts', lines(5));
    commit(theirs, 'theirs: new');
    const committed = await asked(mine);
    git(['reset', '--quiet', 'HEAD~1'], theirs);

    expect(committed).toContain('  same lines: src/new.ts 1');
    expect(await asked(mine)).toBe(committed);
  });

  it('names an untracked nested repository and a dangling link by name, and still answers', async () => {
    const root = primary();
    const mine = worktree(root, 'mine');
    const theirs = worktree(root, 'theirs');
    for (const at of [mine, theirs]) {
      mkdirSync(join(at, 'nested'));
      git(['init', '--quiet'], join(at, 'nested'));
      write(join(at, 'nested'), 'x.ts', 'x\n');
      git(['-C', join(at, 'nested'), 'add', '-A'], at);
      git(['-C', join(at, 'nested'), 'commit', '--quiet', '-m', 'x'], at);
      symlinkSync(join(home, 'nowhere'), join(at, 'dangling.ts'));
    }

    const out = await asked(mine);
    expect(out).toContain(`worktree ${theirs} (theirs)`);
    // git reads a link as its target's path, one line; a nested repository has no diff and is named alone.
    expect(out).toContain('  same lines: dangling.ts 1');
    expect(out).toContain('  same file: nested/');
  });

  it('names a binary file both changed as the same file', async () => {
    const root = primary();
    writeFileSync(join(root, 'logo.bin'), Buffer.from([0, 1, 2, 3]));
    commit(root, 'a binary');
    publish(root);
    const mine = worktree(root, 'mine');
    const theirs = worktree(root, 'theirs');
    writeFileSync(join(mine, 'logo.bin'), Buffer.from([0, 9, 9, 9]));
    writeFileSync(join(theirs, 'logo.bin'), Buffer.from([0, 8, 8, 8]));

    const out = await asked(mine);
    expect(out).toContain('  same file: logo.bin');
  });

  it('measures from the mainline the share names, not the remote head', async () => {
    const root = primary();
    git(['update-ref', 'refs/remotes/origin/release', 'HEAD'], root);
    // The remote head moves on; the configured mainline does not.
    edit(root, 'src/a.ts', 5, 'export const line5 = 5000;');
    commit(root, 'main moves');
    publish(root);
    const mine = worktree(root, 'mine', 'refs/remotes/origin/release');
    writeFileSync(join(mine, 'variance.config.json'), JSON.stringify({ share: { kind: 'git', mainlines: ['release'] } }));
    const release = git(['rev-parse', 'refs/remotes/origin/release'], root).trim();

    expect(await asked(mine)).toContain(`since ${release.slice(0, 12)}, its merge base with refs/remotes/origin/release.`);
  });

  it('says nothing else touches the change when no other change does', async () => {
    const root = primary();
    const mine = worktree(root, 'mine');
    edit(mine, 'src/a.ts', 5, 'export const line5 = 50;');

    const out = await asked(mine);
    expect(out).toContain('This change: 1 file changed since');
    expect(out).toContain('No other unmerged change touches what this one does.');
  });

  it('names a worktree whose directory is gone as not read', async () => {
    const root = primary();
    const mine = worktree(root, 'mine');
    const gone = worktree(root, 'gone');
    rmSync(gone, { recursive: true, force: true });
    edit(mine, 'src/a.ts', 5, 'export const line5 = 50;');

    expect(await asked(mine)).toContain(`Worktree ${gone} could not be read.`);
  });

  it('names a worktree with no history in common with the mainline, or one git cannot read, as not read', async () => {
    const root = primary();
    const mine = worktree(root, 'mine');
    const orphan = worktree(root, 'orphan');
    git(['checkout', '--quiet', '--orphan', 'unrelated'], orphan);
    commit(orphan, 'no shared history');
    const broken = worktree(root, 'broken');
    writeFileSync(join(broken, '.git'), 'gitdir: /nowhere\n');
    edit(mine, 'src/a.ts', 5, 'export const line5 = 50;');

    const out = await asked(mine);
    expect(out).toContain(`Worktree ${orphan} could not be read.`);
    expect(out).toContain(`Worktree ${broken} could not be read.`);
  });

  it('names a worktree whose index git cannot read as not read, and answers the others', async () => {
    const root = primary();
    const mine = worktree(root, 'mine');
    const corrupt = worktree(root, 'corrupt');
    const theirs = worktree(root, 'theirs');
    writeFileSync(git(['rev-parse', '--path-format=absolute', '--git-path', 'index'], corrupt).trim(), 'not an index');
    edit(theirs, 'src/a.ts', 5, 'export const line5 = 500;');
    edit(mine, 'src/a.ts', 5, 'export const line5 = 50;');

    const out = await asked(mine);
    expect(out).toContain(`Worktree ${corrupt} could not be read.`);
    expect(out).toContain(`worktree ${theirs} (theirs)\n  same lines: src/a.ts 5`);
  });

  it('says how to name the mainline when the clone has none', async () => {
    const root = primary();
    const mine = worktree(root, 'mine');
    git(['symbolic-ref', '--delete', 'refs/remotes/origin/HEAD'], root);
    process.chdir(mine);

    const answered = await run(['ask', 'concurrent']);
    expect(answered.code).not.toBe(EXIT_CLEAN);
    expect(answered.err).toContain('git remote set-head origin --auto');
  });

  it('says the share section does not parse rather than measuring from another mainline', async () => {
    const root = primary();
    const mine = worktree(root, 'mine');
    writeFileSync(join(mine, 'variance.config.json'), JSON.stringify({ share: { kind: 'nowhere' } }));
    process.chdir(mine);

    const answered = await run(['ask', 'concurrent']);
    expect(answered.code).not.toBe(EXIT_CLEAN);
    expect(answered.err).toContain('No mainline to measure from: the share section does not parse');
  });

  it('as the tool, refuses when the host selected no mainline, rather than reading the remote\'s head', () => {
    const root = primary();
    const mine = worktree(root, 'mine');

    expect(() => concurrent.run(undefined, {}, { root: mine })).toThrow('this host selected no mainline');
  });

  it('answers as the `docs_concurrent` tool for the checkout the host names, and refuses without one', async () => {
    const root = primary();
    const mine = worktree(root, 'mine');
    const theirs = worktree(root, 'theirs');
    edit(mine, 'src/a.ts', 5, 'export const line5 = 50;');
    edit(theirs, 'src/a.ts', 5, 'export const line5 = 500;');

    expect(await concurrent.run(undefined, {}, { root: mine, mainline: { ref: 'refs/remotes/origin/main', remote: 'origin' } })).toContain(`worktree ${theirs} (theirs)`);
    expect(() => concurrent.run(undefined, {}, undefined)).toThrow('this host named none');
  });

  it('leaves every worktree, index and HEAD as it found them', async () => {
    const root = primary();
    const mine = worktree(root, 'mine');
    const theirs = worktree(root, 'theirs');
    edit(mine, 'src/a.ts', 5, 'export const line5 = 50;');
    edit(theirs, 'src/a.ts', 5, 'export const line5 = 500;');
    write(theirs, 'src/new.ts', 'export const added = 1;\n');
    // Read without taking the index lock, so taking the state refreshes nothing itself.
    const quiet = (args: readonly string[], at: string): string =>
      execFileSync('git', args, { cwd: at, encoding: 'utf8', env: { ...process.env, GIT_OPTIONAL_LOCKS: '0' } });
    const state = (): readonly string[] => [root, mine, theirs].flatMap((at) => {
      const dir = quiet(['rev-parse', '--absolute-git-dir'], at).trim();
      return [quiet(['status', '--porcelain=v2', '--branch'], at), quiet(['rev-parse', 'HEAD'], at), readFileSync(join(dir, 'index')).toString('base64')];
    });
    // A file whose stat moved after the index last saw it: a refresh in passing would rewrite each index.
    const later = new Date(Date.now() + 60_000);
    for (const at of [root, mine, theirs]) utimesSync(join(at, 'src/b.ts'), later, later);
    const before = state();

    expect(await asked(mine)).toContain('same lines');

    expect(state()).toEqual(before);
  });
});
