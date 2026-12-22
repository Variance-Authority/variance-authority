import { mkdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { sourceIndexPath } from '@variance-authority/sense/source-index';
import type { CliRunReport } from './run-report.js';
import * as renderers from '../renderer.js';
import * as collectors from './collector.js';
import { indexOutput } from './index-command.js';
import { git } from './mainline-fixture.js';
import * as resources from './resources.js';
import { runCommand } from './run-command.js';
import { collectorOf, configOf, documentFor, fakeRenderer, storeAnswering, whiteBaselineOf } from './run-fixture.js';
import * as reports from './run-report.js';
import { scratch, written } from './select-tested.fixture.js';

/**
 * `variance run --since` over a published source index of an older commit.
 *
 * `src/price.tsx` imports `src/rate.ts` in both commits; `src/label.tsx` starts
 * to after the index was built, and the change is to `src/rate.ts`. The old
 * graph reaches `Price` alone, and only the new import says `Label` is reached
 * too. `Peer` is reached by nothing.
 */

const home = scratch();

const COMPONENTS: Readonly<Record<string, string>> = { 'fixture:label': 'Label', 'fixture:peer': 'Peer', 'fixture:price': 'Price' };
const SUBJECTS = Object.keys(COMPONENTS);

/** A checkout whose working tree changed `src/rate.ts`, and the index of the commit before the import. */
async function changed(): Promise<string> {
  const dir = join(home(), 'app');
  await git(home(), 'init', '--quiet', '--initial-branch', 'main', dir);
  await git(dir, 'config', 'user.email', 'fixture@example.test');
  await git(dir, 'config', 'user.name', 'Fixture');
  await written(dir, {
    'package.json': '{"name":"app"}\n',
    'src/rate.ts': 'export const rate = 1;\n',
    'src/label.tsx': 'export function Label() {\n  return <b>1</b>;\n}\n',
    'src/peer.tsx': 'export function Peer() {\n  return <i>1</i>;\n}\n',
    'src/price.tsx': "import { rate } from './rate';\nexport function Price() {\n  return <u>{rate}</u>;\n}\n",
  });
  await git(dir, 'add', '-A');
  await git(dir, 'commit', '--quiet', '-m', 'first');
  process.chdir(dir);
  await indexOutput({ cwd: dir });
  await written(dir, { 'src/label.tsx': "import { rate } from './rate';\nexport function Label() {\n  return <b>{rate}</b>;\n}\n" });
  await git(dir, 'commit', '--quiet', '-am', 'import the rate');
  await written(dir, { 'src/rate.ts': 'export const rate = 2;\n' });
  return dir;
}

/** The report of `variance run --since HEAD`, as the binary runs it, over a fake page and store. */
async function runSince(): Promise<CliRunReport> {
  const plan = { subjects: SUBJECTS.map((id) => ({ subject: { id, kind: 'fixture' as const } })), notObserved: [], warnings: [] };
  const baselines = new Map(SUBJECTS.map((id) => {
    const baseline = whiteBaselineOf(documentFor(id));
    return [id, storeAnswering({ ...baseline, raster: { ...baseline.raster, components: [{ component: COMPONENTS[id]!, instances: 1, structure: 'v1:s' }] } })];
  }));
  vi.spyOn(collectors, 'loadCollector').mockResolvedValue(
    collectorOf(plan, ({ subject }) => ({ ok: true, document: documentFor(subject.id) })),
  );
  vi.spyOn(resources, 'storeFor').mockResolvedValue({
    ...storeAnswering(null),
    find: async (key, identity) => baselines.get(key.subject)!.find(key, identity),
    describe: async (key, identity) => baselines.get(key.subject)!.describe(key, identity),
  });
  vi.spyOn(renderers, 'rendererFor').mockResolvedValue(fakeRenderer());
  const wrote = vi.spyOn(reports, 'writeCliRunReport').mockResolvedValue(undefined);
  await runCommand(
    { command: 'run', config: 'variance.config.json', since: 'HEAD', flakes: false, exitZeroOnChanges: false },
    configOf({ source: { dirs: ['src'], relations: true }, report: 'out/report.json', images: 'out/images' }),
    { out: () => {}, err: () => {} },
  );
  return wrote.mock.lastCall![1];
}

const observed = (report: CliRunReport) => report.observations.map(({ subject }) => subject);

describe('`variance run --since` over a source index of an older commit', () => {
  it('brings the index up to the checkout, and observes what a freshly built index does', async () => {
    const dir = await changed();

    const updated = observed(await runSince());
    await rm(sourceIndexPath(dir), { force: true });
    await indexOutput({ cwd: dir });

    expect(updated).toEqual(['fixture:label', 'fixture:price']);
    expect(updated).toEqual(observed(await runSince()));
  });

  it('observes every subject when the index cannot be updated, and says why', async () => {
    const dir = await changed();
    // A directory where the lock file goes refuses the update.
    const lock = `${sourceIndexPath(dir)}.lock`;
    await rm(lock, { force: true });
    await mkdir(lock);

    const report = await runSince();

    expect(observed(report)).toEqual(SUBJECTS);
    expect(report.warnings?.join('\n')).toMatch(/`--since HEAD` did not narrow this run: the source index at .* could not be updated to the checkout/u);
  });
});
