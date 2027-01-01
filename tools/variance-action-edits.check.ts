import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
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
 * The steps run over a report with a walk in it, with the built CLI, against a
 * local GitHub that keeps the pull request in memory.
 */

const CONFIG = 'variance.config.json';

/** The edit as the pull request shows it. The checkout is a merge, where other commits can have moved the line. */
const PATCH = '@@ -10,1 +10,1 @@\n-a\n+b';

let at = '';
let pull: Pull;

beforeEach(async () => {
  at = await mkdtemp(join(tmpdir(), 'variance-action-edits-'));
  pull = await github();
  pull.files = [{ filename: 'src/tokens.css', patch: PATCH }];
});

afterEach(async () => {
  await closeGithubs();
  await rm(at, { recursive: true, force: true });
});

interface Job {
  readonly inputs?: Readonly<Record<string, string>>;
  readonly happened?: string;
  readonly lost?: string;
  /** Where the images were published; empty when they were not. */
  readonly root?: string;
  /** There were images, and publishing them failed. */
  readonly unpublished?: string;
  /** The CLI is older than the action, so it has no such flag. */
  readonly older?: boolean;
  /** The folder the project is in, from the top of the checkout. */
  readonly directory?: string;
  /** How many files the pull request changes, which can be more than GitHub lists. */
  readonly files?: number;
}

async function commented({ inputs = { 'comment-on-edits': 'true', 'image-ref-prefix': 'refs/variance/project' }, happened = 'true', lost = '', root = 'https://github.test/raw/abc', unpublished = '', older = false, directory = '.', files = 1 }: Job = {}) {
  await mkdir(join(at, directory), { recursive: true });
  await writeFile(
    join(at, directory, CONFIG),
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
    join(at, directory, 'report.json'),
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
        components: [{ component: 'Button', trail: ['src/tokens.css', 'src/Button.tsx', 'Button'] }],
        subjects: { 'cart/empty': { reached: true, through: ['Button'], because: 'Button' } },
        directory: directory === '.' ? '' : directory,
      },
    }),
  );
  spawnSync('git', ['init', '--quiet', at]);
  const { command, env } = await pullRequestJob(at, pull, { run: 1, refuses: older ? '--edits-file' : undefined });
  await writeFile(join(at, 'event.json'), JSON.stringify({ pull_request: { number: 7, head: { sha: pull.head }, changed_files: files } }));
  return runSteps({
    ids: ['here', 'diff', 'render', 'post'],
    job: { checkRun: '4242', inputs: { command, config: CONFIG, 'github-token': 'token', 'working-directory': directory, ...inputs } },
    outputs: {
      run: { happened },
      gone: { lost },
      images: { root, unpublished },
    },
    cwd: at,
    env,
  });
}

describe('the action, asked to comment on the edited files', () => {
  it('puts what the run found on the edited line, with its picture', async () => {
    const { status } = await commented();

    expect(status).toBe(0);
    expect(pull.review).toMatchObject([{ path: 'src/tokens.css', line: 10, side: 'RIGHT' }]);
    expect(pull.review[0]!.body).toContain('`src/tokens.css` → `src/Button.tsx` → `Button`');
    expect(pull.review[0]!.body).toContain('https://github.test/raw/abc/');
  });

  it('finds the edited file of a project in a folder of the repository', async () => {
    pull.files = [{ filename: 'apps/shop/src/tokens.css', patch: PATCH }];
    await commented({ directory: 'apps/shop' });

    expect(pull.review).toMatchObject([{ path: 'apps/shop/src/tokens.css', line: 10 }]);
  });

  it('adds no comment and leaves an earlier one as it is when the diff cannot be read', async () => {
    pull.withheld = true;
    const { status, printed } = await commented();

    expect(status).toBe(0);
    expect(printed).toMatch(/::warning::.*diff/);
    expect(pull.comments).toHaveLength(1);
    expect(pull.review).toEqual([]);

    pull.withheld = false;
    await commented();
    const before = structuredClone(pull.review);
    pull.withheld = true;
    await commented();

    expect(before).toHaveLength(1);
    expect(pull.review).toEqual(before);
  });

  it('adds no comment when GitHub lists fewer files than the pull request changes', async () => {
    const { status, printed } = await commented({ files: 3001 });

    expect(status).toBe(0);
    expect(printed).toMatch(/::warning::.*1 of the 3001/);
    expect(pull.review).toEqual([]);
  });

  it.each<[string, Job]>([
    ['nobody asked', { inputs: {} }],
    ['the run did not happen', { happened: 'false' }],
    ['there were no baselines to compare with', { lost: 'the cache is gone' }],
  ])('writes the docket alone when %s, whatever an earlier use in the job left', async (_, job) => {
    await writeFile(join(at, 'variance-edits.json'), JSON.stringify({ marker: '<!-- x -->', comments: [{ path: 'src/tokens.css', body: 'x' }], gone: '' }));
    const { status } = await commented(job);

    expect(status).toBe(0);
    expect(pull.comments).toHaveLength(1);
    expect(pull.review).toEqual([]);
  });

  it('says why it comments on no file when no image was published', async () => {
    const { status, printed } = await commented({ inputs: { 'comment-on-edits': 'true' }, root: '' });

    expect(status).toBe(0);
    expect(printed).toMatch(/::warning::.*image-ref-prefix/);
    expect(pull.comments).toHaveLength(1);
    expect(pull.review).toEqual([]);
  });

  it('leaves an earlier comment as it is when the images could not be published', async () => {
    await commented();
    const [before] = pull.review.map(({ body }) => body);
    await commented({ root: '', unpublished: 'true' });

    expect(pull.review.map(({ body }) => body)).toEqual([before]);
  });

  it('warns on a CLI older than the action, and writes the docket', async () => {
    const { status, printed } = await commented({ older: true });

    expect(status).toBe(0);
    expect(printed).toContain('::warning::');
    expect(pull.comments).toHaveLength(1);
    expect(pull.review).toEqual([]);
  });
});
