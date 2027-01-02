import { cp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import type { Raster } from '@variance-authority/core/format';
import { createDurableStore } from '@variance-authority/store/durable';
import type { Renderer } from '@variance-authority/raster';
import type { HostRun } from '../host-run.js';
import { accept } from './accept.js';
import { carryPlan } from './carry.js';
import { acceptedPairs } from './carry-accepted.js';
import { collectorOf, configOf, documentFor, painter, pngDrawn, runWith } from './run-fixture.js';

const sha = (run: number): string => String(run).padStart(40, '0');
export const push = (run: number): HostRun => ({ event: 'push', sha: sha(run), ref: 'refs/heads/main', run: String(run), attempt: '1' });
export const pull = (pr: number, run: number): HostRun => ({
  event: 'pull_request', sha: sha(run), ref: `refs/pull/${pr}/merge`, baseRef: 'main', run: String(run), attempt: '1',
});

/** The checkout every job of one test runs in: at one path, and empty at the start of each. */
export const configIn = (work: string) => ({
  ...configOf({ baselines: { kind: 'directory', root: join(work, 'baselines'), carry: 'actions-cache' } }),
  report: join(work, 'run.json'),
});

/** 4, 5 and 6 are one grey in small steps: 5 and 6 each read as 4, and not as each other. */
const LEVELS: Readonly<Record<string, number>> = { '.': 255, '0': 255, '1': 0, '2': 128, '3': 64, '4': 200, '5': 198, '6': 202 };

/** Paints one block for each digit of `data-regions`. Two side by side touch; a dot is a gap that keeps them apart. */
function blocks(): Renderer {
  const plain = painter();
  return {
    ...plain,
    render: async (document) => {
      const regions = /data-regions="([\d.]+)"/.exec(document.html)![1]!;
      const [width, height] = [regions.length * 16, 32];
      const level = (x: number, y: number) => (y < 16 ? LEVELS[regions[Math.floor(x / 16)]!]! : 255);
      return { ...(await plain.render(document)), width, height, bytes: pngDrawn(width, height, level) };
    },
  };
}

export type Drawn = Readonly<Record<string, string>>;

/**
 * Jobs on clean machines that share GitHub's cache, as its dependency caching
 * reference states the search: the run's own ref first, with the key and then
 * every restore key, the newest match of each; then the same over the base
 * branch. An entry saved from one path is a miss for another. The keys are the
 * command's own, and the stores, the accept and the comparison are real.
 */
export function jobsIn(home: string) {
  const entries: { readonly scope: string; readonly key: string; readonly path: string; readonly at: string }[] = [];
  const work = join(home, 'work');
  let saves = 0;
  const config = configIn(work);

  /** One job: restore, compare what the checkout draws, and on an accept, keep it. */
  async function job(host: HostRun, drawn: Drawn, accepts = false) {
    await rm(work, { recursive: true, force: true });
    const plan = (direction: 'restore' | 'save') =>
      carryPlan({ direction, root: home, config, suites: [], run: host, mainlines: { names: ['main'] } }).cached;
    const scopes = [host.ref, ...(host.baseRef === undefined ? [] : [`refs/heads/${host.baseRef}`])];
    for (const { key, restoreKeys = [], paths } of plan('restore')) {
      const hit = scopes
        .flatMap((scope) => [key, ...restoreKeys].map((prefix) =>
          entries.findLast((one) => one.scope === scope && one.path === paths[0] && one.key.startsWith(prefix))))
        .find((one) => one !== undefined);
      if (hit !== undefined) await cp(hit.at, hit.path, { recursive: true });
    }

    const pairs = acceptedPairs(config, host);
    const store = createDurableStore(join(work, 'baselines'));
    const ids = Object.keys(drawn);
    const { report, written } = await runWith(
      config,
      collectorOf(
        { subjects: ids.map((id) => ({ subject: { id, kind: 'fixture' as const } })), notObserved: [], warnings: [] },
        ({ subject }) => ({ ok: true, document: documentFor(subject.id, `<div data-va-path="0" data-regions="${drawn[subject.id]}">x</div>`) }),
      ),
      store,
      { renderer: blocks(), ...(pairs === undefined ? {} : { accepted: pairs }) },
    );

    if (accepts) {
      const file = (path: string) => [...written.artifacts].find(([name]) => path.endsWith(name))![1];
      await accept({
        report,
        reportDir: work,
        store,
        ...(pairs === undefined ? {} : { pairs }),
        subjects: [],
        all: true,
        includeChanged: true,
        read: async (path) => ({
          ...(JSON.parse(file(path.replace(/\.png$/, '.json')).toString('utf8')) as Raster),
          ...(path.endsWith('.png') ? { bytes: file(path).toString('base64') } : {}),
        }),
      });
      for (const { key, paths } of plan('save')) {
        const at = join(home, 'cache', String(saves++));
        await cp(paths[0]!, at, { recursive: true });
        entries.push({ scope: host.ref!, key, path: paths[0]!, at });
      }
    }
    return { report, store };
  }

  /** The cache drops what a branch saved, as GitHub does for an entry nobody has read in a week. */
  const evict = (ref: string): void => {
    entries.splice(0, entries.length, ...entries.filter(({ scope }) => scope !== ref));
  };
  return Object.assign(job, { evict });
}
