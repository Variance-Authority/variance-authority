import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { landedChanges, unheldBy } from './landed-changes.js';

/** A repository whose commits are dated, so a window can leave some out. */
function repository(): { readonly root: string; readonly commit: (day: string, message: string, edit: () => void) => string; readonly git: (args: readonly string[], day?: string) => string } {
  const root = mkdtempSync(join(tmpdir(), 'va-landed-'));
  const git = (args: readonly string[], day = '2026-11-01'): string =>
    execFileSync('git', ['-c', 'user.name=Dev', '-c', 'user.email=dev@acme.test', ...args], {
      cwd: root,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, GIT_AUTHOR_DATE: `${day}T12:00:00Z`, GIT_COMMITTER_DATE: `${day}T12:00:00Z` },
    });
  git(['init', '--quiet', '--initial-branch', 'main']);
  mkdirSync(join(root, 'src'));
  const commit = (day: string, message: string, edit: () => void): string => {
    edit();
    git(['add', '-A'], day);
    git(['commit', '--quiet', '-m', message], day);
    return git(['rev-parse', 'HEAD']).trim();
  };
  return { root, commit, git };
}

/** Rewrite lines `from`..`to` of a file, one-based, each to `word`. */
function rewrite(root: string, file: string, from: number, to: number, word: string): () => void {
  return () => {
    const lines = readFileSync(join(root, file), 'utf8').split('\n');
    for (let at = from; at <= to; at++) lines[at - 1] = `${word} ${String(at)}`;
    writeFileSync(join(root, file), lines.join('\n'));
  };
}

const twenty = Array.from({ length: 20 }, (_, at) => `line ${String(at + 1)}`).join('\n') + '\n';

describe('landedChanges', () => {
  it('keeps the window\'s commits that touched the area, and names the lines two of them changed', () => {
    const { root, commit } = repository();
    commit('2026-10-01', 'start', () => {
      writeFileSync(join(root, 'src/a.ts'), twenty);
      writeFileSync(join(root, 'src/b.ts'), twenty);
    });
    const first = commit('2026-11-02', 'first', rewrite(root, 'src/a.ts', 3, 5, 'first'));
    const tail = commit('2026-11-03', 'tail', rewrite(root, 'src/a.ts', 15, 18, 'tail'));
    commit('2026-11-04', 'other file', rewrite(root, 'src/b.ts', 3, 5, 'other'));
    const again = commit('2026-11-05', 'again', rewrite(root, 'src/a.ts', 3, 5, 'again'));
    commit('2026-11-06', 'readme', () => writeFileSync(join(root, 'README.md'), 'hello\n'));

    const landed = landedChanges(root, 'main', '2026-11-01', ['src/a.ts']);

    expect(landed.commits.map(({ commit: sha }) => sha)).toEqual([again, tail, first]);
    expect(landed.regions).toEqual([
      { file: 'src/a.ts', start: 3, end: 5, commits: [again, first] },
      { file: 'src/a.ts', start: 15, end: 18, commits: [tail] },
    ]);
    expect(landed.cuts).toEqual([]);
    expect(landed.unheld).toEqual([]);
  });

  it('lists a commit that only deleted lines, or a whole file, and gives it no region: it wrote no line the checkout holds', () => {
    const { root, commit } = repository();
    commit('2026-10-01', 'start', () => {
      writeFileSync(join(root, 'src/a.ts'), twenty);
      writeFileSync(join(root, 'src/gone.ts'), twenty);
    });
    const wrote = commit('2026-11-02', 'wrote', rewrite(root, 'src/a.ts', 9, 9, 'wrote'));
    const cut = commit('2026-11-03', 'cut', () => {
      const lines = readFileSync(join(root, 'src/a.ts'), 'utf8').split('\n');
      lines.splice(9, 2);
      writeFileSync(join(root, 'src/a.ts'), lines.join('\n'));
    });
    const gone = commit('2026-11-04', 'gone', () => execFileSync('git', ['rm', '--quiet', 'src/gone.ts'], { cwd: root }));

    const landed = landedChanges(root, 'main', '2026-11-01', ['src']);

    expect(landed.commits.map(({ commit: sha }) => sha)).toEqual([gone, cut, wrote]);
    expect(landed.regions).toEqual([{ file: 'src/a.ts', start: 9, end: 9, commits: [wrote] }]);
  });

  it('gives a file the window wrote and the checkout no longer holds no region, and keeps both commits listed', () => {
    const { root, commit } = repository();
    commit('2026-10-01', 'start', () => {
      writeFileSync(join(root, 'src/a.ts'), twenty);
      writeFileSync(join(root, 'src/gone.ts'), twenty);
    });
    const wrote = commit('2026-11-02', 'wrote', rewrite(root, 'src/gone.ts', 9, 9, 'wrote'));
    const gone = commit('2026-11-03', 'gone', () => execFileSync('git', ['rm', '--quiet', 'src/gone.ts'], { cwd: root }));

    const landed = landedChanges(root, 'main', '2026-11-01', ['src']);

    expect(landed.commits.map(({ commit: sha }) => sha)).toEqual([gone, wrote]);
    expect(landed.regions).toEqual([]);
  });

  it('gives a file the checkout removed without a commit no region', () => {
    const { root, commit } = repository();
    commit('2026-10-01', 'start', () => writeFileSync(join(root, 'src/gone.ts'), twenty));
    const wrote = commit('2026-11-02', 'wrote', rewrite(root, 'src/gone.ts', 9, 9, 'wrote'));
    execFileSync('git', ['rm', '--quiet', 'src/gone.ts'], { cwd: root });

    const landed = landedChanges(root, 'main', '2026-11-01', ['src']);

    expect(landed.commits.map(({ commit: sha }) => sha)).toEqual([wrote]);
    expect(landed.regions).toEqual([]);
  });

  it('gives a line the window inserted and a later commit deleted no region, rather than charging the lines around its gap', () => {
    const { root, commit } = repository();
    commit('2026-10-01', 'start', () => writeFileSync(join(root, 'src/a.ts'), twenty));
    const early = commit('2026-11-02', 'early', rewrite(root, 'src/a.ts', 12, 12, 'early'));
    const inserted = commit('2026-11-03', 'inserted', () => {
      const lines = readFileSync(join(root, 'src/a.ts'), 'utf8').split('\n');
      lines.splice(11, 0, 'inserted');
      writeFileSync(join(root, 'src/a.ts'), lines.join('\n'));
    });
    const deleted = commit('2026-11-04', 'deleted', () => {
      const lines = readFileSync(join(root, 'src/a.ts'), 'utf8').split('\n');
      lines.splice(11, 1);
      writeFileSync(join(root, 'src/a.ts'), lines.join('\n'));
    });

    const landed = landedChanges(root, 'main', '2026-11-01', ['src/a.ts']);

    expect(landed.commits.map(({ commit: sha }) => sha)).toEqual([deleted, inserted, early]);
    expect(landed.regions).toEqual([{ file: 'src/a.ts', start: 12, end: 12, commits: [early] }]);
  });

  it('credits a line a later commit rewrote together with removing another at the hunk, and names the pairing it cannot read', () => {
    const { root, commit } = repository();
    commit('2026-10-01', 'start', () => writeFileSync(join(root, 'src/a.ts'), twenty));
    const inserted = commit('2026-11-02', 'inserted', () => {
      const lines = readFileSync(join(root, 'src/a.ts'), 'utf8').split('\n');
      lines.splice(11, 0, 'inserted');
      writeFileSync(join(root, 'src/a.ts'), lines.join('\n'));
    });
    // One hunk of two old lines and one new: git does not say which of them became the new one.
    const rewrote = commit('2026-11-03', 'rewrote', () => {
      const lines = readFileSync(join(root, 'src/a.ts'), 'utf8').split('\n');
      lines.splice(11, 2, 'rewritten 12');
      writeFileSync(join(root, 'src/a.ts'), lines.join('\n'));
    });

    const landed = landedChanges(root, 'main', '2026-11-01', ['src/a.ts']);

    expect(landed.regions).toEqual([{ file: 'src/a.ts', start: 12, end: 12, commits: [rewrote, inserted] }]);
    expect(landed.unpaired).toEqual([{ file: 'src/a.ts', commit: inserted }]);
  });

  it('names the pairing it cannot read when a later hunk of as many lines rewrote a commit\'s line and its neighbour', () => {
    const { root, commit } = repository();
    commit('2026-10-01', 'start', () => writeFileSync(join(root, 'src/a.ts'), twenty));
    const first = commit('2026-11-02', 'first', rewrite(root, 'src/a.ts', 10, 10, 'first'));
    // Two old lines and two new: equal counts do not say line 11 is not the rewrite of line 10.
    const both = commit('2026-11-03', 'both', rewrite(root, 'src/a.ts', 10, 11, 'both'));

    const landed = landedChanges(root, 'main', '2026-11-01', ['src/a.ts']);

    expect(landed.regions).toEqual([{ file: 'src/a.ts', start: 10, end: 11, commits: [both, first] }]);
    expect(landed.unpaired).toEqual([{ file: 'src/a.ts', commit: first }]);
  });

  it('places lines a commit only removed after the checkout line they stood below, and leaves them unplaced once a later commit changed their neighbours', () => {
    const { root, commit } = repository();
    commit('2026-10-01', 'start', () => writeFileSync(join(root, 'src/a.ts'), twenty));
    const cut = (from: number, count: number): void => {
      const lines = readFileSync(join(root, 'src/a.ts'), 'utf8').split('\n');
      lines.splice(from, count);
      writeFileSync(join(root, 'src/a.ts'), lines.join('\n'));
    };
    const above = commit('2026-11-02', 'removed 3', () => cut(2, 1));
    const below = commit('2026-11-03', 'removed 15 and 16', () => cut(13, 2));
    const after = commit('2026-11-04', 'rewrote 2', rewrite(root, 'src/a.ts', 2, 2, 'two'));

    const landed = landedChanges(root, 'main', '2026-11-01', ['src/a.ts']);

    expect(landed.regions).toEqual([{ file: 'src/a.ts', start: 2, end: 2, commits: [after] }]);
    expect(landed.removals).toEqual([{ file: 'src/a.ts', commit: below, after: 13 }, { file: 'src/a.ts', commit: above }]);
  });

  it('reads an asked path as the file it names, not as a pattern: `a[1].ts` is not `a1.ts`', () => {
    const { root, commit } = repository();
    commit('2026-10-01', 'start', () => {
      writeFileSync(join(root, 'src/a[1].ts'), twenty);
      writeFileSync(join(root, 'src/a1.ts'), twenty);
    });
    const named = commit('2026-11-02', 'named', rewrite(root, 'src/a[1].ts', 3, 3, 'named'));
    commit('2026-11-03', 'pattern', rewrite(root, 'src/a1.ts', 9, 9, 'pattern'));

    const landed = landedChanges(root, 'main', '2026-11-01', ['src/a[1].ts']);

    expect(landed.commits.map(({ commit: sha }) => sha)).toEqual([named]);
    expect(landed.regions).toEqual([{ file: 'src/a[1].ts', start: 3, end: 3, commits: [named] }]);
  });

  it('credits a commit that deleted lines in one place and wrote in another, in one file, with the lines it wrote alone', () => {
    const { root, commit } = repository();
    commit('2026-10-01', 'start', () => writeFileSync(join(root, 'src/a.ts'), twenty));
    const mixed = commit('2026-11-02', 'mixed', () => {
      const lines = readFileSync(join(root, 'src/a.ts'), 'utf8').split('\n');
      lines[11] = 'wrote';
      lines.splice(2, 2);
      writeFileSync(join(root, 'src/a.ts'), lines.join('\n'));
    });

    const landed = landedChanges(root, 'main', '2026-11-01', ['src']);

    expect(landed.commits.map(({ commit: sha }) => sha)).toEqual([mixed]);
    expect(landed.regions).toEqual([{ file: 'src/a.ts', start: 10, end: 10, commits: [mixed] }]);
  });

  it('reads a merge as one commit, compared with its first parent, and leaves the side branch\'s own commits out', () => {
    const { root, commit, git } = repository();
    commit('2026-10-01', 'start', () => writeFileSync(join(root, 'src/a.ts'), twenty));
    git(['checkout', '--quiet', '-b', 'side'], '2026-11-02');
    const side = commit('2026-11-02', 'side', rewrite(root, 'src/a.ts', 10, 10, 'side'));
    git(['checkout', '--quiet', 'main'], '2026-11-03');
    git(['merge', '--quiet', '--no-ff', '-m', 'merge side', 'side'], '2026-11-03');
    const merge = git(['rev-parse', 'HEAD']).trim();

    const landed = landedChanges(root, 'main', '2026-11-01', ['src']);

    expect(landed.commits.map(({ commit: sha }) => sha)).toEqual([merge]);
    expect(landed.commits.map(({ commit: sha }) => sha)).not.toContain(side);
    expect(landed.regions).toEqual([{ file: 'src/a.ts', start: 10, end: 10, commits: [merge] }]);
  });

  it('carries a commit\'s lines into the numbers the checkout holds them in', () => {
    const { root, commit } = repository();
    commit('2026-10-01', 'start', () => writeFileSync(join(root, 'src/a.ts'), twenty));
    const edit = commit('2026-11-02', 'edit', rewrite(root, 'src/a.ts', 15, 15, 'edit'));
    // Three lines inserted above, uncommitted: line 15 is line 18 now.
    writeFileSync(join(root, 'src/a.ts'), `one\ntwo\nthree\n${readFileSync(join(root, 'src/a.ts'), 'utf8')}`);

    expect(landedChanges(root, 'main', '2026-11-01', ['src/a.ts']).regions).toEqual([{ file: 'src/a.ts', start: 18, end: 18, commits: [edit] }]);
  });

  it('names a file the window moved in from another path as the cut', () => {
    const { root, commit, git } = repository();
    commit('2026-10-01', 'start', () => writeFileSync(join(root, 'src/old.ts'), twenty));
    git(['mv', 'src/old.ts', 'src/a.ts'], '2026-11-02');
    const moved = commit('2026-11-02', 'move', () => undefined);

    expect(landedChanges(root, 'main', '2026-11-01', ['src/a.ts']).cuts).toEqual([{ file: 'src/a.ts', from: 'src/old.ts', commit: moved }]);
  });

  it('names the window\'s commits a checkout behind the mainline does not hold', () => {
    const { root, commit, git } = repository();
    commit('2026-10-01', 'start', () => writeFileSync(join(root, 'src/a.ts'), twenty));
    const held = commit('2026-11-02', 'held', rewrite(root, 'src/a.ts', 3, 5, 'held'));
    const ahead = commit('2026-11-03', 'ahead', rewrite(root, 'src/a.ts', 9, 9, 'ahead'));
    git(['update-ref', 'refs/remotes/origin/main', ahead]);
    git(['checkout', '--quiet', '--detach', held]);

    const landed = landedChanges(root, 'refs/remotes/origin/main', '2026-11-01', ['src/a.ts']);

    expect(landed.commits.map(({ commit: sha }) => sha)).toEqual([ahead, held]);
    expect(landed.unheld).toEqual([ahead]);
  });
  it('keeps a commit of the window whose descendant was dated before it, and names it unheld when the checkout lacks it', () => {
    const { root, commit, git } = repository();
    commit('2026-10-01', 'start', () => writeFileSync(join(root, 'src/a.ts'), twenty));
    const base = git(['rev-parse', 'HEAD']).trim();
    const inside = commit('2026-11-02', 'inside', rewrite(root, 'src/a.ts', 3, 5, 'inside'));
    commit('2026-10-15', 'backdated', rewrite(root, 'src/a.ts', 9, 9, 'backdated'));
    const last = commit('2026-11-04', 'last', rewrite(root, 'src/a.ts', 15, 15, 'last'));

    const landed = landedChanges(root, 'main', '2026-11-01', ['src/a.ts']);

    expect(landed.commits.map(({ commit: sha }) => sha)).toEqual([last, inside]);
    expect(unheldBy(root, landed, base)).toEqual([last, inside]);
  });
});
