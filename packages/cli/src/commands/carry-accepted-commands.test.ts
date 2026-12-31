import { cp, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import '../bin.fixture.js';
import { main } from '../bin.js';
import * as renderers from '../renderer.js';
import * as collectors from './collector.js';
import { collectorOf, configOf, documentFor, painter } from './run-fixture.js';
import { runCommand } from './run-command.js';
import { scratch } from './select-tested.fixture.js';

/** The commands as a pull request's job runs them: `accept` keeps the layer, and a later `run` reads it. */

const home = scratch();

beforeEach(() => {
  vi.stubEnv('GITHUB_EVENT_NAME', 'pull_request');
  vi.stubEnv('GITHUB_REF', 'refs/pull/3/merge');
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

it('compares with what an earlier job accepted, when only that and not its store is restored', async () => {
  const root = home();
  const config = {
    ...configOf({ baselines: { kind: 'directory', root: join(root, 'baselines'), carry: 'actions-cache' } }),
    report: join(root, 'run.json'),
    images: join(root, 'images'),
  };
  const plan = { subjects: [{ subject: { id: 'fixture:a', kind: 'fixture' as const } }], notObserved: [], warnings: [] };
  vi.spyOn(collectors, 'loadCollector').mockResolvedValue(collectorOf(plan, ({ subject }) => ({ ok: true, document: documentFor(subject.id) })));
  vi.spyOn(renderers, 'rendererFor').mockResolvedValue(painter());
  const streams = { out: () => {}, err: () => {} };
  const verdict = async () => {
    await runCommand({ command: 'run', config: 'variance.config.json', flakes: false, exitZeroOnChanges: false }, config, streams);
    return (JSON.parse(await readFile(config.report, 'utf8')) as { observations: { verdict: string }[] }).observations[0]!.verdict;
  };

  expect(await verdict()).toBe('new');
  await writeFile(
    join(root, 'variance.config.json'),
    JSON.stringify({
      project: config.project,
      profile: 'chromium',
      viewport: { width: 1280, height: 800 },
      retention: 'durable',
      baselines: { kind: 'directory', root: 'baselines', carry: 'actions-cache' },
      subjects: { kind: 'list', ids: ['fixture:a'], collector: './collector.mjs' },
      fonts: [],
      report: 'run.json',
      images: 'images',
    }),
  );
  expect(await main(['accept', '--config', join(root, 'variance.config.json'), '--all'], streams)).toBe(0);

  const layer = join(root, 'accepted', config.project, 'pr-3');
  expect((await readdir(layer, { recursive: true })).some((file) => file.endsWith('.json'))).toBe(true);

  // The next job: a machine that holds the layer and nothing else.
  const next = join(root, 'next');
  const moved = { ...config, baselines: { ...config.baselines!, root: join(next, 'baselines') }, report: join(next, 'run.json'), images: join(next, 'images') };
  await mkdir(dirname(moved.report), { recursive: true });
  await cp(join(root, 'accepted'), join(next, 'accepted'), { recursive: true });
  const again = async (ids: readonly string[]) => {
    const drawn = { ...plan, subjects: ids.map((id) => ({ subject: { id, kind: 'fixture' as const } })) };
    vi.spyOn(collectors, 'loadCollector').mockResolvedValue(collectorOf(drawn, ({ subject }) => ({ ok: true, document: documentFor(subject.id) })));
    await rm(join(next, 'baselines'), { recursive: true, force: true });
    let printed = '';
    await runCommand({ command: 'run', config: 'variance.config.json', flakes: false, exitZeroOnChanges: false }, moved as typeof config, { ...streams, out: (text) => { printed += text; } });
    const { emptyStore, observations } = JSON.parse(await readFile(moved.report, 'utf8')) as { emptyStore: boolean; observations: { verdict: string }[] };
    return { emptyStore, verdicts: observations.map((one) => one.verdict), printed };
  };

  const covered = await again(['fixture:a']);
  expect(covered).toMatchObject({ emptyStore: false, verdicts: ['unchanged'] });
  expect(covered.printed).toContain('1 baseline accepted on this pull request, laid over the restored ones from ');
  // The base's baselines are missing, and the accept does not hide it from the others.
  expect(await again(['fixture:a', 'fixture:b'])).toMatchObject({ emptyStore: true, verdicts: ['unchanged', 'new'] });
  expect(await again([])).toMatchObject({ emptyStore: true, verdicts: [] });
});
