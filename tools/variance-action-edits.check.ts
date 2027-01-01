import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { closeGithubs, github, type Pull } from './github-comments.fake.ts';
import { pullRequestJob } from './variance-action-pull-request.ts';
import { runSteps } from './variance-action-steps.ts';

/**
 * The action comments on the edited files when it is asked to, and no check
 * ever fails for it: the docket already holds what those comments say.
 *
 * The step runs over a report with a walk in it, with the built CLI, against a
 * local GitHub that keeps the pull request in memory.
 */

const STEP = 'comment on the edited files';
const CONFIG = 'variance.config.json';

let at = '';
let pull: Pull;

beforeEach(async () => {
  at = await mkdtemp(join(tmpdir(), 'variance-action-edits-'));
  pull = await github();
  pull.files = [{ filename: 'src/tokens.css', patch: '@@ -1,1 +1,1 @@\n-a\n+b' }];
});

afterEach(async () => {
  await closeGithubs();
  await rm(at, { recursive: true, force: true });
});

interface Job {
  readonly inputs?: Readonly<Record<string, string>>;
  readonly happened?: string;
  readonly lost?: string;
  /** The CLI is older than the action, so it has no such flag. */
  readonly older?: boolean;
}

async function commented({ inputs = { 'comment-on-edits': 'true' }, happened = 'true', lost = '', older = false }: Job = {}) {
  await writeFile(
    join(at, CONFIG),
    JSON.stringify({
      project: 'shop',
      profile: 'chromium',
      viewport: { width: 1280, height: 800 },
      retention: 'durable',
      subjects: { kind: 'list', ids: ['cart/empty'], collector: './collector.mjs' },
      baselines: { kind: 'directory', root: '.variance/baselines' },
      fonts: [],
      report: './report.json',
    }),
  );
  await writeFile(
    join(at, 'report.json'),
    JSON.stringify({
      runVersion: 1,
      at: '2026-08-01T10:00:00.000Z',
      identity: { renderer: 'playwright-chromium', engine: 'chromium@131', platform: 'linux/x64', deviceScaleFactor: 1, fonts: [] },
      retention: 'durable',
      observations: [
        {
          subject: 'cart/empty',
          verdict: 'changed',
          because: '40 pixels differ',
          changedPixels: 40,
          regions: [{ rect: { x: 0, y: 0, width: 10, height: 4 }, pixels: 40, component: 'Button', cause: true }],
          images: { before: 'before.png', after: 'after.png' },
        },
      ],
      notObserved: [],
      emptyStore: false,
      reach: {
        against: 'origin/main',
        changed: ['src/tokens.css'],
        components: [{ component: 'Button', trail: ['src/tokens.css', 'src/Button.tsx'] }],
        subjects: { 'cart/empty': { reached: true, through: ['Button'], because: 'Button' } },
      },
    }),
  );
  const { command, env } = await pullRequestJob(at, pull, { run: 1, refuses: older ? '--edits-file' : undefined });
  await writeFile(join(at, 'event.json'), JSON.stringify({ pull_request: { number: 7, head: { sha: pull.head } } }));
  return runSteps({
    ids: [STEP],
    job: { inputs: { command, config: CONFIG, 'github-token': 'token', ...inputs } },
    outputs: {
      run: { happened },
      gone: { lost },
      render: { marker: '<!-- docket -->' },
      images: { root: 'https://github.test/raw/abc' },
    },
    cwd: at,
    env,
  });
}

describe('the action, asked to comment on the edited files', () => {
  it('puts what the run found on the edited line, with its picture', async () => {
    const { status } = await commented();

    expect(status).toBe(0);
    expect(pull.review).toMatchObject([{ path: 'src/tokens.css', line: 1, side: 'RIGHT' }]);
    expect(pull.review[0]!.body).toContain('`src/tokens.css` → `src/Button.tsx`');
    expect(pull.review[0]!.body).toContain('https://github.test/raw/abc/');
  });

  it.each<[string, Job]>([
    ['nobody asked', { inputs: {} }],
    ['the run did not happen', { happened: 'false' }],
    ['there were no baselines to compare with', { lost: 'the cache is gone' }],
  ])('asks GitHub nothing when %s', async (_, job) => {
    await commented(job);

    expect(pull.calls).toEqual([]);
  });

  it('warns on a CLI older than the action, and the check goes on', async () => {
    const { status, printed } = await commented({ older: true });

    expect(status).toBe(0);
    expect(printed).toContain('::warning::');
    expect(pull.calls).toEqual([]);
  });
});
