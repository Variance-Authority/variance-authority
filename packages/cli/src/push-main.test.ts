import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import './bin.fixture.js';
import { main } from './bin.js';
import { report, surface } from './commands/push-fixture.js';
import { EXIT_CLEAN } from './exit.js';

/** `variance push` as a CI job types it: through `main`, from a config and a run report on disk. */

let root: string;

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'variance-push-main-'));
  await writeFile(
    join(root, 'variance.config.json'),
    JSON.stringify({
      project: 'push',
      profile: 'chromium',
      viewport: { width: 1280, height: 800 },
      retention: 'ephemeral',
      subjects: { kind: 'list', ids: ['story:card'], collector: './collector.mjs' },
      fonts: [],
      report: 'report.json',
      review: { endpoint: 'https://review.example/api', token: { env: 'INGEST' } },
    }),
  );
  await writeFile(join(root, 'report.json'), JSON.stringify(report()));
});

afterEach(async () => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  await rm(root, { recursive: true, force: true });
});

it('sends the CI job the build came from, beside the build', async () => {
  const commit = 'f'.repeat(40);
  const service = surface();
  vi.stubGlobal('fetch', service.fetch);
  for (const [name, value] of Object.entries({
    INGEST: 'ingest-token-0123',
    GITHUB_ACTIONS: 'true',
    GITHUB_EVENT_NAME: 'push',
    GITHUB_SERVER_URL: 'https://github.example',
    GITHUB_REPOSITORY: 'shop/front',
    GITHUB_RUN_ID: '9',
    GITHUB_RUN_ATTEMPT: '2',
  })) {
    vi.stubEnv(name, value);
  }

  let err = '';
  const code = await main(['push', '--config', join(root, 'variance.config.json'), '--run', 'github-9-2', '--commit', commit], {
    out: () => undefined,
    err: (text) => (err += text),
  });

  expect(code, err).toBe(EXIT_CLEAN);
  expect(service.sent()).toMatchObject({
    build: 'github-9-2',
    commit,
    source: {
      commit: `https://github.example/shop/front/commit/${commit}`,
      run: 'https://github.example/shop/front/actions/runs/9/attempts/2',
    },
  });
});
