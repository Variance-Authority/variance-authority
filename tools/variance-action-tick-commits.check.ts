import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { CANDIDATE, observation, reportOf } from '../packages/cli/src/commands/accept.fixture.js';
import { envOf, ROOT, runSteps, stepOf } from './variance-action-steps.ts';

/**
 * A tick over baselines kept in git commits what it accepted.
 *
 * The rerun a tick starts is driven through the action's own steps, each with
 * its `if:`, `env:` and script, against a bare `origin`. The accept, and what it
 * writes to the store, are the built CLI's; only `variance run` is a stand-in,
 * since it needs a browser. The two runs of the job render different bytes, as a
 * subject does that never renders the same way twice.
 */

const BIN = join(ROOT, 'packages/cli/dist/bin.js');
const STORED = 'the image the branch holds';
const [FIRST, GATE] = ['the first run', 'the gate'].map((run) => ({ ...CANDIDATE, documentDigest: `sha256-${run}` }));

/** The pull request's run as GitHub names it, which `carry` keys the cache by. */
const HOST = {
  GITHUB_ACTIONS: 'true', GITHUB_EVENT_NAME: 'pull_request', GITHUB_REF: 'refs/pull/7/merge', GITHUB_REF_NAME: '7/merge',
  GITHUB_HEAD_REF: 'feature', GITHUB_BASE_REF: 'main', GITHUB_RUN_ID: '77',
};

const git = (cwd: string, ...args: string[]) =>
  execFileSync('git', ['-C', cwd, '-c', 'user.name=person', '-c', 'user.email=person@example.com', ...args], { encoding: 'utf8', stdio: 'pipe' }).trim();

interface Job {
  /** Who ticked the box, or `undefined` when nobody did. */
  readonly tickedBy?: string;
  /** What the config says of its store, beside where it is. */
  readonly store?: Readonly<Record<string, string>>;
  /** What the first run finds. */
  readonly proposes?: 'changed' | 'unchanged';
  /** How the gate's run ends: 0 when nothing changed, 1 on a change, 2 when it could not run. */
  readonly gateExits?: 0 | 1 | 2;
  /** A step between the gate and the commit fails, as a refused comment does. */
  readonly commentFails?: boolean;
  /** `commit-baselines`, which accepts with no tick. */
  readonly commitBaselines?: boolean;
  /** A file a step before the action stages. */
  readonly stagedBefore?: string;
  /** What happens to the branch while the job runs. */
  readonly meanwhile?: () => Promise<void>;
}

describe('the rerun a tick starts, over baselines in the checkout', () => {
  let at = '';
  let origin = '';
  let workspace = '';
  let tip = '';

  beforeEach(async () => {
    at = await mkdtemp(join(tmpdir(), 'variance-action-tick-commits-'));
    origin = join(at, 'origin.git');
    workspace = join(at, 'workspace');
    execFileSync('git', ['init', '--quiet', '--bare', origin]);
    execFileSync('git', ['clone', '--quiet', origin, workspace], { stdio: 'pipe' });
    git(workspace, 'checkout', '--quiet', '-b', 'feature');
    git(workspace, 'commit', '--quiet', '--allow-empty', '-m', 'start');
  });
  afterEach(async () => { await rm(at, { recursive: true, force: true }); });

  /** Runs the job's steps, and answers what they printed, how the last one that ran ended, and whether the verdict may say it kept the accept. */
  async function rerun({ tickedBy, store = {}, proposes = 'changed', gateExits = 1, commentFails = false, commitBaselines = false, stagedBefore, meanwhile }: Job): Promise<{ readonly status: number; readonly printed: string; readonly kept: string; readonly gate: string }> {
    await writeFile(
      join(workspace, 'variance.config.json'),
      JSON.stringify({
        project: 'shop', profile: 'chromium', viewport: { width: 1280, height: 800 }, retention: 'durable', fonts: [],
        subjects: { kind: 'list', ids: ['fixture:a'], collector: './collector.mjs' },
        baselines: { kind: 'directory', root: 'baselines', ...store },
        report: './out/report.json',
      }),
    );
    await writeFile(join(workspace, '.gitignore'), 'out/\n');
    await mkdir(join(workspace, 'baselines'));
    await writeFile(join(workspace, 'baselines/held.json'), JSON.stringify(STORED));
    git(workspace, 'add', '-A');
    git(workspace, 'commit', '--quiet', '-m', 'app');
    git(workspace, 'push', '--quiet', 'origin', 'feature');
    tip = git(origin, 'rev-parse', 'feature');

    if (stagedBefore !== undefined) {
      await writeFile(join(workspace, stagedBefore), 'a file of the project');
      git(workspace, 'add', stagedBefore);
    }

    // Each run leaves its report and its image, the first run's and then the gate's.
    const command = join(at, 'variance');
    for (const [name, raster, verdict] of [['1', FIRST, proposes], ['2', GATE, 'changed']] as const) {
      const { bytes, ...sidecar } = raster!;
      await mkdir(join(at, name, 'images'), { recursive: true });
      await writeFile(join(at, name, 'images/a.png'), Buffer.from(bytes!, 'base64'));
      await writeFile(join(at, name, 'images/a.json'), JSON.stringify(sidecar));
      const report = reportOf([observation({ verdict, images: { after: 'images/a.png' } })]);
      const intent = tickedBy === undefined ? {} : { intent: `Move a button — accepted: ticked by @${tickedBy}` };
      await writeFile(join(at, name, 'report.json'), JSON.stringify({ ...report, ...intent, run: { id: '77', commit: tip } }));
    }
    await writeFile(
      command,
      `#!/bin/bash\n[ "$1" = run ] || exec node "${BIN}" "$@"\necho run >> "${at}/runs"\nrm -rf out && cp -R "${at}/$(grep -c run "${at}/runs")" out\n[ "$(grep -c run "${at}/runs")" = 1 ] && exit 1\nexit ${gateExits}\n`,
      { mode: 0o755 },
    );

    const inputs = { command, config: 'variance.config.json', 'tick-to-accept': 'true', 'commit-baselines': String(commitBaselines) };
    const outputs: Record<string, Record<string, string>> = {
      tick: tickedBy === undefined ? {} : { accept: 'true', by: tickedBy, intent: 'Move a button' },
    };
    const github: Readonly<Record<string, string>> = { event_name: 'pull_request', head_ref: 'feature', ref_name: '7/merge', ref_type: 'branch' };
    // When nothing is accepted the stand-in's first run is the gate's own.
    if (tickedBy === undefined && !commitBaselines) await writeFile(join(at, 'runs'), 'run\n');

    const { status, printed, evaluate } = await runSteps({
      ids: ['carry', 'branch', 'promote', 'run', 'commit regenerated baselines'],
      job: { inputs, github },
      outputs,
      cwd: workspace,
      env: { PATH: process.env['PATH'], HOME: at, RUNNER_TEMP: at, GITHUB_OUTPUT: join(at, 'output'), ...HOST, GITHUB_SHA: tip },
      before: async (id) => {
        if (id !== 'commit regenerated baselines') return;
        await meanwhile?.();
        if (commentFails) return 'failed';
      },
    });
    return { status, printed, gate: String(evaluate('${{ steps.run.outputs.exit-code }}')), kept: envOf(stepOf('verdict'), (text) => (text.includes('steps.') ? evaluate(text) : ''))['KEPT'] ?? '' };
  }

  const committed = () => git(origin, 'log', '--format=%an%n%B', `${tip}..feature`);
  const files = () => git(origin, 'diff', '--name-only', tip, 'feature').split('\n');
  const stillStaged = () => git(workspace, 'diff', '--cached', '--name-only');
  const sidecars = () =>
    git(origin, 'ls-tree', '-r', '--name-only', 'feature').split('\n')
      .filter((file) => file.endsWith('.json') && file.startsWith('baselines/'))
      .map((file) => git(origin, 'show', `feature:${file}`)).join('\n');

  it('commits the images it accepted to the head branch, naming who ticked', async () => {
    const { status, printed, kept } = await rerun({ tickedBy: 'ana' });

    expect(printed).not.toContain('::error::');
    expect(status).toBe(0);
    expect(committed()).toContain('github-actions[bot]\nchore(variance): regenerate baselines');
    expect(committed()).toContain('ticked by @ana');
    expect(sidecars()).toContain('sha256-the first run');
    // The gate compares against the accept. What it rendered, nobody accepted.
    expect(sidecars()).not.toContain('sha256-the gate');
    expect(kept).toBe('true');
  });

  it('commits what the first run found when commit-baselines asked, and says the accept was kept', async () => {
    const { status, printed, kept } = await rerun({ commitBaselines: true });

    expect(printed).not.toContain('::error::');
    expect(status).toBe(0);
    expect(sidecars()).toContain('sha256-the first run');
    expect(sidecars()).not.toContain('sha256-the gate');
    expect(committed()).toContain('Variance-Run:');
    // The gate is the second run: it compared against what the first one found and the accept kept.
    expect(await readFile(join(at, 'runs'), 'utf8')).toBe('run\nrun\n');
    expect(kept).toBe('true');
  });

  it.each([
    ['green when the accepted images render the same again', 0, 'true'],
    ['red, with the images pushed all the same, when they do not', 1, 'true'],
    ['red, with nothing pushed, when the comparison could not run', 2, 'false'],
  ] as const)('ends a commit-baselines run %s', async (_, gateExits, pushed) => {
    const { gate, kept } = await rerun({ commitBaselines: true, gateExits });

    expect(gate).toBe(String(gateExits));
    expect(kept).toBe(pushed);
    expect(String(git(origin, 'rev-parse', 'feature') !== tip)).toBe(pushed);
  });

  it('commits what it accepted when the comment could not be posted', async () => {
    await rerun({ tickedBy: 'ana', commentFails: true });

    expect(committed()).toContain('ticked by @ana');
  });

  it.each([
    ['an image', 'logo.png', { tickedBy: 'ana' }],
    ['a source file', 'a.ts', { tickedBy: 'ana' }],
    ['an image, with commit-baselines and no tick', 'logo.png', { commitBaselines: true }],
  ])('leaves out %s an earlier step staged outside the store, and leaves it staged', async (_, stagedBefore, job) => {
    const { status } = await rerun({ ...job, stagedBefore });

    expect(status).toBe(0);
    expect(files()).toEqual(['baselines/fixture-a-chromium.json', 'baselines/fixture-a-chromium.webp']);
    expect(stillStaged()).toBe(stagedBefore);
  });

  it('commits the line that tracks the images in git-lfs with them', async () => {
    await rerun({ tickedBy: 'ana', store: { kind: 'lfs' } });

    expect(files()).toEqual(['baselines/.gitattributes', 'baselines/fixture-a-chromium.json', 'baselines/fixture-a-chromium.webp']);
  });

  it('commits nothing when nobody ticked', async () => {
    const { kept } = await rerun({});

    expect(git(origin, 'rev-parse', 'feature')).toBe(tip);
    expect(kept).toBe('false');
  });

  it.each([
    ['a tick', { tickedBy: 'ana' }],
    ['commit-baselines', { commitBaselines: true }],
  ])('commits nothing, and does not fail, when %s asked and the first run proposed nothing', async (_, job) => {
    const { status, kept } = await rerun({ ...job, proposes: 'unchanged' });

    expect(status).toBe(0);
    expect(git(origin, 'rev-parse', 'feature')).toBe(tip);
    expect(kept).toBe('false');
  });

  it('commits nothing when the Actions cache keeps the baselines', async () => {
    await rerun({ tickedBy: 'ana', store: { carry: 'actions-cache' } });

    expect(git(origin, 'rev-parse', 'feature')).toBe(tip);
  });

  it('commits nothing, and fails, when the branch moved while the job ran', async () => {
    let pushed = '';
    const { status, kept } = await rerun({
      tickedBy: 'ana',
      meanwhile: async () => {
        const other = join(at, 'other');
        execFileSync('git', ['clone', '--quiet', '--branch', 'feature', origin, other], { stdio: 'pipe' });
        git(other, 'commit', '--quiet', '--allow-empty', '-m', 'a later push');
        git(other, 'push', '--quiet', 'origin', 'feature');
        pushed = git(other, 'rev-parse', 'HEAD');
        // A step of the project's own may fetch, and must not make the newer commit look seen.
        git(workspace, 'fetch', '--quiet', 'origin');
      },
    });

    expect(status).not.toBe(0);
    expect(git(origin, 'rev-parse', 'feature')).toBe(pushed);
    expect(kept).toBe('false');
  });

  it('commits nothing, and fails, when the branch was taken back while the job ran', async () => {
    const { status, kept } = await rerun({
      tickedBy: 'ana',
      // A push from here would be a fast-forward, and would bring the dropped commit back.
      meanwhile: async () => { git(origin, 'update-ref', 'refs/heads/feature', `${tip}~1`); },
    });

    expect(status).not.toBe(0);
    expect(git(origin, 'rev-parse', 'feature')).toBe(git(origin, 'rev-parse', `${tip}~1`));
    expect(kept).toBe('false');
  });
});
