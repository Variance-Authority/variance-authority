import { join } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import { parseShare } from '../config-share.js';
import * as renderers from '../renderer.js';
import * as collectors from './collector.js';
import * as resources from './resources.js';
import { runCommand } from './run-command.js';
import { collectorOf, configOf, documentFor, fakeRenderer, storeAnswering } from './run-fixture.js';
import * as reports from './run-report.js';
import { scratch } from './select-tested.fixture.js';

/** `variance run` in a job that cannot get the token its share is read with, such as a pull request from a fork. */

const home = scratch();

afterEach(() => vi.unstubAllEnvs());

it('writes its report when the runner issues the job no share token', async () => {
  vi.stubEnv('ACTIONS_ID_TOKEN_REQUEST_URL', undefined);
  vi.stubEnv('ACTIONS_ID_TOKEN_REQUEST_TOKEN', undefined);
  const plan = { subjects: [{ subject: { id: 'fixture:a', kind: 'fixture' as const } }], notObserved: [], warnings: [] };
  vi.spyOn(collectors, 'loadCollector').mockResolvedValue(
    collectorOf(plan, ({ subject }) => ({ ok: true, document: documentFor(subject.id) })),
  );
  vi.spyOn(resources, 'storeFor').mockResolvedValue(storeAnswering(null));
  vi.spyOn(renderers, 'rendererFor').mockResolvedValue(fakeRenderer());
  const wrote = vi.spyOn(reports, 'writeCliRunReport').mockResolvedValue(undefined);
  const token = { 'github-actions': { audience: 'https://share.invalid' } };
  const share = parseShare(
    { kind: 'http', endpoint: 'https://share.invalid', token, mainlines: ['main'] },
    { source: 'variance.config.json', baseDir: home() },
  );

  await runCommand(
    { command: 'run', config: 'variance.config.json', flakes: false, exitZeroOnChanges: false },
    configOf({ share, report: join(home(), 'report.json'), images: join(home(), 'images') }),
    { out: () => {}, err: () => {} },
  );

  expect(wrote.mock.lastCall?.[1].observations.map(({ subject }) => subject)).toEqual(['fixture:a']);
});
