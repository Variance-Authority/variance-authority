// compass: variance-authority.reach.relations
import { readFileSync, rmSync } from 'node:fs';
import { basename } from 'node:path';
import { mapPane, type ViewConcurrent, type ViewMap } from '@variance-authority/report/map';
import { describe, expect, it } from 'vitest';
import { commit, fetched, git, leftAlone, worktree, write } from './ask-concurrent.fixture.js';
import { viewOutput } from './view-command.js';
import { readConcurrent } from './view-concurrent-read.js';
import { atMainline, mappedWorkspace } from './view-map.fixture.js';

const NOW = Date.now();
const core = 'packages/core/src/index.ts';
const kit = 'packages/kit/src/index.ts';
const app = 'packages/app/src/index.ts';

/** This checkout's own change, in a package no other change in these cases edits, so there is work to set the others beside. */
const mine = (root: string, value = 0): void => write(root, app, `export const app = () => ${String(value)};\n`);

/** The mapped workspace as a clone with a remote, at its mainline. */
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
    const one = worktree(root, 'one');
    write(one, core, 'export const core = () => 2;\n');
    write(one, 'packages/core/README.md', 'core\n');
    const two = worktree(root, 'two');
    write(two, core, 'export const core = () => 3;\n');
    write(two, kit, 'export const kit = () => 3;\n');
    commit(two, 'two');
    mine(root);
    const read = await carried(root);
    expect(counted(read)).toEqual([2, 1, 0]);
    expect(rowsOf(read, '@t/core', 'unmerged')).toEqual([[`worktree ${one} (one)`, 2], [`worktree ${two} (two)`, 1]]);
    expect(rowsOf(read, '@t/core', 'unmerged-files')).toEqual([
      [`worktree ${one} (one)`, 'packages/core/README.md'],
      [`worktree ${one} (one)`, core],
      [`worktree ${two} (two)`, core],
    ]);
    expect(noted(read, 'unmerged work')).toMatch(/^3 unmerged changes, each read from where it left origin\/main, at [-0-9]+ [0-9:]+ UTC; 3 of them edit a package here$/u);
  });

  it('counts a worktree and its pushed branch once, marks this checkout, and counts a remote branch no worktree holds', async () => {
    const root = await cloned();
    const one = worktree(root, 'one');
    write(one, core, 'export const core = () => 2;\n');
    commit(one, 'one');
    fetched(root, 'one', git(['rev-parse', 'HEAD'], one).trim(), 5);
    write(root, core, 'export const core = () => 4;\n');
    const far = worktree(root, 'far');
    write(far, kit, 'export const kit = () => 3;\n');
    commit(far, 'far');
    fetched(root, 'far', git(['rev-parse', 'HEAD'], far).trim(), 5);
    git(['worktree', 'remove', '--force', far], root);
    const read = await carried(root);
    expect(counted(read)).toEqual([2, 1, 0]);
    const changes = rowsOf(read, '@t/core', 'unmerged')!.map(([change]) => String(change));
    expect(changes).toContain(`worktree ${one} (one), branch origin/one`);
    expect(changes.filter((change) => change.endsWith(', this checkout'))).toEqual([expect.stringContaining(`${basename(root)} (`)]);
    expect(rowsOf(read, '@t/kit', 'unmerged')).toEqual([['branch origin/far', 1]]);
  });

  it('counts a branch cut from another with the files of both, and a squashed one for as long as its worktree stands', async () => {
    const root = await cloned();
    const parent = worktree(root, 'parent');
    write(parent, core, 'export const core = () => 2;\n');
    commit(parent, 'parent');
    const child = worktree(root, 'child');
    git(['reset', '--hard', 'parent'], child);
    write(child, kit, 'export const kit = () => 3;\n');
    mine(root);
    expect(counted(await carried(root))).toEqual([2, 1, 0]);

    git(['merge', '--squash', 'parent'], root);
    commit(root, 'parent, squashed');
    atMainline(root);
    mine(root, 1);
    expect(counted(await carried(root))).toEqual([2, 1, 0]);
  });

  it('names a worktree that could not be read', async () => {
    const root = await cloned();
    const gone = worktree(root, 'gone');
    rmSync(gone, { recursive: true });
    mine(root);
    const read = await carried(root);
    expect(noted(read, 'not read whole')).toMatch(/Worktree .*gone could not be read\.$/u);
    expect(counted(read)).toEqual([0, 0, 0]);
  });

  it('names a worktree quiet in the window by an edit it holds to a file of this checkout, and reads none where this checkout changes nothing', async () => {
    const root = await cloned();
    const near = worktree(root, 'near');
    write(near, core, 'export const core = () => 5;\n');
    leftAlone(near, 3);
    write(near, core, 'export const core = () => 6;\n');
    const far = worktree(root, 'far');
    write(far, 'packages/lone/src/index.ts', 'export const lone = () => 6;\n');
    leftAlone(far, 3);
    write(far, 'packages/lone/src/index.ts', 'export const lone = () => 7;\n');
    const nothing = await carried(root);
    expect(nothing.concurrent).toMatchObject({ changes: [], missed: [expect.stringContaining('This checkout changes nothing from the mainline')] });

    write(root, core, 'export const core = () => 4;\n');
    const read = await carried(root);
    expect(rowsOf(read, '@t/core', 'unmerged')!.map(([change]) => String(change))).toContain(`worktree ${near} (near)`);
    expect(counted(read)[2]).toBe(0);
  });

  it('says why nothing was read where no mainline is known', async () => {
    const root = await mappedWorkspace();
    const read = await carried(root);
    expect(read.concurrent).toEqual({ unread: 'no mainline could be chosen for this checkout' });
    expect(counted(read)[0]).toBe('not read: no mainline could be chosen for this checkout');
  });

  it('says why nothing was read where there is no map, or git does not hold the mainline', async () => {
    const root = await cloned();
    const { map } = await carried(root, false);
    const gone = { ref: 'refs/remotes/origin/gone', spoken: 'origin/gone', remote: 'origin' };
    expect(await readConcurrent(root, gone, NOW, { unread: 'no index' })).toEqual({ unread: 'no index' });
    expect(await readConcurrent(root, gone, NOW, map)).toEqual({ unread: expect.stringContaining('`refs/remotes/origin/gone` could not be read') });
  });

  it('reads no worktree unless it is asked to', async () => {
    const root = await cloned();
    write(worktree(root, 'one'), core, 'export const core = () => 2;\n');
    const read = await carried(root, false);
    expect(read.concurrent).toBeUndefined();
    expect(counted(read)).toEqual([undefined, undefined, undefined]);
  });
});
