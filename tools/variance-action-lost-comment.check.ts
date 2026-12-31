import { execFileSync } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { closeGithubs, github, type Pull } from './github-comments.fake.ts';
import { ROOT, runSteps, WORKSPACE } from './variance-action-steps.ts';

/**
 * What the pull request's comment says when the base branch's baselines are gone
 * from the Actions cache, and what the check beside it says.
 *
 * The action's steps run in order from the cache key to the verdict, with a run
 * that exits 0 over a store that held nothing and the built CLI for the rest,
 * against a local GitHub that keeps the comments in memory.
 */

const CONFIG = 'variance.config.json';
const BOX = '- [ ] accept every change';
const FIRST_RUN = 'no baseline under this renderer; nothing to compare against';
const WAY_BACK = 'run the workflow on main with accept, then re-run this check';

let at = '';
let pull: Pull;

beforeEach(async () => {
  at = await mkdtemp(join(tmpdir(), 'variance-action-lost-comment-'));
  pull = await github();
});

afterEach(async () => {
  await closeGithubs();
  await rm(at, { recursive: true, force: true });
});

const git = (...args: string[]): string =>
  execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t.test', ...args], { cwd: at, encoding: 'utf8', stdio: 'pipe' }).trim();

interface Checked {
  /** Whether the base branch already had the config, so it was expected to have baselines too. */
  readonly recorded: boolean;
  /** The CLI is older than the action, so it refuses the flag that says why the baselines are missing. */
  readonly older?: boolean;
}

/** The comment one check leaves on the pull request, with the check's exit code and what it printed. */
async function checked({ recorded, older = false }: Checked): Promise<{ body: string; status: number; printed: string }> {
  const config = JSON.stringify({
    project: 'shop',
    profile: 'chromium',
    viewport: { width: 1280, height: 800 },
    retention: 'durable',
    subjects: { kind: 'list', ids: ['cart/empty'], collector: './collector.mjs' },
    baselines: { kind: 'directory', root: '.variance/baselines', carry: 'actions-cache' },
    fonts: [],
    report: './report.json',
  });
  git('init', '-q', '-b', 'main');
  if (recorded) await writeFile(join(at, CONFIG), config);
  git('add', '-A');
  git('commit', '-qm', 'base', '--allow-empty');
  const base = git('rev-parse', 'HEAD');
  await writeFile(join(at, CONFIG), config);
  await writeFile(
    join(at, 'report.json'),
    JSON.stringify({
      runVersion: 1,
      at: '2026-08-01T10:00:00.000Z',
      identity: { renderer: 'playwright-chromium', engine: 'chromium@131', platform: 'linux/x64', deviceScaleFactor: 1, fonts: [] },
      retention: 'durable',
      observations: [{ subject: 'cart/empty', verdict: 'new', because: FIRST_RUN, changedPixels: 0, regions: [], images: { after: 'after.png' } }],
      notObserved: [],
      emptyStore: true,
    }),
  );
  const command = join(at, 'variance');
  const refusal = older ? '[[ "$1" != comment || " $* " != *" --lost-baselines "* ]] || exit 2\n' : '';
  await writeFile(command, `#!/bin/bash\n[ "$1" != run ] || exit 0\n${refusal}exec node "${join(ROOT, 'packages/cli/dist/bin.js')}" "$@"\n`, { mode: 0o755 });
  await writeFile(join(at, 'event.json'), JSON.stringify({ pull_request: { number: 7 } }));

  const { printed, status } = await runSteps({
    ids: ['carry', 'run', 'gone', 'render', 'post', 'verdict'],
    job: {
      inputs: { comment: 'true', command, config: CONFIG, 'github-token': 'token', 'to-accept': 'tick the box below' },
      github: { base_ref: 'main', event_name: 'pull_request', 'event.pull_request.base.sha': base, 'event.repository.default_branch': 'main' },
      checkRun: '4242',
    },
    outputs: { tick: { box: BOX }, restored: {} },
    cwd: at,
    env: {
      PATH: process.env['PATH'],
      GITHUB_ACTIONS: 'true',
      GITHUB_API_URL: pull.url,
      GITHUB_BASE_REF: 'main',
      GITHUB_EVENT_NAME: 'pull_request',
      GITHUB_EVENT_PATH: join(at, 'event.json'),
      GITHUB_OUTPUT: join(at, 'output'),
      GITHUB_REF: 'refs/pull/7/merge',
      GITHUB_REPOSITORY: 'o/r',
      GITHUB_RUN_ID: '99',
      GITHUB_SERVER_URL: 'https://github.test',
      GITHUB_SHA: base,
      GITHUB_WORKSPACE: WORKSPACE,
      RUNNER_TEMP: at,
    },
  });
  expect(pull.comments).toHaveLength(1);
  return { body: pull.comments[0]!.body, status, printed };
}

describe("the comment when the base branch's baselines are gone", () => {
  it('says what the check says, and offers no box over a store it would replace unseen', async () => {
    const { body, status, printed } = await checked({ recorded: true });

    expect(status).toBe(1);
    const said = /::error::(?<loss>.*)/u.exec(printed)?.groups?.['loss'] ?? '';
    expect(said).toContain(WAY_BACK);
    expect(body).toContain(said);
    expect(body).not.toContain(FIRST_RUN);
    expect(body).not.toContain('To accept');
    expect(body).not.toContain(BOX);
  });

  it('is the one an older CLI writes today when that CLI cannot say it, and the check is still red', async () => {
    const { body, status, printed } = await checked({ recorded: true, older: true });

    expect(status).toBe(1);
    expect(printed).toContain(WAY_BACK);
    expect(body).toContain(FIRST_RUN);
    expect(body).toContain(BOX);
  });

  it('offers the box on a first run, which passes', async () => {
    const { body, status } = await checked({ recorded: false });

    expect(status).toBe(0);
    expect(body).toContain(FIRST_RUN);
    expect(body).toContain(BOX);
    expect(body).not.toContain('Actions cache');
  });
});
