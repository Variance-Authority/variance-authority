// compass: variance-authority.reach.relations
import { readFileSync, rmSync } from 'node:fs';
import { basename, join } from 'node:path';
import { mapPane, type ViewConcurrent, type ViewMap } from '@variance-authority/report/map';
import { describe, expect, it, vi } from 'vitest';
import { commit, gh, git, home, pullRequests, worktree, write } from './ask-concurrent.fixture.js';
import { viewOutput } from './view-command.js';
import { readConcurrent } from './view-concurrent-read.js';
import { atMainline, mappedWorkspace, recordWorkspace } from './view-map.fixture.js';

const NOW = Date.parse('2026-06-15T12:00:00Z');
const core = 'packages/core/src/index.ts';
const kit = 'packages/kit/src/index.ts';

/** The mapped workspace as a clone of a repository on GitHub, at its mainline. */
async function cloned(): Promise<string> {
  const root = await mappedWorkspace();
  git(['remote', 'add', 'origin', 'https://github.com/acme/app.git'], root);
  atMainline(root);
  return root;
}

async function carried(root: string, concurrent = true): Promise<{ readonly concurrent: ViewConcurrent | undefined; readonly map: ViewMap }> {
  const page = readFileSync((await viewOutput({ command: 'view', ...(concurrent ? { concurrent } : {}) }, root, { now: NOW })).out.trim(), 'utf8');
  const json = (id: string): unknown => {
    const held = new RegExp(`<script id="${id}"[^>]*>(.*?)</script>`, 'u').exec(page)?.[1];
    return held === undefined ? undefined : JSON.parse(held);
  };
  return { concurrent: json('concurrent') as ViewConcurrent | undefined, map: json('map') as ViewMap };
}

const rowsOf = ({ map, concurrent }: Awaited<ReturnType<typeof carried>>, name: string, id: string) => {
  const table = mapPane(map, { concurrent }).detail('package', name)!.tables.find((one) => one.id === id);
  return table === undefined ? undefined : Array.from({ length: table.count }, (_, row) => table.columns.map((column) => column.at(row)));
};
const counted = (read: Awaited<ReturnType<typeof carried>>) =>
  ['@t/core', '@t/kit', '@t/lone'].map((name) => mapPane(read.map, { concurrent: read.concurrent }).detail('package', name)!.facts.find(([fact]) => fact === 'unmerged changes')?.[1]);
const noted = (read: Awaited<ReturnType<typeof carried>>, name: string) => mapPane(read.map, { concurrent: read.concurrent }).tab.facts().find(([fact]) => fact === name)?.[1];

describe('where unmerged work is, as a page of `variance view --concurrent` carries it', () => {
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
    const read = await carried(root);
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
    const read = await carried(root);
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
    expect(counted(await carried(root))).toEqual([2, 1, 0]);

    git(['merge', '--squash', 'parent'], root);
    commit(root, 'parent, squashed');
    atMainline(root);
    expect(counted(await carried(root))).toEqual([2, 1, 0]);
  });

  it('names a worktree that could not be read and a forge that did not answer', async () => {
    const root = await cloned();
    const gone = worktree(root, 'gone');
    rmSync(gone, { recursive: true });
    const read = await carried(root);
    expect(noted(read, 'not read whole')).toMatch(/^Open pull requests were not read: `gh pr list` .*\. Worktree .*gone could not be read\.$/u);
    expect(counted(read)).toEqual([0, 0, 0]);
  });

  it('places the unmerged work a fresh worktree sees by the manifests of its packages, and reads no record, history or share', async () => {
    const root = await cloned();
    pullRequests([]);
    const one = worktree(root, 'one');
    write(one, core, 'export const core = () => 2;\n');
    const fresh = worktree(root, 'fresh');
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
      expect(rowsOf(read, '@t/core', 'unmerged')).toEqual([[`worktree ${one} (one)`, 1]]);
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
    expect(counted(read)[0]).toBe('not read: no mainline could be chosen for this checkout');
  });

  it('says why nothing was read where git does not hold the mainline', async () => {
    const root = await cloned();
    const { map } = await carried(root, false);
    const gone = { ref: 'refs/remotes/origin/gone', spoken: 'origin/gone', remote: 'origin' };
    expect((await readConcurrent(root, gone, NOW, map)).concurrent).toEqual({ unread: expect.stringContaining('`refs/remotes/origin/gone` could not be read') });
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
