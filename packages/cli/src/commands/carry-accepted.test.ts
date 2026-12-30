import { cp, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Raster } from '@variance-authority/core/format';
import { createDurableStore } from '@variance-authority/store/durable';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { HostRun } from '../host-run.js';
import { accept } from './accept.js';
import { carryPlan } from './carry.js';
import { acceptedLayer, acceptedStore, layAccepted } from './carry-accepted.js';
import type { Plan } from './collector.js';
import { collectorOf, configOf, documentFor, painter, runWith } from './run-fixture.js';

/**
 * What a pull request compares against once it holds an accept and its base
 * has moved. The keys are the command's own; the cache is GitHub's documented
 * search over them, and the stores, the accept and the comparison are real.
 */

const A = 'fixture:a';
const B = 'fixture:b';
const PLAN: Plan = {
  subjects: [A, B].map((id) => ({ subject: { id, kind: 'fixture' as const } })),
  notObserved: [],
  warnings: [],
};
const sha = (digit: string): string => digit.repeat(40);
const push = (commit: string, run: string): HostRun => ({ event: 'push', sha: commit, ref: 'refs/heads/main', run, attempt: '1' });
const pull = (commit: string, run: string): HostRun => ({ event: 'pull_request', sha: commit, ref: 'refs/pull/3/merge', baseRef: 'main', run, attempt: '1' });

let home: string;
beforeAll(async () => {
  home = await mkdtemp(join(tmpdir(), 'variance-carry-accepted-'));
});
afterAll(async () => {
  await rm(home, { recursive: true, force: true });
});

/**
 * GitHub's cache, as its dependency caching reference states the search: the
 * run's own ref first, with the key and then every restore key, the newest
 * match of each; then the same over the base branch. An entry saved from one
 * path is a miss for another.
 */
function hostCache() {
  const entries: { readonly scope: string; readonly key: string; readonly path: string; readonly at: string }[] = [];
  return {
    async save(run: HostRun, key: string, path: string): Promise<void> {
      const at = join(home, 'cache', String(entries.length));
      await cp(path, at, { recursive: true });
      entries.push({ scope: run.ref!, key, path, at });
    },
    async restore(run: HostRun, keys: readonly string[], path: string): Promise<void> {
      const scopes = [run.ref, ...(run.baseRef === undefined ? [] : [`refs/heads/${run.baseRef}`])];
      for (const scope of scopes) {
        for (const key of keys) {
          const hit = entries.findLast((one) => one.scope === scope && one.path === path && one.key.startsWith(key));
          if (hit !== undefined) return cp(hit.at, path, { recursive: true });
        }
      }
    },
  };
}

/** The checkout every job of one test runs in: at one path, and empty at the start of each. */
const configIn = (work: string) => ({
  ...configOf({ baselines: { kind: 'directory', root: join(work, 'baselines'), carry: 'actions-cache' } }),
  report: join(work, 'run.json'),
});

/** One job on a clean machine: restore, compare what the checkout draws, and on an accept, keep it. */
async function job(cache: ReturnType<typeof hostCache>, host: HostRun, dark: readonly string[], accepts: boolean) {
  const work = join(home, 'work');
  await rm(work, { recursive: true, force: true });
  const config = configIn(work);
  const plan = (direction: 'restore' | 'save') =>
    carryPlan({ direction, root: home, config, suites: [], run: host, mainlines: { names: ['main'] } }).cached;
  for (const one of plan('restore')) await cache.restore(host, [one.key, ...one.restoreKeys!], one.paths[0]!);

  const store = await layAccepted(createDurableStore(join(work, 'baselines')), config, host);
  const collector = collectorOf(PLAN, ({ subject }) => ({
    ok: true,
    document: documentFor(subject.id, `<div data-va-path="0"${dark.includes(subject.id) ? ' data-paint="dark"' : ''}>x</div>`),
  }));
  const { report, written } = await runWith(config, collector, store, { renderer: painter() });
  if (accepts) {
    const layer = await acceptedStore(config, host);
    await accept({
      report,
      reportDir: work,
      store,
      ...(layer === undefined ? {} : { layer }),
      subjects: [],
      all: true,
      read: async (path) => {
        const at = (file: string) => [...written.artifacts].find(([name]) => file.endsWith(name))![1];
        return { ...(JSON.parse(at(path.replace(/\.png$/, '.json')).toString('utf8')) as Raster), bytes: at(path).toString('base64') };
      },
    });
    for (const one of plan('save')) await cache.save(host, one.key, one.paths[0]!);
  }
  return Object.fromEntries(report.observations.map(({ subject, verdict }) => [subject, verdict]));
}

describe('a pull request that holds an accept, after its base saved newer baselines', () => {
  it('compares what it accepted with that, and every other subject with the newest the base saved', async () => {
    const cache = hostCache();
    await job(cache, push(sha('1'), '1'), [], true);
    expect(await job(cache, pull(sha('2'), '2'), [A], true)).toEqual({ [A]: 'changed', [B]: 'unchanged' });
    await job(cache, push(sha('3'), '3'), [B], true);

    // The merge ref holds both changes, and the pull request made only the first.
    expect(await job(cache, pull(sha('4'), '4'), [A, B], false)).toEqual({ [A]: 'unchanged', [B]: 'unchanged' });
  });

  it('holds every accept made on it, not only the last', async () => {
    const cache = hostCache();
    await job(cache, push(sha('1'), '1'), [], true);
    await job(cache, pull(sha('2'), '2'), [A], true);
    expect(await job(cache, pull(sha('3'), '3'), [A, B], true)).toEqual({ [A]: 'unchanged', [B]: 'changed' });

    expect(await job(cache, pull(sha('4'), '4'), [A, B], false)).toEqual({ [A]: 'unchanged', [B]: 'unchanged' });
  });
});

describe('laying what a pull request accepted', () => {
  it('leaves no image of the base\'s beside a record accepted without one', async () => {
    const work = await mkdtemp(join(home, 'lay-'));
    const config = configIn(work);
    const host = pull(sha('1'), '1');
    const base = join(work, 'baselines');
    const layer = acceptedLayer(config, host)!;
    await mkdir(layer, { recursive: true });
    await mkdir(base, { recursive: true });
    await writeFile(join(layer, 'a.json'), 'accepted');
    for (const file of ['a.json', 'a.webp', 'a.png', 'b.json', 'b.webp']) await writeFile(join(base, file), 'base');

    await layAccepted(createDurableStore(base), config, host);

    expect((await readdir(base)).sort()).toEqual(['a.json', 'b.json', 'b.webp']);
    expect(await readFile(join(base, 'a.json'), 'utf8')).toBe('accepted');
  });

  it('lays a subject whose title names a file, so its directory ends like a record', async () => {
    const work = await mkdtemp(join(home, 'lay-'));
    const config = configIn(work);
    const host = pull(sha('1'), '1');
    const base = join(work, 'baselines');
    const layer = acceptedLayer(config, host)!;
    await mkdir(join(layer, 'Viewers/package.json'), { recursive: true });
    await writeFile(join(layer, 'Viewers/package.json/Open.json'), 'accepted');

    await layAccepted(createDurableStore(base), config, host);

    expect(await readFile(join(base, 'Viewers/package.json/Open.json'), 'utf8')).toBe('accepted');
  });

  it('keeps nothing apart where a commit carries the baselines, or off a pull request', () => {
    const cached = configIn('/r');
    expect(acceptedLayer(cached, pull(sha('1'), '1'))).toBe('/r/accepted/test/pr-3');
    expect(acceptedLayer(cached, push(sha('1'), '1'))).toBeUndefined();
    expect(acceptedLayer({ ...cached, baselines: { kind: 'directory', root: '/r/baselines' } }, pull(sha('1'), '1'))).toBeUndefined();
  });
});
