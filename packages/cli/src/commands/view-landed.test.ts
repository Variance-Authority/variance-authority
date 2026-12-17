// compass: variance-authority.reach.relations
import { execFileSync } from 'node:child_process';
import { appendFileSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { mapPane, type ViewLanded, type ViewMap } from '@variance-authority/report/map';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mainlineRead, selectMainline } from './mainline-selected.js';
import { viewOutput } from './view-command.js';
import { readLanded } from './view-landed-read.js';
import { atMainline, mappedWorkspace, onePackage } from './view-map.fixture.js';

beforeEach(() => vi.stubEnv('VARIANCE_AUTHORITY_CACHE', mkdtempSync(join(tmpdir(), 'va-view-landed-'))));
afterEach(() => vi.unstubAllEnvs());

const DAY = 86_400_000;
const NOW = Date.parse('2026-06-15T12:00:00Z');

/** Commits an edit to each of `files` as `author`, `ago` days before {@link NOW}. */
function landed(root: string, files: readonly string[], ago = 1, author = 't'): void {
  for (const file of files) appendFileSync(join(root, file), '// edited\n');
  const at = new Date(NOW - ago * DAY).toISOString();
  execFileSync('git', ['-c', `user.name=${author}`, '-c', 'user.email=t@example.test', 'commit', '-qam', 'edit'], { cwd: root, env: { ...process.env, GIT_AUTHOR_DATE: at, GIT_COMMITTER_DATE: at } });
}
const source = (name: string): string => `packages/${name}/src/index.ts`;

async function carried(root: string, since?: number): Promise<{ readonly landed: ViewLanded; readonly map: ViewMap }> {
  const page = readFileSync((await viewOutput({ command: 'view', ...(since === undefined ? {} : { since }) }, root, { now: NOW })).out.trim(), 'utf8');
  const json = (id: string) => JSON.parse(new RegExp(`<script id="${id}"[^>]*>(.*?)</script>`, 'u').exec(page)![1]!);
  return { landed: json('landed') as ViewLanded, map: json('map') as ViewMap };
}

describe('how often each package changed, as a page of `variance view` carries it', () => {
  it('is the commits of two weeks that changed its source, a commit in several packages counted in each', async () => {
    const root = await mappedWorkspace();
    landed(root, [source('core')], 20);
    landed(root, [source('core')]);
    landed(root, [source('core')]);
    landed(root, [source('core'), source('kit')]);
    atMainline(root);
    const read = await carried(root);
    expect(read.landed).toMatchObject({ after: '2026-06-01', mainline: 'origin/main', shallow: false, counted: 3, commits: { 'packages/core': 3, 'packages/kit': 1 } });
    const pane = mapPane(read.map, { landed: read.landed });
    const table = pane.tab.tables().find(({ id }) => id === 'landed')!;
    expect(Array.from({ length: table.count }, (_, row) => table.columns.slice(0, 3).map((column) => column.at(row)))).toEqual([['@t/core', 3, 2], ['@t/kit', 1, 1]]);
  });

  it('leaves out what `containment` does: a bot, a test alone, and a file of no source', async () => {
    const root = await mappedWorkspace();
    landed(root, [source('core')], 1, 'renovate[bot]');
    landed(root, ['packages/core/src/index.test.ts']);
    landed(root, ['packages/core/package.json']);
    landed(root, [source('lone')]);
    atMainline(root);
    expect((await carried(root)).landed).toMatchObject({ counted: 1, commits: { 'packages/lone': 1 } });
  });

  it('reads the window `--since` names', async () => {
    const root = await mappedWorkspace();
    landed(root, [source('core')], 20);
    atMainline(root);
    expect((await carried(root, 28 * DAY)).landed).toMatchObject({ after: '2026-05-18', commits: { 'packages/core': 1 } });
  });

  it('is what landed on the mainline, whatever a branch commits and merges', async () => {
    const root = await mappedWorkspace();
    const git = (...args: readonly string[]) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.test', ...args], { cwd: root });
    git('branch', 'work');
    landed(root, [source('core')]);
    landed(root, [source('core')]);
    atMainline(root);
    git('checkout', '-q', 'work');
    landed(root, [source('lone')]);
    git('merge', '-q', '--no-edit', 'origin/main');
    // Read with the two: the fixture's own first commit, which counts in none.
    expect((await carried(root)).landed).toEqual({ mainline: 'origin/main', after: '2026-06-01', shallow: false, read: 3, counted: 2, commits: { 'packages/core': 2 } });
  });

  it('counts for a package at the root of the checkout', async () => {
    const root = await onePackage();
    landed(root, ['src/a.ts']);
    atMainline(root);
    const { landed: read, map } = await carried(root);
    expect(mapPane(map, { landed: read }).detail('package', 'solo')!.facts.find(([name]) => name === 'commits')).toEqual(['commits', '1 since 2026-06-01']);
  });

  it('says why nothing is counted where no mainline is known', async () => {
    const root = await mappedWorkspace();
    landed(root, [source('core')]);
    expect((await carried(root)).landed).toEqual({ unread: 'no mainline could be chosen for this checkout' });
  });

  it('says that this clone does not hold the mainline, where the one chosen was never fetched', async () => {
    const root = await mappedWorkspace();
    landed(root, [source('core')]);
    atMainline(root);
    execFileSync('git', ['update-ref', '-d', 'refs/remotes/origin/main'], { cwd: root });
    expect((await carried(root)).landed).toEqual({ unread: 'this clone does not hold origin/main; fetch it to count its commits' });
  });

  it('says that a shallow clone holds less of the window', async () => {
    const root = await mappedWorkspace();
    landed(root, [source('core')]);
    landed(root, [source('core')]);
    const clone = mkdtempSync(join(tmpdir(), 'va-view-landed-clone-'));
    execFileSync('git', ['clone', '-q', '--depth', '2', pathToFileURL(root).href, clone]);
    const { map } = await carried(root);
    const read = readLanded(clone, mainlineRead(await selectMainline(clone)), NOW - 14 * DAY, map);
    expect(read).toMatchObject({ shallow: true, counted: 1 });
    expect(mapPane(map, { landed: read }).tab.facts().find(([name]) => name === 'commits')?.[1]).toContain('shallow clone');
  });
});
