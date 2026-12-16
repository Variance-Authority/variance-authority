import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { ACTION, conditionOf, ROOT, runBlock } from './variance-action-steps.ts';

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

const git = (cwd: string, ...args: string[]): string =>
  execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t.test', ...args], { cwd, encoding: 'utf8', stdio: 'pipe' }).trim();

interface Asked {
  /** The config at the base commit; absent, the pull request adds it. */
  readonly base?: string;
  /** The base commit's address, when it is not the real one. */
  readonly sha?: string;
  /** The reports a merge of shards was given. */
  readonly reports?: readonly object[];
}

/** What the step prints to `$GITHUB_OUTPUT` as `baselines`, on a shallow clone of the pull request. */
async function asked({ base, sha, reports = [] }: Asked): Promise<string | undefined> {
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

  const paths = reports.map((_, index) => join(at, `run-${index}.json`));
  await Promise.all(reports.map((report, index) => writeFile(paths[index]!, JSON.stringify(report))));
  const output = join(at, 'output');
  await writeFile(output, '');
  execFileSync('/bin/bash', ['-c', await runBlock(STEP)], {
    cwd: clone,
    env: {
      ...process.env,
      VARIANCE_COMMAND: `node ${join(ROOT, 'packages/cli/dist/bin.js')}`,
      VARIANCE_CONFIG: CONFIG,
      VARIANCE_BASE: sha ?? started,
      VARIANCE_KEY: 'variance-shop-baselines:main:abc',
      VARIANCE_REPORTS: paths.join('\n'),
      GITHUB_EVENT_NAME: 'pull_request',
      GITHUB_BASE_REF: 'main',
      GITHUB_REF: 'refs/pull/7/merge',
      GITHUB_SHA: 'abc',
      GITHUB_OUTPUT: output,
    },
    encoding: 'utf8',
    stdio: 'pipe',
  });
  expect(git(clone, 'status', '--porcelain')).toBe('');
  return /^baselines=(.*)$/mu.exec(await readFile(output, 'utf8'))?.[1];
}

/** What the verdict step exits with and prints, for a run that exited `code`. */
async function verdict(baselines: string, exitZeroOnChanges = 'false', code = '0'): Promise<{ status: number; out: string }> {
  try {
    const out = execFileSync('/bin/bash', ['-c', await runBlock('verdict')], {
      env: { ...process.env, CODE: code, KEPT: 'false', EXIT_ZERO_ON_CHANGES: exitZeroOnChanges, BASELINES: baselines, BASE_REF: 'main' },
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

  it('were never there when the pull request adds the config, the carry or the project', async () => {
    expect(await asked({})).toBe('none');
    expect(await asked({ base: configOf('shop', { kind: 'directory', root: '.variance/baselines' }) })).toBe('none');
    expect(await asked({ base: configOf('till', CARRIED) })).toBe('none');
  });

  it('are unknown when the base commit or its config cannot be read', async () => {
    expect(await asked({ base: configOf('shop', CARRIED), sha: 'f'.repeat(40) })).toBe('unknown');
    expect(await asked({ base: '{' })).toBe('unknown');
  });

  it('are gone for a merge only when no shard compared or skipped a subject', async () => {
    const base = configOf('shop', CARRIED);
    const fresh = { observations: [{ subject: 'a', verdict: 'new' }], notObserved: [{ subject: 'b', kind: 'excluded' }] };

    expect(await asked({ base, reports: [fresh, fresh] })).toBe('gone');
    expect(await asked({ base, reports: [fresh, { observations: [{ subject: 'b', verdict: 'unchanged' }] }] })).toBe('none');
    expect(await asked({ base, reports: [fresh, { observations: [], notObserved: [{ subject: 'b', kind: 'unreached' }] }] })).toBe('none');
  });

  it('are asked about only on a pull request that restored none and accepted nothing', async () => {
    const asks = await conditionOf(STEP);

    expect(asks).toContain("github.base_ref != ''");
    expect(asks).toContain("steps.carry.outputs.baselines-key != ''");
    expect(asks).toContain("steps.restored.outputs.cache-matched-key == ''");
    expect(asks).toContain("steps.promote.outcome != 'success'");
    expect(asks).toContain("steps.run.outputs.exit-code == '0'");
    expect(await readFile(ACTION, 'utf8')).toMatch(/- id: restored\n\s+if: .*\n\s+name: restore the newest accepted baselines/u);
  });
});

describe('the verdict over a run that compared nothing', () => {
  it('fails, and names the branch and the way back', async () => {
    const { status, out } = await verdict('gone');

    expect(status).toBe(1);
    expect(out).toContain('::error::variance compared nothing');
    expect(out).toContain('run the workflow on main with accept, then re-run this check');
    expect(out).not.toContain('nothing needs review');
  });

  it('warns and passes when it cannot tell, or when the check only reports', async () => {
    for (const { status, out } of [await verdict('unknown'), await verdict('gone', 'true')]) {
      expect(status).toBe(0);
      expect(out).toContain('::warning::variance compared nothing');
      expect(out).not.toContain('nothing needs review');
    }
  });

  it('leaves every other run as it was', async () => {
    for (const baselines of ['', 'none']) expect(await verdict(baselines)).toEqual({ status: 0, out: 'nothing needs review.\n' });
    expect((await verdict('gone', 'false', '1')).out).toContain('changes that need review');
  });
});
