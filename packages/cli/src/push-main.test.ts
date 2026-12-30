import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import './bin.fixture.js';
import { main } from './bin.js';
import { header, report, SIDECAR, surface } from './commands/push-fixture.js';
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

/** One shard's artifact as a last job downloads it: its report, and the images beside it. */
async function shard(name: string, subject: string, missing?: 'before'): Promise<string> {
  const dir = join(root, 'shards', name);
  await mkdir(join(dir, 'images'), { recursive: true });
  // The file names are the same in both shards, so an image read from the other one shows.
  const images = { before: 'images/card.before.png', after: 'images/card.after.png' };
  const width = Number(name) + 1;
  if (missing !== 'before') await writeFile(join(dir, images.before), header(width, 10));
  await writeFile(join(dir, images.after), header(width, 20));
  await writeFile(join(dir, 'images/card.after.json'), SIDECAR);

  const written = report(images);
  const path = join(dir, 'report.json');
  await writeFile(
    path,
    JSON.stringify({ ...written, observations: written.observations.map((one) => ({ ...one, subject })) }),
  );
  return path;
}

async function pushed(reports: readonly string[]) {
  const service = surface();
  vi.stubGlobal('fetch', service.fetch);
  vi.stubEnv('INGEST', 'ingest-token-0123');
  let out = '';
  let err = '';
  const code = await main(
    ['push', ...reports, '--config', join(root, 'variance.config.json'), '--run', 'r', '--commit', 'f'.repeat(40)],
    { out: (text) => (out += text), err: (text) => (err += text) },
  );
  expect(code, err).toBe(EXIT_CLEAN);
  return { out, sent: service.sent() };
}

const bytes = (width: number, height: number): object => ({
  bytes: header(width, height).toString('base64'),
});

it('sends the images of every shard, each read beside the report that named it', async () => {
  const { sent } = await pushed([await shard('0', 'story:card'), await shard('1', 'story:cart')]);

  expect(sent.images).toMatchObject({
    'story:card': { before: bytes(1, 10), after: bytes(1, 20) },
    'story:cart': { before: bytes(2, 10), after: bytes(2, 20) },
  });
  // The report goes up as the shards wrote it: no path of this disk is in it.
  const images = { before: 'images/card.before.png', after: 'images/card.after.png' };
  expect(sent.report).toMatchObject({
    observations: [
      { subject: 'story:card', images },
      { subject: 'story:cart', images },
    ],
  });
});

it('withholds an image its own shard is missing, and sends the other shard whole', async () => {
  const { out, sent } = await pushed([
    await shard('0', 'story:card', 'before'),
    await shard('1', 'story:cart'),
  ]);

  expect(sent.images).toEqual({
    'story:card': { after: expect.objectContaining(bytes(1, 20)) },
    'story:cart': {
      before: expect.objectContaining(bytes(2, 10)),
      after: expect.objectContaining(bytes(2, 20)),
    },
  });
  expect(out).toContain(`[withheld] story:card before: ${join(root, 'shards/0/images/card.before.png')}`);
});
