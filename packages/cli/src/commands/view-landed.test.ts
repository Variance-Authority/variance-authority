// compass: variance-authority.reach.relations
import { execFileSync } from 'node:child_process';
import { appendFileSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { mapPane, type ViewLanded, type ViewMap } from '@variance-authority/report/map';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { viewOutput } from './view-command.js';
import { mappedWorkspace } from './view-map.fixture.js';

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
    const read = await carried(root);
    expect(read.landed).toMatchObject({ after: '2026-06-01', shallow: false, counted: 3, commits: { 'packages/core': 3, 'packages/kit': 1 } });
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
    expect((await carried(root)).landed).toMatchObject({ counted: 1, commits: { 'packages/lone': 1 } });
  });

  it('reads the window `--since` names', async () => {
    const root = await mappedWorkspace();
    landed(root, [source('core')], 20);
    expect((await carried(root, 28 * DAY)).landed).toMatchObject({ after: '2026-05-18', commits: { 'packages/core': 1 } });
  });

  it('says that a shallow clone holds less of the window', async () => {
    const root = await mappedWorkspace();
    landed(root, [source('core')]);
    landed(root, [source('core')]);
    const clone = mkdtempSync(join(tmpdir(), 'va-view-landed-clone-'));
    execFileSync('git', ['clone', '-q', '--depth', '2', pathToFileURL(root).href, clone]);
    const { map } = await carried(root);
    const { readLanded } = await import('./view-landed-read.js');
    const read = readLanded(clone, NOW - 14 * DAY, map);
    expect(read).toMatchObject({ shallow: true, counted: 1 });
    expect(mapPane(map, { landed: read }).tab.facts().find(([name]) => name === 'commits')?.[1]).toContain('shallow clone');
  });
});
