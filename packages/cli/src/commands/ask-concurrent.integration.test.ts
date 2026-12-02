import { execFileSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { concurrent } from '@variance-authority/help/tools';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '../bin.fixture.js';
import { main } from '../bin.js';
import { EXIT_CLEAN } from '../exit.js';

/**
 * `variance ask concurrent`, through the command a person types, over a
 * repository whose mainline is a remote-tracking ref and whose other unmerged
 * work sits in sibling worktrees and in pull requests a stub `gh` lists.
 */

const cwd = process.cwd();
let home: string;

beforeEach(() => {
  home = realpathSync(mkdtempSync(join(tmpdir(), 'va-concurrent-')));
  vi.stubEnv('VARIANCE_AUTHORITY_CACHE', join(home, 'cache'));
  gh('exit 1');
});

afterEach(() => {
  process.chdir(cwd);
  vi.unstubAllEnvs();
});

function git(args: readonly string[], root: string): string {
  return execFileSync('git', ['-c', 'user.name=Dev', '-c', 'user.email=dev@acme.test', ...args], { cwd: root, encoding: 'utf8', stdio: 'pipe' });
}

/** `gh` on the path, as a shell script whose body is `body`. */
function gh(body: string): void {
  const bin = join(home, 'bin');
  mkdirSync(bin, { recursive: true });
  writeFileSync(join(bin, 'gh'), `#!/bin/sh\n${body}\n`);
  chmodSync(join(bin, 'gh'), 0o755);
  vi.stubEnv('PATH', `${bin}${delimiter}${process.env['PATH'] ?? ''}`);
}

/** A `gh pr list` that names `rows`, whatever it is asked. */
function pullRequests(rows: readonly object[]): void {
  const file = join(home, 'prs.json');
  writeFileSync(file, JSON.stringify(rows));
  gh(`cat '${file}'`);
}

const lines = (count: number, from = 1): string => Array.from({ length: count }, (_, at) => `export const line${String(from + at)} = ${String(from + at)};`).join('\n') + '\n';

function write(root: string, file: string, text: string): void {
  mkdirSync(dirname(join(root, file)), { recursive: true });
  writeFileSync(join(root, file), text);
}

/** Replace line `at` (1-based) of `file` with `text`. */
function edit(root: string, file: string, at: number, text: string): void {
  const body = readFileSync(join(root, file), 'utf8').split('\n');
  body[at - 1] = text;
  writeFileSync(join(root, file), body.join('\n'));
}

function commit(root: string, message: string): void {
  git(['add', '-A'], root);
  git(['commit', '--quiet', '-m', message], root);
}

/** The mainline as a fetch would have left it: `origin/main`, named by `origin/HEAD`. */
function publish(root: string): void {
  git(['update-ref', 'refs/remotes/origin/main', 'HEAD'], root);
  git(['symbolic-ref', 'refs/remotes/origin/HEAD', 'refs/remotes/origin/main'], root);
}

/** A primary checkout on `main` with two files of twenty lines, published as the mainline. */
function primary(): string {
  const root = join(home, 'repo');
  mkdirSync(root);
  git(['init', '--quiet', '--initial-branch', 'main'], root);
  write(root, 'src/a.ts', lines(20));
  write(root, 'src/b.ts', lines(20));
  write(root, 'src/c.ts', lines(20));
  commit(root, 'seed');
  publish(root);
  return root;
}

/** A worktree of `root` on a new branch `name`, cut from `from`. */
function worktree(root: string, name: string, from = 'refs/remotes/origin/main'): string {
  const path = join(home, name);
  git(['worktree', 'add', '--quiet', '-b', name, path, from], root);
  return path;
}

async function run(argv: readonly string[]): Promise<{ code: number; out: string; err: string }> {
  let out = '';
  let err = '';
  const code = await main(argv, { out: (text) => { out += text; }, err: (text) => { err += text; } });
  return { code, out, err };
}

async function asked(at: string): Promise<string> {
  process.chdir(at);
  const answered = await run(['ask', 'concurrent']);
  expect(answered.err).toBe('');
  expect(answered.code).toBe(EXIT_CLEAN);
  return answered.out;
}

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

  it('lists a change that is a worktree and a pull request once, with both places', async () => {
    const root = primary();
    const mine = worktree(root, 'mine');
    const theirs = worktree(root, 'theirs');
    edit(theirs, 'src/a.ts', 5, 'export const line5 = 500;');
    commit(theirs, 'theirs: five');
    const head = git(['rev-parse', 'HEAD'], theirs).trim();
    pullRequests([{ number: 7, headRefOid: head, headRefName: 'theirs', files: [{ path: 'src/a.ts' }] }]);
    edit(mine, 'src/a.ts', 5, 'export const line5 = 50;');

    const out = await asked(mine);
    expect(out).toContain(`worktree ${theirs} (theirs), pull request #7`);
    expect(out.split(`worktree ${theirs}`)).toHaveLength(2);
    expect(out).not.toMatch(/^pull request #7/mu);
  });

  it('compares a pull request on its own commit when its worktree has undone it', async () => {
    const root = primary();
    const mine = worktree(root, 'mine');
    const theirs = worktree(root, 'theirs');
    edit(theirs, 'src/a.ts', 5, 'export const line5 = 500;');
    commit(theirs, 'theirs: five');
    pullRequests([{ number: 7, headRefOid: git(['rev-parse', 'HEAD'], theirs).trim(), headRefName: 'theirs', files: [{ path: 'src/a.ts' }] }]);
    edit(theirs, 'src/a.ts', 5, 'export const line5 = 5;'); // undone, uncommitted: the pull request still changes it
    edit(mine, 'src/a.ts', 5, 'export const line5 = 50;');

    expect(await asked(mine)).toContain(`worktree ${theirs} (theirs), pull request #7 (theirs)\n  same lines: src/a.ts 5`);
  });

  it('says a pull request listed with as many files as `gh` gives may share more', async () => {
    const root = primary();
    const mine = worktree(root, 'mine');
    const files = Array.from({ length: 100 }, (_, at) => ({ path: `docs/${String(at)}.md` }));
    pullRequests([{ number: 9, headRefOid: 'f'.repeat(40), headRefName: 'big', files }]);
    edit(mine, 'src/a.ts', 5, 'export const line5 = 50;');

    expect(await asked(mine)).toContain('#9: `gh` lists only its first 100 files, so it may share more than this says.');
  });

  it('knows a pull request by its branch when the worktree has committed past its pushed head', async () => {
    const root = primary();
    const mine = worktree(root, 'mine');
    const theirs = worktree(root, 'theirs');
    edit(mine, 'src/a.ts', 5, 'export const line5 = 50;');
    commit(mine, 'mine: pushed');
    const minePushed = git(['rev-parse', 'HEAD'], mine).trim();
    edit(mine, 'src/a.ts', 6, 'export const line6 = 60;');
    commit(mine, 'mine: after the push');
    edit(theirs, 'src/a.ts', 5, 'export const line5 = 500;');
    commit(theirs, 'theirs: pushed');
    const theirsPushed = git(['rev-parse', 'HEAD'], theirs).trim();
    edit(theirs, 'src/a.ts', 7, 'export const line7 = 700;');
    commit(theirs, 'theirs: after the push');
    pullRequests([
      { number: 3, headRefOid: minePushed, headRefName: 'mine', files: [{ path: 'src/a.ts' }] },
      { number: 4, headRefOid: theirsPushed, headRefName: 'theirs', files: [{ path: 'src/a.ts' }] },
    ]);

    const out = await asked(mine);
    expect(out).not.toContain('#3');
    expect(out).toContain(`worktree ${theirs} (theirs), pull request #4 (theirs)`);
    expect(out.match(/pull request #4/gu)).toHaveLength(1);
    expect(out).not.toContain('shares nothing');
  });

  it('compares a pull request whose head this clone does not hold by its files alone, and says so', async () => {
    const root = primary();
    const mine = worktree(root, 'mine');
    pullRequests([{ number: 9, headRefOid: 'f'.repeat(40), headRefName: 'elsewhere', files: [{ path: 'src/a.ts' }, { path: 'src/c.ts' }] }]);
    edit(mine, 'src/a.ts', 5, 'export const line5 = 50;');

    const out = await asked(mine);
    expect(out).toContain('pull request #9 (elsewhere)');
    expect(out).toContain('  same file: src/a.ts');
    expect(out).toContain('#9: its head is not in this clone, so only its files were compared.');
  });

  it('compares a pull request git cannot place against the mainline by its files, and says why', async () => {
    const root = primary();
    const apart = worktree(root, 'apart');
    git(['checkout', '--quiet', '--orphan', 'unrelated'], apart);
    commit(apart, 'no shared history');
    const head = git(['rev-parse', 'HEAD'], apart).trim();
    git(['worktree', 'remove', '--force', apart], root);
    pullRequests([{ number: 11, headRefOid: head, headRefName: 'unrelated', files: [{ path: 'src/a.ts' }] }]);
    const mine = worktree(root, 'mine');
    edit(mine, 'src/a.ts', 5, 'export const line5 = 50;');

    const out = await asked(mine);
    expect(out).toContain('pull request #11 (unrelated)');
    expect(out).toContain('  same file: src/a.ts');
    expect(out).toContain('#11: git could not read its lines, so only its files were compared.');
  });

  it('answers the worktrees and names the pull requests as not read when `gh` fails', async () => {
    const root = primary();
    const mine = worktree(root, 'mine');
    const theirs = worktree(root, 'theirs');
    edit(mine, 'src/a.ts', 5, 'export const line5 = 50;');
    edit(theirs, 'src/a.ts', 5, 'export const line5 = 500;');

    const out = await asked(mine);
    expect(out).toContain(`worktree ${theirs} (theirs)`);
    expect(out).toContain('Open pull requests were not read: `gh pr list` failed');
  });

  it('reads the lines of a pull request whose head this clone holds and no worktree has checked out', async () => {
    const root = primary();
    const elsewhere = worktree(root, 'elsewhere');
    edit(elsewhere, 'src/a.ts', 5, 'export const line5 = 500;');
    commit(elsewhere, 'elsewhere: five');
    const head = git(['rev-parse', 'HEAD'], elsewhere).trim();
    git(['worktree', 'remove', elsewhere], root);
    pullRequests([{ number: 8, headRefOid: head, headRefName: 'elsewhere', files: [{ path: 'src/a.ts' }] }]);
    const mine = worktree(root, 'mine');
    edit(mine, 'src/a.ts', 5, 'export const line5 = 50;');

    const out = await asked(mine);
    expect(out).toContain('pull request #8 (elsewhere)');
    expect(out).toContain('  same lines: src/a.ts 5');
    expect(out).not.toContain('only its files were compared');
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

  it('names the pull requests as not read when `gh` is not installed', async () => {
    const root = primary();
    const mine = worktree(root, 'mine');
    const bin = join(home, 'git-only');
    mkdirSync(bin);
    symlinkSync(execFileSync('sh', ['-c', 'command -v git'], { encoding: 'utf8' }).trim(), join(bin, 'git'));
    vi.stubEnv('PATH', bin);

    expect(await asked(mine)).toContain('Open pull requests were not read: `gh` is not installed.');
  });

  it("does not take a fork's pull request on this checkout's branch name for this change", async () => {
    const root = primary();
    const mine = worktree(root, 'mine');
    edit(mine, 'src/a.ts', 5, 'export const line5 = 50;');
    pullRequests([{ number: 12, headRefOid: 'f'.repeat(40), headRefName: 'mine', isCrossRepository: true, files: [{ path: 'src/a.ts' }] }]);

    const out = await asked(mine);
    expect(out).toContain('pull request #12 (mine)');
    expect(out).toContain('  same file: src/a.ts');
  });

  it('names the pull requests as not read when `gh` answers with something that is not its JSON', async () => {
    const root = primary();
    const mine = worktree(root, 'mine');
    gh("echo 'not json'");

    expect(await asked(mine)).toContain('Open pull requests were not read: `gh pr list` answered with something that is not its JSON.');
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

  it('as the tool, says how to name the mainline when the clone has none', () => {
    const root = primary();
    const mine = worktree(root, 'mine');
    git(['symbolic-ref', '--delete', 'refs/remotes/origin/HEAD'], root);

    expect(() => concurrent.run(undefined, {}, { root: mine })).toThrow('git remote set-head origin --auto');
  });

  it('answers as the `docs_concurrent` tool for the checkout the host names, and refuses without one', async () => {
    const root = primary();
    const mine = worktree(root, 'mine');
    const theirs = worktree(root, 'theirs');
    edit(mine, 'src/a.ts', 5, 'export const line5 = 50;');
    edit(theirs, 'src/a.ts', 5, 'export const line5 = 500;');

    expect(await concurrent.run(undefined, {}, { root: mine })).toContain(`worktree ${theirs} (theirs)`);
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
