import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { runSteps } from './variance-action-steps.ts';

/**
 * A committed store accepts by a commit: `commit-baselines` pushes what `accept`
 * promoted to the branch a person asked about. A pull request names that branch
 * as its head; a dispatch names it as the ref it ran on, and only when that ref
 * is a branch. Any other run has no branch a person asked about, and refuses.
 *
 * The steps are run as the runner runs them, against a bare `origin`, with their
 * expressions read from the `github` context of the run.
 */

const IMAGE = 'baselines/Button-chromium.png';
const RENDERED = 'the button as this run drew it';

/** The `github` context of a run, as far as the commit-back reads it. */
interface Run {
  readonly event_name: string;
  readonly head_ref: string;
  readonly ref_name: string;
  readonly ref_type: string;
}

const dispatch = (ref_name: string, ref_type: string): Run => ({ event_name: 'workflow_dispatch', head_ref: '', ref_name, ref_type });

const git = (cwd: string, ...args: string[]) => execFileSync('git', ['-C', cwd, ...args], { encoding: 'utf8', stdio: 'pipe' }).trim();

describe('the commit-back', () => {
  let at = '';
  beforeEach(async () => { at = await mkdtemp(join(tmpdir(), 'variance-action-commit-')); });
  afterEach(async () => { await rm(at, { recursive: true, force: true }); });

  /** A bare `origin` holding `feature`, and a checkout of it, as actions/checkout leaves a branch's run. */
  async function checkout(): Promise<{ readonly origin: string; readonly workspace: string }> {
    const origin = join(at, 'origin.git');
    const workspace = join(at, 'workspace');
    execFileSync('git', ['init', '--quiet', '--bare', origin]);
    execFileSync('git', ['clone', '--quiet', origin, workspace], { stdio: 'pipe' });
    await writeFile(join(workspace, 'README.md'), 'app');
    git(workspace, 'add', 'README.md');
    git(workspace, '-c', 'user.name=person', '-c', 'user.email=person@example.com', 'commit', '--quiet', '-m', 'app');
    git(workspace, 'checkout', '--quiet', '-b', 'feature');
    git(workspace, 'push', '--quiet', 'origin', 'feature');
    // What the run rendered, and a CLI whose `accept` promotes it and keeps the arguments it was given.
    await writeFile(join(at, 'help.txt'), 'variance accept <subject>... | --all [--include-changed]\n');
    await writeFile(join(at, 'cli.sh'), `[ "$1" = accept ] || exit 0
if [ "$2" = --help ]; then cat "${join(at, 'help.txt')}"; exit 0; fi
echo "$@" > "${join(at, 'asked.txt')}"
. "${join(at, 'accept.sh')}"\n`);
    await writeFile(join(at, 'rendered.png'), RENDERED);
    await writeFile(join(at, 'accept.sh'), `mkdir -p baselines && cp "${join(at, 'rendered.png')}" ${IMAGE}\n`);
    return { origin, workspace };
  }

  /** What the accept and its commit printed, and the status of the step the job ended on, run in `workspace` for `run`. */
  async function commitBack(workspace: string, run: Run, cacheKey = ''): Promise<{ readonly status: number; readonly out: string }> {
    const { status, printed } = await runSteps({
      ids: ['branch', 'promote', 'commit regenerated baselines'],
      job: {
        inputs: { command: `bash ${join(at, 'cli.sh')}`, config: 'variance.config.json', 'commit-baselines': 'true' },
        github: { ...run },
      },
      outputs: {
        carry: { 'baselines-root': join(workspace, 'baselines'), 'baselines-pathspecs': ':(glob)baselines/*.png', 'baselines-key': cacheKey },
        run: { happened: 'true' },
      },
      cwd: workspace,
      env: { ...process.env, GITHUB_OUTPUT: join(at, 'output') },
    });
    return { status, out: printed };
  }

  it('pushes what a dispatch on a branch accepted to that branch, where the next run finds the baseline it renders', async () => {
    const { origin, workspace } = await checkout();

    const first = await commitBack(workspace, dispatch('feature', 'branch'));

    expect(first.out).not.toContain('::error::');
    expect(first.status).toBe(0);
    expect(git(origin, 'show', `feature:${IMAGE}`)).toBe(RENDERED);
    // The next run on the branch: a fresh checkout of it holds what this run
    // renders, so its accept promotes nothing and the step commits nothing.
    const next = join(at, 'next');
    execFileSync('git', ['clone', '--quiet', '--branch', 'feature', origin, next], { stdio: 'pipe' });
    expect(await readFile(join(next, IMAGE), 'utf8')).toBe(RENDERED);
    const tip = git(origin, 'rev-parse', 'feature');
    const second = await commitBack(next, dispatch('feature', 'branch'));
    expect(second.out).toContain('no baseline changed; nothing to commit');
    expect(git(origin, 'rev-parse', 'feature')).toBe(tip);
  });

  it('commits a baseline an accept moved as one file added and one removed, from a folder of the repository', async () => {
    const { origin, workspace } = await checkout();
    const app = join(workspace, 'app[1]');
    await mkdir(join(app, 'baselines'), { recursive: true });
    await writeFile(join(app, 'baselines/Old-chromium.png'), RENDERED);
    git(workspace, 'add', '-A');
    git(workspace, '-c', 'user.name=person', '-c', 'user.email=person@example.com', 'commit', '--quiet', '-m', 'a baseline');
    git(workspace, 'push', '--quiet', 'origin', 'feature');
    // The commit reads names from the top, so git must not print them from here.
    git(workspace, 'config', 'diff.relative', 'true');
    await writeFile(join(at, 'accept.sh'), `mv baselines/Old-chromium.png ${IMAGE}\n`);

    const { status } = await commitBack(app, dispatch('feature', 'branch'));

    expect(status).toBe(0);
    expect(git(origin, 'show', '--format=', '--name-status', '--no-renames', 'feature').split('\n')).toEqual([
      `A\tapp[1]/${IMAGE}`,
      'D\tapp[1]/baselines/Old-chromium.png',
    ]);
  });

  it('accepts the changed subjects with the new ones', async () => {
    const { workspace } = await checkout();

    await commitBack(workspace, dispatch('feature', 'branch'));

    expect(await readFile(join(at, 'asked.txt'), 'utf8')).toContain('--all --include-changed ');
  });

  it('gives a CLI that has no --include-changed only --all, which takes both there', async () => {
    const { workspace } = await checkout();
    await writeFile(join(at, 'help.txt'), 'variance accept <subject>... | --all\n');

    const { status } = await commitBack(workspace, dispatch('feature', 'branch'));

    expect(status).toBe(0);
    expect(await readFile(join(at, 'asked.txt'), 'utf8')).not.toContain('--include-changed');
  });

  it('pushes what a pull request accepted to its head branch', async () => {
    const { origin, workspace } = await checkout();

    const { status } = await commitBack(workspace, { event_name: 'pull_request', head_ref: 'feature', ref_name: '7/merge', ref_type: 'branch' });

    expect(status).toBe(0);
    expect(git(origin, 'show', `feature:${IMAGE}`)).toBe(RENDERED);
  });

  it('refuses a dispatch on a tag, saying a tag is no branch to push to, and pushes nothing', async () => {
    const { origin, workspace } = await checkout();
    const tip = git(origin, 'rev-parse', 'feature');

    const { status, out } = await commitBack(workspace, dispatch('v1.0.0', 'tag'));

    expect(status).toBe(2);
    expect(existsSync(join(workspace, IMAGE))).toBe(false);
    expect(out).toContain('::error::commit-baselines runs on a pull_request event or a workflow_dispatch of a branch; this is a workflow_dispatch run on a tag');
    expect(git(origin, 'rev-parse', 'feature')).toBe(tip);
  });

  it('refuses a dispatch whose workspace is off its branch, naming the branch to check out', async () => {
    const { origin, workspace } = await checkout();
    git(workspace, 'checkout', '--quiet', '--detach');
    const tip = git(origin, 'rev-parse', 'feature');

    const { status, out } = await commitBack(workspace, dispatch('feature', 'branch'));

    expect(status).toBe(2);
    expect(out).toContain("::error::the workspace is on 'HEAD', not 'feature'; check out the branch 'feature' so the accepted images can be committed to it");
    expect(git(origin, 'rev-parse', 'feature')).toBe(tip);
  });

  it('refuses a push, which is on a branch but is no accept a person asked for', async () => {
    const { origin, workspace } = await checkout();
    const tip = git(origin, 'rev-parse', 'feature');

    const { status, out } = await commitBack(workspace, { event_name: 'push', head_ref: '', ref_name: 'feature', ref_type: 'branch' });

    expect(status).toBe(2);
    expect(out).toContain('this is a push run on a branch');
    expect(git(origin, 'rev-parse', 'feature')).toBe(tip);
  });

  it('refuses a store the Actions cache keeps before it accepts, naming the input that accepts there', async () => {
    const { workspace } = await checkout();

    const { status, out } = await commitBack(workspace, dispatch('feature', 'branch'), 'variance-baselines-');

    expect(status).toBe(2);
    expect(out).toContain('use `accept` instead');
    expect(existsSync(join(workspace, IMAGE))).toBe(false);
  });

  it('fails when subjects were accepted and git ignores the images, rather than say that nothing changed', async () => {
    const { workspace } = await checkout();
    await writeFile(join(workspace, '.gitignore'), 'baselines/\n');
    await writeFile(join(at, 'accept.sh'), `mkdir -p baselines && cp "${join(at, 'rendered.png')}" ${IMAGE}
while [ "$1" != --message-file ]; do shift; done; echo 'accepted a button' > "$2"\n`);

    const { status, out } = await commitBack(workspace, dispatch('feature', 'branch'));

    expect(status).toBe(2);
    expect(out).toContain('::error::subjects were accepted, but git sees no changed baseline');
  });
});
