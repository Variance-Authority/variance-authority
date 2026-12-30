import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, readdir, realpath, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { afterEach, describe, expect, it } from 'vitest';
import { recordsFromQueue } from './from-queue.js';

const SHA = 'a'.repeat(40);
const ENV = { GITHUB_REPOSITORY: 'owner/repo', GITHUB_WORKFLOW_REF: 'owner/repo/.github/workflows/check.yml@refs/heads/main' };

interface Call {
  readonly args: readonly string[];
}

/** A `gh` that lists `runs` for the commit and downloads one shard into `--dir`. */
function gh(runs: readonly object[], calls: Call[] = []) {
  return async (args: readonly string[]) => {
    calls.push({ args });
    if (args[0] === 'api') return { stdout: JSON.stringify({ workflow_runs: runs }) };
    const dir = args[args.indexOf('--dir') + 1]!;
    await mkdir(join(dir, 'variance-shard-1-0', 'suites', 'unit'), { recursive: true });
    await writeFile(join(dir, 'variance-shard-1-0', 'suites', 'unit', 'coverage.bin'), '');
    return { stdout: '' };
  };
}

const green = { id: 7, path: '.github/workflows/check.yml', status: 'completed', conclusion: 'success' };
/** What the pull request's run answers for a commit this checkout does not hold, so no merge of a head. */
const NO_MERGE = "aaaaaaaaaaaa is not a merge, so no pull request's run tested its change";

describe('recordsFromQueue', () => {
  it("downloads the shards of this workflow's green merge-queue run at the commit", async () => {
    const calls: Call[] = [];
    const got = await recordsFromQueue({ root: '.', pattern: 'variance-shard-*', commit: SHA, env: ENV }, gh([green], calls));

    expect(calls[0]).toEqual({ args: ['api', `repos/owner/repo/actions/runs?head_sha=${SHA}&event=merge_group&per_page=100`] });
    expect(calls[1]).toEqual({ args: ['run', 'download', '7', '--repo', 'owner/repo', '--pattern', 'variance-shard-*', '--dir', expect.any(String)] });
    if (!('dir' in got)) throw new Error(got.none);
    expect(await readdir(got.dir)).toEqual(['variance-shard-1-0']);
  });

  it('takes the latest green run when the queue ran the commit more than once', async () => {
    const calls: Call[] = [];
    await recordsFromQueue({ root: '.', pattern: 'p', commit: SHA, env: ENV }, gh([green, { ...green, id: 9 }, { ...green, id: 8 }], calls));

    expect(calls[1]?.args[2]).toBe('9');
  });

  it.each([
    ['another workflow', { ...green, path: '.github/workflows/other.yml' }],
    ['a run that failed', { ...green, conclusion: 'failure' }],
    ['a run still going', { ...green, status: 'in_progress', conclusion: null }],
  ])('refuses %s, and downloads nothing', async (_, run) => {
    const calls: Call[] = [];
    const got = await recordsFromQueue({ root: '.', pattern: 'p', commit: SHA, env: ENV }, gh([run], calls));

    expect(got).toEqual({ none: `no green merge-queue run of .github/workflows/check.yml tested ${SHA}; ${NO_MERGE}` });
    expect(calls).toHaveLength(1);
  });

  it("reads the pull request's run when the queue's artifacts hold no record, and removes what it downloaded", async () => {
    let into: string | undefined;
    const got = await recordsFromQueue({ root: '.', pattern: 'p', commit: SHA, env: ENV }, async (args) => {
      if (args[0] === 'api') return { stdout: JSON.stringify({ workflow_runs: [green] }) };
      into = args[args.indexOf('--dir') + 1]!;
      await mkdir(join(into, 'variance-shard-unit-1'), { recursive: true });
      await writeFile(join(into, 'variance-shard-unit-1', 'notes.txt'), 'no record here\n');
      return { stdout: '' };
    });

    expect(got).toEqual({ none: `run 7 kept no record in its artifacts named p; ${NO_MERGE}` });
    await expect(stat(into!)).rejects.toThrow('ENOENT');
  });

  it.each([['no suite', ''], ['a suite the checkout does not declare', 'suites/retired']])("goes on to the pull request's run when the queue's artifacts hold only a record of %s, which `share` publishes none of", async (_, layout) => {
    const got = await recordsFromQueue({ root: '.', pattern: 'p', commit: SHA, env: ENV }, async (args) => {
      if (args[0] === 'api') return { stdout: JSON.stringify({ workflow_runs: [green] }) };
      const layer = join(args[args.indexOf('--dir') + 1]!, 'variance-shard-unit-1', 'key', layout);
      await mkdir(layer, { recursive: true });
      await writeFile(join(layer, 'coverage.bin'), '');
      return { stdout: '' };
    });

    expect(got).toEqual({ none: `run 7 kept no record in its artifacts named p; ${NO_MERGE}` });
  });

  it("takes the one record of a checkout that declares no suites, and does not ask for the pull request's run", async () => {
    const root = await mkdtemp(join(tmpdir(), 'variance-no-suites-'));
    const calls: Call[] = [];
    try {
      const got = await recordsFromQueue({ root, pattern: 'p', commit: SHA, env: ENV }, async (args) => {
        calls.push({ args });
        if (args[0] === 'api') return { stdout: JSON.stringify({ workflow_runs: [green] }) };
        const layer = join(args[args.indexOf('--dir') + 1]!, 'variance-shard-1-0', 'key');
        await mkdir(layer, { recursive: true });
        await writeFile(join(layer, 'coverage.bin'), '');
        return { stdout: '' };
      });

      if (!('dir' in got)) throw new Error(got.none);
      await rm(got.dir, { recursive: true, force: true });
      expect(calls.map(({ args }) => args[0])).toEqual(['api', 'run']);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('refuses outside a GitHub Actions run, which names the repository and the workflow', async () => {
    const got = await recordsFromQueue({ root: '.', pattern: 'p', commit: SHA, env: {} }, gh([green]));

    expect(got).toEqual({ none: '`--from-queue` reads the merge queue of the workflow running it, and GITHUB_REPOSITORY and GITHUB_WORKFLOW_REF are not set' });
  });

  it('refuses a run that kept no shard by the pattern', async () => {
    const got = await recordsFromQueue({ root: '.', pattern: 'p', commit: SHA, env: ENV }, async (args) => {
      if (args[0] === 'api') return { stdout: JSON.stringify({ workflow_runs: [green] }) };
      throw Object.assign(new Error('failed'), { stderr: 'no valid artifacts found to download' });
    });

    expect(got).toEqual({ none: `run 7 kept no artifact named p: \`gh run download 7\` failed: no valid artifacts found to download; ${NO_MERGE}` });
  });

  it('fails naming gh when it cannot list the runs, since a push with no answer must be seen', async () => {
    const missing = recordsFromQueue({ root: '.', pattern: 'p', commit: SHA, env: ENV }, async () => {
      throw Object.assign(new Error('spawn gh ENOENT'), { code: 'ENOENT' });
    });

    await expect(missing).rejects.toThrow('--from-queue downloads the artifact with the GitHub CLI, `gh`, and `gh` is not on the PATH.');
  });
});

describe("recordsFromQueue, when the merge queue kept no run, reading the pull request's", () => {
  let home: string | undefined;
  afterEach(async () => {
    if (home !== undefined) await rm(home, { recursive: true, force: true });
  });

  /** A checkout whose `main` landed a head merged into `first`, its tree changed after the merge when `drifted`. */
  async function landed(drifted = false): Promise<{ root: string; commit: string; head: string }> {
    home = await realpath(await mkdtemp(join(tmpdir(), 'variance-from-head-')));
    const git = async (...args: string[]) => (await promisify(execFile)('git', args, { cwd: home })).stdout.trim();
    await git('init', '--quiet', '-b', 'main');
    await git('config', 'user.name', 'fixture');
    await git('config', 'user.email', 'fixture@example.com');
    await writeFile(join(home, 'a.ts'), 'export const a = 1;\n');
    await git('add', '-A');
    await git('commit', '--quiet', '-m', 'first');
    await git('checkout', '--quiet', '-b', 'feat');
    await writeFile(join(home, 'b.ts'), 'export const b = 1;\n');
    await git('add', '-A');
    await git('commit', '--quiet', '-m', 'head');
    await git('checkout', '--quiet', 'main');
    await git('merge', '--quiet', '--no-ff', '-m', 'land', 'feat');
    if (drifted) {
      await writeFile(join(home, 'c.ts'), 'export const c = 1;\n');
      await git('add', '-A');
      await git('commit', '--quiet', '--amend', '-m', 'land');
    }
    return { root: home, commit: await git('rev-parse', 'HEAD'), head: await git('rev-parse', 'HEAD^2') };
  }

  /** A `gh` whose merge queue kept no run, whose pull request runs at the head are `runs`, and whose download fails. */
  function pullRequestRuns(runs: readonly object[], calls: Call[] = []) {
    return async (args: readonly string[]) => {
      calls.push({ args });
      if (args[0] === 'api') return { stdout: JSON.stringify({ workflow_runs: args[1]!.includes('event=pull_request') ? runs : [] }) };
      throw Object.assign(new Error('failed'), { stderr: 'no valid artifacts found to download' });
    };
  }

  const queueless = (commit: string) => `no green merge-queue run of .github/workflows/check.yml tested ${commit}`;

  it('refuses when no green pull request run tested the head, and downloads nothing', async () => {
    const { root, commit, head } = await landed();
    const calls: Call[] = [];

    const got = await recordsFromQueue({ root, pattern: 'p', commit, env: ENV }, pullRequestRuns([{ ...green, conclusion: 'failure' }], calls));

    expect(got).toEqual({ none: `${queueless(commit)}; no green pull_request run of .github/workflows/check.yml tested its head ${head.slice(0, 12)}` });
    expect(calls.map(({ args }) => args[0])).toEqual(['api', 'api']);
  });

  it("refuses when the head merged with the landed merge's first parent is not the tree that landed, and downloads nothing", async () => {
    const { root, commit, head } = await landed(true);
    const calls: Call[] = [];

    const got = await recordsFromQueue({ root, pattern: 'p', commit, env: ENV }, pullRequestRuns([green], calls));

    expect(got).toEqual({ none: `${queueless(commit)}; ${head.slice(0, 12)} merged with ${(await parentOf(root, commit)).slice(0, 12)} is not the tree ${commit.slice(0, 12)} landed, so run 7 tested another change` });
    expect(calls.map(({ args }) => args[0])).toEqual(['api', 'api']);
  });

  it('refuses when the pull request run kept no shard by the pattern', async () => {
    const { root, commit } = await landed();

    const got = await recordsFromQueue({ root, pattern: 'p', commit, env: ENV }, pullRequestRuns([green]));

    expect(got).toEqual({ none: `${queueless(commit)}; run 7 kept no artifact named p: \`gh run download 7\` failed: no valid artifacts found to download` });
  });

  it('refuses, and removes what it downloaded, when the pull request run kept artifacts that hold no record', async () => {
    const { root, commit } = await landed();
    let into: string | undefined;
    const emptyArtifact = async (args: readonly string[]) => {
      if (args[0] === 'api') return { stdout: JSON.stringify({ workflow_runs: args[1]!.includes('event=pull_request') ? [green] : [] }) };
      into = args[args.indexOf('--dir') + 1]!;
      await mkdir(join(into, 'variance-shard-unit-1'), { recursive: true });
      await writeFile(join(into, 'variance-shard-unit-1', 'notes.txt'), 'no record here\n');
      return { stdout: '' };
    };

    const got = await recordsFromQueue({ root, pattern: 'p', commit, env: ENV }, emptyArtifact);

    expect(got).toEqual({ none: `${queueless(commit)}; run 7 kept no record in its artifacts named p` });
    await expect(stat(into!)).rejects.toThrow('ENOENT');
  });
});

async function parentOf(root: string, commit: string): Promise<string> {
  return (await promisify(execFile)('git', ['rev-parse', `${commit}^1`], { cwd: root })).stdout.trim();
}
