// compass: variance-authority.reach.relations
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { mapPane, type ViewChange, type ViewMap } from '@variance-authority/report/map';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mainlineRead, selectMainline, type MainlineSelection } from './mainline-selected.js';
import { readChange } from './view-change-read.js';
import { viewOutput } from './view-command.js';
import { atMainline, mappedWorkspace } from './view-map.fixture.js';

beforeEach(() => vi.stubEnv('VARIANCE_AUTHORITY_CACHE', mkdtempSync(join(tmpdir(), 'va-view-change-'))));
afterEach(() => vi.unstubAllEnvs());

const git = (root: string, ...args: readonly string[]): string => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.test', ...args], { cwd: root, encoding: 'utf8' }).trim();

/** The fixture's workspace on a branch cut from the mainline as it was last fetched, and that commit. */
async function branched(more?: Readonly<Record<string, string>>): Promise<{ readonly root: string; readonly base: string }> {
  const root = await mappedWorkspace(more);
  atMainline(root);
  return { root, base: git(root, 'rev-parse', 'HEAD') };
}

const carried = async (root: string): Promise<{ readonly change: ViewChange; readonly map: ViewMap }> => {
  const page = readFileSync((await viewOutput({ command: 'view' }, root)).out.trim(), 'utf8');
  const json = (id: string) => JSON.parse(new RegExp(`<script id="${id}"[^>]*>(.*?)</script>`, 'u').exec(page)![1]!);
  return { change: json('change') as ViewChange, map: json('map') as ViewMap };
};
const said = ({ change, map }: Awaited<ReturnType<typeof carried>>) => mapPane(map, { change }).tab.facts().find(([name]) => name === 'this change')?.[1];

describe('the change a page of `variance view` draws', () => {
  it('is every package edited since the merge base with the mainline, committed or not, and the page names that commit', async () => {
    const { root, base } = await branched({ 'package.json': JSON.stringify({ private: true, workspaces: ['packages/*'] }) });
    writeFileSync(join(root, 'packages/core/src/index.ts'), 'export const core = () => 2;\n');
    git(root, 'commit', '-qam', 'edit');
    writeFileSync(join(root, 'packages/lone/src/new.ts'), 'export const it = 1;\n');
    writeFileSync(join(root, 'README.md'), 'read me\n');
    const read = await carried(root);
    expect(read.change).toEqual({ base, mainline: 'origin/main', files: 3, outside: 1, edited: ['packages/core', 'packages/lone'] });
    expect(said(read)).toBe(`3 files differ from ${base.slice(0, 9)}, where this checkout left origin/main, in 2 packages; 1 of them is in no package of this map`);
  });

  it('holds a package at the root of the checkout for a file no other package holds', async () => {
    const { root } = await branched();
    writeFileSync(join(root, 'README.md'), 'read me\n');
    const { change, map } = await carried(root);
    expect(change).toMatchObject({ files: 1, outside: 0 });
    const { edited } = change as { readonly edited: readonly string[] };
    expect('unread' in map ? map : map.packages.filter(({ directory }) => edited.includes(directory)).map((held) => held.package)).toEqual(['map-fixture']);
  });

  it('holds the package a file was moved out of, beside the one it was moved into', async () => {
    const { root } = await branched();
    mkdirSync(join(root, 'packages/kit/src'), { recursive: true });
    renameSync(join(root, 'packages/core/src/dead.ts'), join(root, 'packages/kit/src/dead.ts'));
    git(root, 'add', '-A');
    git(root, 'commit', '-qm', 'move');
    expect((await carried(root)).change).toMatchObject({ edited: ['packages/core', 'packages/kit'] });
  });

  it('counts a file above the folder the page is of, and gives it to no package, the root one included', async () => {
    const { root, base } = await branched();
    const { map } = await carried(root);
    writeFileSync(join(root, 'README.md'), 'read me\n');
    writeFileSync(join(root, 'packages/core/src/index.ts'), 'export const core = () => 2;\n');
    const selected = { share: undefined, cacheRoot: root, named: { name: 'main', base } } as MainlineSelection;
    expect(await readChange(join(root, 'packages/core'), mainlineRead(selected), map)).toMatchObject({ files: 2, outside: 1, edited: [''] });
  });

  it('counts a file git no longer tracks and the disk still holds once', async () => {
    const { root } = await branched();
    git(root, 'rm', '-q', '--cached', 'packages/core/src/dead.ts');
    expect((await carried(root)).change).toMatchObject({ files: 1, edited: ['packages/core'] });
  });

  it('is none where nothing differs, and the page says so', async () => {
    const { root, base } = await branched();
    const read = await carried(root);
    expect(read.change).toMatchObject({ files: 0, edited: [] });
    expect(said(read)).toBe(`no file differs from ${base.slice(0, 9)}, where this checkout left origin/main`);
  });

  it.each([
    ['the clone holds no mainline', {}, () => {}, 'no mainline could be chosen for this checkout'],
    ['the share section does not parse', { 'variance.config.json': '{"share":{"kind":"nowhere"}}' }, () => {}, 'the share section of the configuration does not parse'],
    ['the mainline shares no commit with HEAD', {}, (root: string) => {
      atMainline(root);
      git(root, 'update-ref', 'refs/remotes/origin/main', git(root, 'commit-tree', '-m', 'apart', 'HEAD^{tree}'));
    }, 'this clone holds no commit that HEAD and origin/main share'],
  ])('is not read where %s, and the page says why', async (_, more, arrange, why) => {
    const root = await mappedWorkspace(more);
    arrange(root);
    expect(said(await carried(root))).toContain(`not read: ${why}`);
  });

  it('carries no value of a share section that does not parse, because the page is a file people pass on', async () => {
    const root = await mappedWorkspace({ 'variance.config.json': JSON.stringify({ share: { kind: 'http', endpoint: '//user:hunter2@nowhere' } }) });
    const selected = await selectMainline(root);
    expect(selected).toEqual({ unconfigured: expect.stringContaining('hunter2') });
    expect(readFileSync((await viewOutput({ command: 'view' }, root)).out.trim(), 'utf8')).not.toContain('hunter2');
  });

  it('is not read where git no longer holds the commit it is measured from, and says what git said', async () => {
    const { root } = await branched();
    const { map } = await carried(root);
    const selected = { share: undefined, cacheRoot: root, named: { name: 'main', base: 'f'.repeat(40) } } as MainlineSelection;
    expect(await readChange(root, mainlineRead(selected), map)).toEqual({ unread: expect.stringMatching(/bad object/u) });
  });
});
