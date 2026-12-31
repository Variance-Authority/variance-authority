import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { ACTION, conditionOf, outputsOf, ROOT, runBlock } from './variance-action-steps.ts';

/**
 * A pull request whose base branch had baselines in the Actions cache and has
 * them no longer: GitHub removes an entry nothing restored for seven days.
 * Every subject is then `new`, which is what a first run looks like too, and
 * the base branch's config is what tells the two apart.
 *
 * The step's script runs by `/bin/bash` in a clone of a real repository, with
 * the built CLI, as the runner runs it.
 */

const STEP = 'ask whether the base branch had baselines';
const CONFIG = 'visual/variance.config.json';
const CARRIED = { kind: 'directory', root: '.variance/baselines', carry: 'actions-cache' };

const CLI = join(ROOT, 'packages/cli/dist/bin.js');

const made: string[] = [];

afterEach(async () => {
  for (const dir of made.splice(0)) await rm(dir, { recursive: true, force: true });
});

const configOf = (project: string, baselines: object): string =>
  JSON.stringify({
    project,
    profile: 'chromium',
    viewport: { width: 800, height: 600, deviceScaleFactor: 1, colorScheme: 'light' },
    retention: 'durable',
    subjects: { kind: 'storybook', index: 'index.json', collector: 'collector.mjs' },
    baselines,
    fonts: [],
  });

/** A report whose one subject had no baseline, from a run whose store held others or held none. */
const reportOf = (index: number, empty: boolean | undefined): string =>
  JSON.stringify({
    runVersion: 1,
    at: '2026-08-01T10:00:00.000Z',
    identity: { renderer: 'playwright-chromium', engine: 'chromium@131', platform: 'linux/x64', deviceScaleFactor: 1, fonts: [] },
    retention: 'durable',
    observations: [{ subject: `story:${index}`, verdict: 'new', because: 'no baseline', changedPixels: 0, regions: [] }],
    notObserved: [],
    ...(empty === undefined ? {} : { emptyStore: empty }),
  });

const git = (cwd: string, ...args: string[]): string =>
  execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t.test', ...args], { cwd, encoding: 'utf8', stdio: 'pipe' }).trim();

interface Asked {
  /** The config at the base commit; absent, the pull request adds it. */
  readonly base?: string;
  /** The base commit's address, when it is not the real one. */
  readonly sha?: string;
  /** What each report says of the store the run opened: one is the run's own, more are a merge's shards. */
  readonly empty?: readonly (boolean | undefined)[];
  /** The repository's default branch, when the pull request targets another. */
  readonly mainline?: string;
  /** Another user owns the checkout, as the runner's does in a `container:` job, so git refuses it. */
  readonly refused?: boolean;
  /** Git settings the job already hands its steps through `GIT_CONFIG_COUNT`; `origin` is reached only through them. */
  readonly jobSettings?: boolean;
}

/** What the step prints to `$GITHUB_OUTPUT` as `baselines`. */
const asked = async (about: Asked): Promise<string | undefined> => (await answered(about))['baselines'];

/** Everything the step prints to `$GITHUB_OUTPUT`, on a shallow clone of the pull request. */
async function answered({ base, sha, empty = [true], mainline = 'main', refused = false, jobSettings = false }: Asked): Promise<Record<string, string>> {
  const at = await mkdtemp(join(tmpdir(), 'variance-baselines-gone-'));
  made.push(at);
  const origin = join(at, 'origin');
  await mkdir(join(origin, 'visual'), { recursive: true });
  git(origin, 'init', '-q', '-b', 'main');
  git(origin, 'config', 'uploadpack.allowAnySHA1InWant', 'true');
  await writeFile(join(origin, 'package.json'), '{}');
  if (base !== undefined) await writeFile(join(origin, CONFIG), base);
  git(origin, 'add', '-A');
  git(origin, 'commit', '-qm', 'base');
  const started = git(origin, 'rev-parse', 'HEAD');
  git(origin, 'switch', '-qc', 'change');
  await writeFile(join(origin, CONFIG), configOf('shop', CARRIED));
  git(origin, 'add', '-A');
  git(origin, 'commit', '-qm', 'change', '--allow-empty');
  const clone = join(at, 'clone');
  git(at, 'clone', '-q', '--depth=1', '--branch', 'change', `file://${origin}`, clone);

  const own = join(clone, 'visual/.variance/report.json');
  await mkdir(join(clone, 'visual/.variance'));
  await writeFile(join(clone, '.git/info/exclude'), '.variance/\n');
  const paths = empty.length === 1 ? [own] : empty.map((_, index) => join(at, `run-${index}.json`));
  await Promise.all(empty.map((held, index) => writeFile(paths[index]!, reportOf(index, held))));
  const output = join(at, 'output');
  await writeFile(output, '');
  // The refusal is for the clone alone: a real origin is a server, and answers whoever asks.
  const settings = join(at, 'gitconfig');
  const trusted = `[safe]\n\tdirectory = ${origin}\n\tdirectory = ${join(origin, '.git')}\n`;
  await writeFile(settings, trusted);
  if (jobSettings) git(clone, 'remote', 'set-url', 'origin', 'job-host:origin');
  const host = {
    ...process.env,
    GITHUB_EVENT_NAME: 'pull_request',
    GITHUB_BASE_REF: 'main',
    GITHUB_REF: 'refs/pull/7/merge',
    GITHUB_SHA: 'abc',
  };
  // The key and the paths the `carry` step hands on, asked of the CLI as that step asks.
  const carried = outputsOf(execFileSync('node', [CLI, 'carry', 'restore', '--config', CONFIG, '--format', 'github'], { cwd: clone, env: host, encoding: 'utf8', stdio: 'pipe' }));
  execFileSync('/bin/bash', ['-c', runBlock(STEP)], {
    cwd: clone,
    env: {
      ...host,
      VARIANCE_COMMAND: `node ${CLI}`,
      VARIANCE_CONFIG: CONFIG,
      VARIANCE_BASE: sha ?? started,
      BASE_REF: 'main',
      DEFAULT_BRANCH: mainline,
      VARIANCE_KEY: carried['baselines-key'],
      VARIANCE_PATH: carried['baselines-path'],
      VARIANCE_REPORTS: empty.length === 1 ? '' : paths.join('\n'),
      GITHUB_OUTPUT: output,
      GITHUB_WORKSPACE: clone,
      GIT_CONFIG_GLOBAL: settings,
      GIT_CONFIG_NOSYSTEM: '1',
      ...(refused ? { GIT_TEST_ASSUME_DIFFERENT_OWNER: '1' } : {}),
      ...(jobSettings ? { GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: `url.file://${at}/.insteadOf`, GIT_CONFIG_VALUE_0: 'job-host:' } : {}),
    },
    encoding: 'utf8',
    stdio: 'pipe',
  });
  expect(await readFile(settings, 'utf8')).toBe(trusted);
  expect(git(clone, 'status', '--porcelain')).toBe('');
  return outputsOf(await readFile(output, 'utf8'));
}

/** What the verdict step exits with and prints, for a run that exited `code`. */
async function verdict(baselines: string, exitZeroOnChanges = 'false', code = '0', lost = 'variance lost the baselines'): Promise<{ status: number; out: string }> {
  try {
    const out = execFileSync('/bin/bash', ['-c', runBlock('verdict')], {
      env: { ...process.env, CODE: code, KEPT: 'false', EXIT_ZERO_ON_CHANGES: exitZeroOnChanges, BASELINES: baselines, LOST: lost },
      encoding: 'utf8',
      stdio: 'pipe',
    });
    return { status: 0, out };
  } catch (error) {
    const failed = error as { status: number; stdout: string };
    return { status: failed.status, out: failed.stdout };
  }
}

describe('baselines the base branch had and the cache no longer holds', () => {
  it('are gone when the base branch already carried them under this key', async () => {
    expect(await asked({ base: configOf('shop', CARRIED) })).toBe('gone');
  });

  it('were never there when the pull request adds the config, the carry or the project, or moves the store', async () => {
    expect(await asked({})).toBe('none');
    expect(await asked({ base: configOf('shop', { kind: 'directory', root: '.variance/baselines' }) })).toBe('none');
    expect(await asked({ base: configOf('till', CARRIED) })).toBe('none');
    // The cache tells entries apart by path too, so a moved store is a miss over an entry that is still there.
    expect(await asked({ base: configOf('shop', { ...CARRIED, root: '.variance/before' }) })).toBe('none');
  });

  it('are unknown when the base commit or its config cannot be read', async () => {
    expect(await asked({ base: configOf('shop', CARRIED), sha: 'f'.repeat(40) })).toBe('unknown');
    expect(await asked({ base: '{' })).toBe('unknown');
  });

  it('are told apart the same way in a container job, whose checkout git refuses', async () => {
    const base = configOf('shop', CARRIED);

    expect(await asked({ base, refused: true })).toBe('gone');
    expect(await asked({ refused: true })).toBe('none');
    expect(await asked({ base, refused: true, sha: 'f'.repeat(40) })).toBe('unknown');
  });

  it('are asked about under the git settings the job already gave its steps', async () => {
    const base = configOf('shop', CARRIED);

    expect(await asked({ base, jobSettings: true })).toBe('gone');
    expect(await asked({ base, jobSettings: true, refused: true })).toBe('gone');
  });

  it('are still there when the run opened a store that held some, so a pull request may rename every subject', async () => {
    const base = configOf('shop', CARRIED);

    expect(await asked({ base, empty: [false] })).toBe('none');
    expect(await asked({ base, empty: [true, true] })).toBe('gone');
    expect(await asked({ base, empty: [false, false] })).toBe('none');
    // One shard the cache missed compared nothing, whatever the others restored.
    expect(await asked({ base, empty: [true, false] })).toBe('gone');
  });

  it('are unknown when the CLI or the store cannot say what the store held', async () => {
    expect(await asked({ base: configOf('shop', CARRIED), empty: [undefined] })).toBe('unknown');
    expect(await asked({ empty: [undefined] })).toBe('none');
  });

  it('are unknown on a base nobody may have recorded, as under a pull request stacked on the one that adds variance', async () => {
    expect(await asked({ base: configOf('shop', CARRIED), mainline: 'trunk' })).toBe('unknown');
  });

  it('are asked about only on a pull request that restored none and accepted nothing', async () => {
    const asks = conditionOf(STEP);

    expect(asks).toContain("github.base_ref != ''");
    expect(asks).toContain("steps.carry.outputs.baselines-key != ''");
    expect(asks).toContain("steps.restored.outputs.cache-matched-key == ''");
    expect(asks).toContain("steps.promote.outcome != 'success'");
    expect(asks).toContain("steps.run.outputs.exit-code == '0'");
    expect(await readFile(ACTION, 'utf8')).toContain('BASELINES: ${{ steps.gone.outputs.baselines }}');
    expect(await readFile(ACTION, 'utf8')).toMatch(/- id: restored\n\s+if: .*\n\s+name: restore the newest accepted baselines/u);
  });
});

describe('the verdict over a run that compared nothing', () => {
  it('fails, and names the branch and the way back', async () => {
    const { baselines = '', lost } = await answered({ base: configOf('shop', CARRIED) });
    const { status, out } = await verdict(baselines, 'false', '0', lost);

    expect(status).toBe(1);
    expect(out).toContain('::error::variance had nothing to compare with');
    expect(out).toContain('run the workflow on main with accept, then re-run this check');
    expect(out).not.toContain('nothing needs review');
  });

  it('warns and passes when it cannot tell, or when the check only reports', async () => {
    for (const { status, out } of [await verdict('unknown'), await verdict('gone', 'true')]) {
      expect(status).toBe(0);
      expect(out).toContain('::warning::variance ');
      expect(out).not.toContain('nothing needs review');
    }
  });

  it('leaves every other run as it was', async () => {
    for (const baselines of ['', 'none']) expect(await verdict(baselines)).toEqual({ status: 0, out: 'nothing needs review.\n' });
    expect((await verdict('gone', 'false', '1')).out).toContain('changes that need review');
  });
});
