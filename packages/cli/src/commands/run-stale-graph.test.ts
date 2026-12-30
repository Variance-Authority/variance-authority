import { mkdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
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
import * as graphs from './source-graph.js';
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

// `ci-info` decides CI once, when it loads, so the module is cut: a test that runs as CI sets `ci.isCI`.
const ci = vi.hoisted(() => ({ isCI: false }));
vi.mock('ci-info', () => ({ get isCI() { return ci.isCI; } }));
afterEach(() => { ci.isCI = false; });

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

/** Refuses every later update of the index at `dir`: a directory where its lock file goes. */
async function refusing(dir: string): Promise<void> {
  const lock = `${sourceIndexPath(dir)}.lock`;
  await rm(lock, { force: true });
  await mkdir(lock);
}

/** The report of `variance run` with `flags`, as the binary runs it, over a fake page and store. */
async function ran(flags: { since?: string; against?: string }, source: { dirs: string[]; relations?: boolean } | undefined): Promise<CliRunReport> {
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
    { command: 'run', config: 'variance.config.json', ...flags, flakes: false, exitZeroOnChanges: false },
    configOf({ ...(source === undefined ? {} : { source }), report: 'out/report.json', images: 'out/images' }),
    { out: () => {}, err: () => {} },
  );
  return wrote.mock.lastCall![1];
}

const runSince = (relations = true) => ran({ since: 'HEAD' }, { dirs: ['src'], relations });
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

  it('observes the subject whose glob matched a file the change deletes', async () => {
    const dir = await changed();
    await written(dir, {
      'src/rate.ts': 'export const rate = 1;\n',
      'src/parts/one.ts': 'export const one = 1;\n',
      'src/label.tsx': "const parts = import.meta.glob('./parts/*.ts');\nexport function Label() {\n  return <b>{Object.keys(parts)}</b>;\n}\n",
    });
    await git(dir, 'add', '-A');
    await git(dir, 'commit', '--quiet', '-m', 'glob the parts');
    await rm(join(dir, 'src/parts/one.ts'));

    expect(observed(await runSince())).toEqual(['fixture:label']);
  });

  it('observes every subject when the index cannot be updated, and says why', async () => {
    const dir = await changed();
    await refusing(dir);

    const report = await runSince();

    expect(observed(report)).toEqual(SUBJECTS);
    expect(report.warnings?.join('\n')).toMatch(/`--since HEAD` did not narrow this run: the source index at .* could not be updated to the checkout/u);
  });

  it('leaves the index alone when the run reads no graph, and narrows by the baselines', async () => {
    const dir = await changed();
    await written(dir, { 'src/rate.ts': 'export const rate = 1;\n', 'src/peer.tsx': 'export function Peer() {\n  return <i>2</i>;\n}\n' });
    const narrowed = observed(await runSince(false));
    await refusing(dir);
    const update = vi.spyOn(graphs, 'indexUpToCheckout');

    const report = await runSince(false);

    expect(narrowed).toEqual(['fixture:peer']);
    expect(observed(report)).toEqual(narrowed);
    expect(update).not.toHaveBeenCalled();
  });

  it('rules no subject out by a journal read over an older graph, and says why', async () => {
    const dir = await changed();
    await written(dir, { 'src/rate.ts': 'export const rate = 1;\n', 'src/peer.tsx': 'export function Peer() {\n  return <i>2</i>;\n}\n' });
    await refusing(dir);
    vi.spyOn(resources, 'suiteJourney').mockImplementation(async (_root, _diff, _relations, _suite, scan) => {
      await scan();
      return { whole: SUBJECTS, entered: ['fixture:label'], unread: [], stale: [], because: [] };
    });

    const report = await runSince(false);

    expect(observed(report)).toEqual(['fixture:label', 'fixture:peer']);
    expect(report.warnings?.join('\n')).toMatch(/was not narrowed by execution: the source index at .* could not be updated to the checkout/u);
  });
});

describe('`variance run --against` without `--since`', () => {
  const DIRS = { dirs: ['src'] };
  const reached = (report: CliRunReport) => report.reach?.components.map(({ component }) => component).sort();

  it('reads the graph itself, names what the change reaches, and observes every subject', async () => {
    await changed();

    const report = await ran({ against: 'HEAD' }, DIRS);

    expect(reached(report)).toEqual(['Label', 'Price']);
    expect(observed(report)).toEqual(SUBJECTS);
  });

  it('builds the index a workstation never had', async () => {
    const dir = await changed();
    await rm(sourceIndexPath(dir), { force: true });

    expect(reached(await ran({ against: 'HEAD' }, DIRS))).toEqual(['Label', 'Price']);
  });

  it('reads the same graph when the key is on, over an older index', async () => {
    await changed();

    expect(reached(await ran({ against: 'HEAD' }, { ...DIRS, relations: true }))).toEqual(['Label', 'Price']);
  });

  it('brings an older index up to the checkout in CI too', async () => {
    await changed();
    ci.isCI = true;

    expect(reached(await ran({ against: 'HEAD' }, DIRS))).toEqual(['Label', 'Price']);
  });

  it.each([
    ['alone', { against: 'HEAD' }, DIRS],
    ['as `--since` implies it', { since: 'HEAD' }, { ...DIRS, relations: true }],
  ])('names the `variance index` step in CI when no index is published: %s', async (_how, flags, source) => {
    const dir = await changed();
    await rm(sourceIndexPath(dir), { force: true });
    ci.isCI = true;

    await expect(ran(flags, source)).rejects.toThrow(/no source index is published at .* run `variance index` before this command/u);
  });

  it.each([
    ['alone', { against: 'HEAD' }],
    ['as `--since` implies it', { since: 'HEAD' }],
  ])('names no component as reached when the index cannot be updated, and reports why: %s', async (_how, flags) => {
    await refusing(await changed());

    const report = await ran(flags, { ...DIRS, relations: true });

    expect(observed(report)).toEqual(SUBJECTS);
    expect(report.reach?.components).toEqual([]);
    expect(report.reach?.whole).toMatch(/the source index at .* could not be updated to the checkout/u);
  });

  it('is refused beside `--since`, whose narrowing would not have read the graph', async () => {
    await changed();

    await expect(ran({ since: 'HEAD', against: 'HEAD' }, DIRS)).rejects.toThrow(/Add `source: \{ relations: true \}` to the config, or pass `--against` without `--since`/u);
  });

  it('asks a config with no `source` for the directories alone', async () => {
    await changed();

    const refused = await ran({ against: 'HEAD' }, undefined).then(() => '', (error: Error) => error.message);
    expect(refused).toContain('Add `source: { dirs: [...] }` to the config');
    expect(refused).not.toContain('relations');
  });
});
