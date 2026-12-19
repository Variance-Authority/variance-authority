// compass: variance-authority.reach.relations
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { mapPane, type ViewConcurrent, type ViewMap } from '@variance-authority/report/map';
import { describe, expect, it, vi } from 'vitest';
import { commit, gh, git, home, pullRequests, worktree, write } from './ask-concurrent.fixture.js';
import { viewOutput } from './view-command.js';
import { readConcurrent, readTouching } from './view-concurrent-read.js';
import { atMainline, mappedWorkspace, recordWorkspace } from './view-map.fixture.js';

const NOW = Date.parse('2026-06-15T12:00:00Z');
const DAYS_14 = 14 * 86_400_000;
const core = 'packages/core/src/index.ts';
const kit = 'packages/kit/src/index.ts';

/** The mapped workspace as a clone of a repository on GitHub, at its mainline. */
async function cloned(): Promise<string> {
  const root = await mappedWorkspace();
  git(['remote', 'add', 'origin', 'https://github.com/acme/app.git'], root);
  atMainline(root);
  return root;
}

/** The page `variance view` writes for `root`, `--concurrent` when `concurrent`: the changes touching this checkout's alone. */
async function carried(root: string, concurrent = true): Promise<{ readonly concurrent: ViewConcurrent | undefined; readonly map: ViewMap }> {
  const page = readFileSync((await viewOutput({ command: 'view', ...(concurrent ? { concurrent } : {}) }, root, { now: NOW })).out.trim(), 'utf8');
  const json = (id: string): unknown => {
    const held = new RegExp(`<script id="${id}"[^>]*>(.*?)</script>`, 'u').exec(page)?.[1];
    return held === undefined ? undefined : JSON.parse(held);
  };
  return { concurrent: json('concurrent') as ViewConcurrent | undefined, map: json('map') as ViewMap };
}

const MAINLINE = { ref: 'refs/remotes/origin/HEAD', spoken: 'origin/main', remote: 'origin' };

/** Every unmerged change, as the live Map's pane reads them beside the whole page. */
async function everyone(root: string): Promise<{ readonly concurrent: ViewConcurrent; readonly map: ViewMap }> {
  const { map } = await carried(root, false);
  return { map, concurrent: (await readConcurrent(root, MAINLINE, NOW, map)).concurrent };
}

const rowsOf = ({ map, concurrent }: Awaited<ReturnType<typeof carried>>, name: string, id: string) => {
  const table = mapPane(map, { concurrent }).detail('package', name)?.tables.find((one) => one.id === id);
  return table === undefined ? undefined : Array.from({ length: table.count }, (_, row) => table.columns.map((column) => column.at(row)));
};
const counted = (read: Awaited<ReturnType<typeof carried>>) =>
  ['@t/core', '@t/kit', '@t/lone'].map((name) => mapPane(read.map, { concurrent: read.concurrent }).detail('package', name)!.facts.find(([fact]) => fact === 'unmerged changes')?.[1]);
const noted = (read: Awaited<ReturnType<typeof carried>>, name: string) => mapPane(read.map, { concurrent: read.concurrent }).tab.facts().find(([fact]) => fact === name)?.[1];

describe('where unmerged work is, as the live Map reads every change', () => {
  it('counts the worktrees that edit each package, and a package names them with the files each edits', async () => {
    const root = await cloned();
    pullRequests([]);
    const one = worktree(root, 'one');
    write(one, core, 'export const core = () => 2;\n');
    write(one, 'packages/core/README.md', 'core\n');
    const two = worktree(root, 'two');
    write(two, core, 'export const core = () => 3;\n');
    write(two, kit, 'export const kit = () => 3;\n');
    commit(two, 'two');
    const read = await everyone(root);
    expect(counted(read)).toEqual([2, 1, 0]);
    expect(rowsOf(read, '@t/core', 'unmerged')).toEqual([[`worktree ${one} (one)`, 2], [`worktree ${two} (two)`, 1]]);
    expect(rowsOf(read, '@t/core', 'unmerged-files')).toEqual([
      [`worktree ${one} (one)`, 'packages/core/README.md'],
      [`worktree ${one} (one)`, core],
      [`worktree ${two} (two)`, core],
    ]);
    expect(noted(read, 'unmerged work')).toBe('2 unmerged changes, each read from where it left origin/main, at 2026-06-15 12:00 UTC; 2 of them edit a package here');
  });

  it('counts a worktree and its pull request once, marks this checkout, and counts a pull request no worktree holds', async () => {
    const root = await cloned();
    const one = worktree(root, 'one');
    write(one, core, 'export const core = () => 2;\n');
    commit(one, 'one');
    write(root, core, 'export const core = () => 4;\n');
    pullRequests([
      { number: 4, headRefName: 'one', headRefOid: git(['rev-parse', 'HEAD'], one).trim(), baseRefName: 'main', files: [{ path: core }], isCrossRepository: false },
      { number: 5, headRefName: 'far', headRefOid: 'f'.repeat(40), baseRefName: 'release', files: [{ path: kit }], isCrossRepository: false },
    ]);
    const read = await everyone(root);
    expect(counted(read)).toEqual([2, 1, 0]);
    const changes = rowsOf(read, '@t/core', 'unmerged')!.map(([change]) => String(change));
    expect(changes).toContain(`worktree ${one} (one), pull request #4 (one)`);
    expect(changes.filter((change) => change.endsWith(', this checkout'))).toEqual([expect.stringContaining(`${basename(root)} (`)]);
    expect(rowsOf(read, '@t/kit', 'unmerged')).toEqual([['pull request #5 (far)', 1]]);
    expect(noted(read, 'not read whole')).toBe('#5: `gh` lists its files against `release`, not the mainline, so what it changes may differ from this.');
  });

  it('counts a branch cut from another with the files of both, and a squashed one for as long as its worktree stands', async () => {
    const root = await cloned();
    pullRequests([]);
    const parent = worktree(root, 'parent');
    write(parent, core, 'export const core = () => 2;\n');
    commit(parent, 'parent');
    const child = worktree(root, 'child');
    git(['reset', '--hard', 'parent'], child);
    write(child, kit, 'export const kit = () => 3;\n');
    expect(counted(await everyone(root))).toEqual([2, 1, 0]);

    git(['merge', '--squash', 'parent'], root);
    commit(root, 'parent, squashed');
    atMainline(root);
    expect(counted(await everyone(root))).toEqual([2, 1, 0]);
  });

  it('names a worktree that could not be read and a forge that did not answer', async () => {
    const root = await cloned();
    const gone = worktree(root, 'gone');
    rmSync(gone, { recursive: true });
    const read = await everyone(root);
    expect(noted(read, 'not read whole')).toMatch(/^Open pull requests were not read: `gh pr list` .*\. Worktree .*gone could not be read\.$/u);
    expect(counted(read)).toEqual([0, 0, 0]);
  });

  it('places the unmerged work a fresh worktree sees by the manifests of its packages, and reads no record, history or share', async () => {
    const root = await cloned();
    pullRequests([]);
    const one = worktree(root, 'one');
    write(one, core, 'export const core = () => 2;\n');
    const fresh = worktree(root, 'fresh');
    write(fresh, core, 'export const core = () => 3;\n');
    write(fresh, 'variance.config.json', JSON.stringify({ share: { kind: 'directory', root: join(home, 'share'), mainlines: ['main'] } }));
    // A worktree just cut keeps nothing yet: no code map, no mirror of the share.
    vi.stubEnv('VARIANCE_AUTHORITY_CACHE', join(home, 'fresh-cache'));
    recordWorkspace(fresh);
    const said: string[] = [];
    try {
      const page = readFileSync((await viewOutput({ command: 'view', concurrent: true }, fresh, { now: NOW, progress: (line) => said.push(line) })).out.trim(), 'utf8');
      const json = (id: string): unknown => {
        const held = new RegExp(`<script id="${id}"[^>]*>(.*?)</script>`, 'u').exec(page)?.[1];
        return held === undefined ? undefined : JSON.parse(held);
      };
      const read = { concurrent: json('concurrent') as ViewConcurrent, map: json('map') as ViewMap };
      expect(rowsOf(read, '@t/core', 'unmerged')).toEqual([[`worktree ${fresh} (fresh), this checkout`, 1], [`worktree ${one} (one)`, 1]]);
      expect(['recording', 'tests', 'history', 'own', 'grades', 'change', 'landed'].filter((id) => page.includes(`<script id="${id}"`))).toEqual([]);
      expect(said).toEqual([]);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it('says why nothing was read where no mainline is known', async () => {
    const root = await mappedWorkspace();
    const read = await carried(root);
    expect(read.concurrent).toEqual({ unread: 'no mainline could be chosen for this checkout' });
    // The page of its own draws no package it has no change for: the pane says why.
    expect(noted(read, 'unmerged work')).toBe('not read: no mainline could be chosen for this checkout');
  });

  it('says why nothing was read where git does not hold the mainline', async () => {
    const root = await cloned();
    const { map } = await carried(root, false);
    const gone = { ref: 'refs/remotes/origin/gone', spoken: 'origin/gone', remote: 'origin' };
    expect((await readConcurrent(root, gone, NOW, map)).concurrent).toEqual({ unread: expect.stringContaining('`refs/remotes/origin/gone` could not be read') });
    expect((await readTouching(root, gone, NOW, DAYS_14)).concurrent).toEqual({ unread: expect.stringContaining('origin/gone') });
  });

  it('reads no worktree and asks no forge unless it is asked to', async () => {
    const root = await cloned();
    const asked = join(home, 'gh-asked');
    gh(`echo "$*" >> '${asked}'; exit 1`);
    write(worktree(root, 'one'), core, 'export const core = () => 2;\n');
    const read = await carried(root, false);
    expect(read.concurrent).toBeUndefined();
    expect(counted(read)).toEqual([undefined, undefined, undefined]);
    expect(() => readFileSync(asked)).toThrow('ENOENT');
  });
});

/**
 * A branch of `origin` as a fetch would have left it: one commit on the mainline writing `file`,
 * committed `when`; when `unreadable`, on top of another whose object is then deleted, so that
 * any walk of its commits fails.
 */
function branch(root: string, name: string, file: string, when: string, { unreadable = false, from, remote = 'origin' }: { readonly unreadable?: boolean; readonly from?: string; readonly remote?: string } = {}): void {
  const env = { ...process.env, GIT_AUTHOR_DATE: when, GIT_COMMITTER_DATE: when };
  const run = (args: readonly string[]): string => execFileSync('git', ['-c', 'user.name=Dev', '-c', 'user.email=dev@acme.test', ...args], { cwd: root, encoding: 'utf8', stdio: 'pipe', env }).trim();
  const tree = worktree(root, `cut-${name}`);
  if (from !== undefined) git(['reset', '--quiet', '--hard', from], tree);
  write(tree, file, `export const ${name.replace(/\W/gu, '')} = 1;\n`);
  git(['add', '-A'], tree);
  run(['-C', tree, 'commit', '--quiet', '-m', name]);
  const lost = run(['-C', tree, 'rev-parse', 'HEAD']);
  if (unreadable) {
    write(tree, file, 'export const later = 2;\n');
    git(['add', '-A'], tree);
    run(['-C', tree, 'commit', '--quiet', '-m', `${name}, later`]);
  }
  git(['update-ref', `refs/remotes/${remote}/${name}`, run(['-C', tree, 'rev-parse', 'HEAD'])], root);
  git(['worktree', 'remove', '--force', tree], root);
  if (unreadable) rmSync(join(root, '.git', 'objects', lost.slice(0, 2), lost.slice(2)));
}

describe('the unmerged work that touches this checkout, as `variance view --concurrent` reads it', () => {
  it('names the worktrees and the mainline remote\'s branches that edit a package this checkout edits, each with its files from where it left the mainline, asks no forge, and never walks a branch older than the window', async () => {
    const root = await cloned();
    const asked = join(home, 'gh-asked');
    gh(`echo "$*" >> '${asked}'; exit 1`);
    write(root, core, 'export const core = () => 4;\n');
    const two = worktree(root, 'two');
    write(two, core, 'export const core = () => 2;\n');
    write(worktree(root, 'apart'), kit, 'export const kit = () => 2;\n');
    branch(root, 'near', 'packages/core/src/near.ts', '2026-06-10T12:00:00Z');
    branch(root, 'kit-only', 'packages/kit/src/far.ts', '2026-06-10T12:00:00Z');
    branch(root, 'stale', 'packages/core/src/stale.ts', '2024-01-10T12:00:00Z', { unreadable: true });
    // Cut from another open branch: its change from the mainline holds that branch's files too.
    branch(root, 'stacked', 'packages/kit/src/stacked.ts', '2026-06-11T12:00:00Z', { from: 'refs/remotes/origin/near' });
    // Another remote's branches are not the mainline's concurrent work.
    branch(root, 'elsewhere', 'packages/core/src/elsewhere.ts', '2026-06-10T12:00:00Z', { remote: 'upstream' });

    const read = await carried(root);
    const own = rowsOf(read, '@t/core', 'unmerged')!.map(([change]) => String(change));
    expect(own).toHaveLength(4);
    expect(own).toEqual(expect.arrayContaining([expect.stringMatching(/, this checkout$/u), `worktree ${two} (two)`, 'branch origin/near', 'branch origin/stacked']));
    expect(rowsOf(read, '@t/core', 'unmerged-files')).toEqual(expect.arrayContaining([['branch origin/stacked', 'packages/core/src/near.ts']]));
    expect(rowsOf(read, '@t/kit', 'unmerged')).toBeUndefined();
    expect(noted(read, 'unmerged work')).toBe('3 other unmerged changes edit a package this checkout edits, each read from where it left origin/main, at 2026-06-15 12:00 UTC, and the remote branches as last fetched; 1 branch last committed over 14 days ago was not read');
    expect(existsSync(asked)).toBe(false);
  });

  it('reads no other change where this checkout changes nothing', async () => {
    const root = await cloned();
    const asked = join(home, 'gh-asked');
    gh(`echo "$*" >> '${asked}'; exit 1`);
    write(worktree(root, 'one'), core, 'export const core = () => 2;\n');
    branch(root, 'unreadable', 'packages/core/src/near.ts', '2026-06-10T12:00:00Z', { unreadable: true });
    const read = await carried(root);
    expect(read.concurrent).toEqual({ unread: 'this checkout changes nothing from origin/main, so no other change can touch it' });
    expect(existsSync(asked)).toBe(false);
  });

  it('says this checkout\'s change could not be read where git cannot read its index', async () => {
    const root = await cloned();
    writeFileSync(join(root, '.git', 'index'), 'not an index');
    expect((await carried(root)).concurrent).toEqual({ unread: expect.stringContaining('git could not read this checkout\'s change') });
  });

  it('counts this checkout\'s pushed branch as its own change, and names a worktree and a branch it could not read', async () => {
    const root = await cloned();
    git(['checkout', '--quiet', '-b', 'mine'], root);
    write(root, core, 'export const core = () => 4;\n');
    commit(root, 'mine');
    git(['update-ref', 'refs/remotes/origin/mine', 'HEAD'], root);
    rmSync(worktree(root, 'gone'), { recursive: true });
    orphan(root, 'orphan', 'packages/core/src/orphan.ts', '2026-06-10T12:00:00Z');

    const read = await carried(root);
    expect(rowsOf(read, '@t/core', 'unmerged')!.map(([change]) => String(change))).toEqual([expect.stringMatching(/ \(mine\), this checkout$/u)]);
    expect(read.concurrent).toMatchObject({ missed: expect.arrayContaining([expect.stringMatching(/^worktree .*gone \(gone\) could not be read$/u), 'branch origin/orphan could not be read']) });
  });
});

/** A branch of `origin` that shares no history with the mainline: one commit writing `file`, committed `when`. */
function orphan(root: string, name: string, file: string, when: string): void {
  const env = { ...process.env, GIT_AUTHOR_DATE: when, GIT_COMMITTER_DATE: when, GIT_INDEX_FILE: join(root, '.git', `index-${name}`) };
  const run = (args: readonly string[], input?: string): string => execFileSync('git', ['-c', 'user.name=Dev', '-c', 'user.email=dev@acme.test', ...args], { cwd: root, encoding: 'utf8', stdio: 'pipe', env, ...(input === undefined ? {} : { input }) }).trim();
  const blob = run(['hash-object', '-w', '--stdin'], `export const ${name} = 1;\n`);
  run(['update-index', '--add', '--cacheinfo', `100644,${blob},${file}`]);
  git(['update-ref', `refs/remotes/origin/${name}`, run(['commit-tree', run(['write-tree']), '-m', name])], root);
  rmSync(env.GIT_INDEX_FILE);
}
