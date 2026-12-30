import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { commentMarker } from '@variance-authority/cli';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { closeGithubs, github, type Pull } from './github-comments.fake.ts';
import { ACTION, actionAt, conditionOf, ROOT, runBlock, runScript, stepOf, WORKSPACE } from './variance-action-steps.ts';

/**
 * What the pull request says after a run that did not happen, and after a tick
 * that accepted.
 *
 * The action's run step is driven with a run that exits as the case says, then
 * its comment steps in order, each only when its `if:` holds for the job so far,
 * with the built CLI and against a local GitHub that keeps the comments in memory.
 */

/** How far the job got before the comment. */
interface Job {
  /** The code `variance run` exits with, or `undefined` when the job never reached the run step. */
  readonly run?: number;
  /** Whether a step before the comment failed the job, so a step with no status function is skipped. */
  readonly failed?: boolean;
  /** The flag a CLI older than the action refuses. */
  readonly refuses?: '--did-not-run' | '--by';
  /** Who ticked the box, when this job is the rerun a tick started. */
  readonly tickedBy?: string;
}

/** Whether GitHub's `==` holds: two types are compared as numbers, so an output no step wrote equals `'0'`. */
function same(left: unknown, right: unknown): boolean {
  if (typeof left === 'string' && typeof right === 'string') return left.toLowerCase() === right.toLowerCase();
  return Number(left) === Number(right);
}

const MARKER = commentMarker('shop');
const CHECK_RUN = '4242';
const JOB = `https://github.test/o/r/actions/runs/99/job/${CHECK_RUN}`;
/** A PNG of one black pixel. */
const PIXEL = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGNgYGAAAAAEAAH2FzhVAAAAAElFTkSuQmCC';
const BOX = '- [ ] accept every change';

let at = '';
let pull: Pull;

beforeEach(async () => {
  at = await mkdtemp(join(tmpdir(), 'variance-action-did-not-run-'));
  pull = await github();
  await writeFile(
    join(at, 'variance.config.json'),
    JSON.stringify({
      project: 'shop',
      profile: 'chromium',
      viewport: { width: 1280, height: 800 },
      retention: 'ephemeral',
      subjects: { kind: 'list', ids: ['cart/empty'], collector: './collector.mjs' },
      fonts: [],
      report: './report.json',
    }),
  );
});

afterEach(async () => {
  await closeGithubs();
  await rm(at, { recursive: true, force: true });
});

/** Runs the action's run step, when the job reached it, and the steps that render and post the comment. */
async function comment(job: Job): Promise<string> {
  const action = actionAt(ACTION);
  const { steps } = action.runs;
  const command = join(at, 'variance');
  const refused = job.refuses === undefined ? '' : `[[ "$1" != comment || " $* " != *" ${job.refuses} "* ]] || exit 2\n`;
  await writeFile(command, `#!/bin/bash\n[ "$1" != run ] || exit ${job.run ?? 0}\n${refused}exec node "${join(ROOT, 'packages/cli/dist/bin.js')}" "$@"\n`, { mode: 0o755 });
  await writeFile(join(at, 'event.json'), JSON.stringify({ pull_request: { number: 7 } }));

  const outputs: Record<string, Record<string, string>> = {
    tick: { box: BOX, ...(job.tickedBy === undefined ? {} : { accept: 'true', by: job.tickedBy }) },
  };
  const inputs: Record<string, string> = { comment: 'true', command, config: 'variance.config.json', 'github-token': 'token' };
  /** One name in a GitHub expression, `null` for an output no step wrote. GitHub reads an undeclared name as `null` too, which would hide a typo here. */
  const read = (path: string): string | null => {
    const [context, name = '', kind, output = ''] = path.split('.');
    if (path === 'job.check_run_id') return CHECK_RUN;
    if (context === 'inputs' && action.inputs[name] !== undefined) return inputs[name] ?? action.inputs[name].default ?? '';
    if (context === 'steps' && steps.some((step) => step.id === name)) {
      if (kind === 'outputs') return outputs[name]?.[output] ?? null;
      if (kind === 'outcome') return outputs[name] === undefined ? 'skipped' : 'success';
    }
    throw new Error(`the action reads ${path}, which it does not declare`);
  };
  const evaluate = (text: string): unknown => {
    const value = String.raw`("(?:[^"\\]|\\.)*"|'[^']*'|null)`;
    const js = text
      .replace(/^\$\{\{|\}\}$/gu, '')
      .replace(/\b(?:inputs|steps|github|job)\.[\w.-]+/gu, (path) => JSON.stringify(read(path)))
      .replace(new RegExp(String.raw`${value}\s*([=!])=\s*${value}`, 'gu'), (_, left, sign, right) => `${sign === '!' ? '!' : ''}same(${left}, ${right})`);
    return new Function('same', 'cancelled', 'success', `return ${js}`)(same, () => false, () => !failed);
  };

  let printed = '';
  let failed = job.failed === true;
  for (const id of ['promote', ...(job.run === undefined ? [] : ['run']), 'render', 'post']) {
    const step = stepOf(id);
    // What the accept left is what the gate's run compares against.
    if (id === 'run' && job.tickedBy !== undefined) await reported('unchanged');
    if (id !== 'run') {
      const condition = step.if ?? 'success()';
      if (failed && !/(?:success|cancelled|always|failure)\(\)/u.test(condition)) continue;
      if (evaluate(condition) !== true) continue;
    }
    const env = Object.fromEntries(
      Object.entries(step.env ?? {}).map(([name, value]) => [name, value.startsWith('${{') ? String(evaluate(value) ?? '') : value]),
    );
    const output = join(at, 'output');
    await writeFile(output, '');
    const ran = await runScript(runBlock(id), {
      cwd: at,
      env: {
        PATH: process.env['PATH'],
        ...env,
        GITHUB_API_URL: pull.url,
        GITHUB_EVENT_PATH: join(at, 'event.json'),
        GITHUB_OUTPUT: output,
        GITHUB_REPOSITORY: 'o/r',
        GITHUB_RUN_ID: '99',
        GITHUB_SERVER_URL: 'https://github.test',
        GITHUB_WORKSPACE: WORKSPACE,
        RUNNER_TEMP: at,
      },
    });
    printed += ran.printed;
    if (ran.status !== 0) failed = true;
    const lines = (await readFile(output, 'utf8')).split('\n').filter((line) => line.includes('='));
    outputs[id] = Object.fromEntries(lines.map((line) => [line.slice(0, line.indexOf('=')), line.slice(line.indexOf('=') + 1)]));
  }
  return printed;
}

/** The report a run that happened leaves, holding one subject with this verdict. */
async function reported(verdict: 'changed' | 'unchanged'): Promise<void> {
  await writeFile(
    join(at, 'report.json'),
    JSON.stringify({
      runVersion: 1,
      at: '2026-08-01T10:00:00.000Z',
      run: { id: '99', commit: 'c0ffee' },
      identity: { renderer: 'playwright-chromium', engine: 'chromium@131', platform: 'linux/x64', deviceScaleFactor: 1, fonts: [] },
      retention: 'ephemeral',
      observations: [{ subject: 'cart/empty', verdict, because: verdict === 'changed' ? '12 pixel(s) differ' : 'identical', regions: [], images: { after: 'after.png' } }],
      notObserved: [],
    }),
  );
}

describe('a run that did not happen', () => {
  it('leaves one comment that says so and links the job, with nothing to accept', async () => {
    await comment({ run: 2 });

    expect(pull.comments).toHaveLength(1);
    expect(pull.comments[0]?.body).toContain(MARKER);
    expect(pull.comments[0]?.body).toContain('the run did not happen');
    expect(pull.comments[0]?.body).toContain(JOB);
    expect(pull.comments[0]?.body).not.toContain('- [ ]');
  });

  it('replaces what an earlier run said, and the next run replaces it', async () => {
    await reported('changed');
    await comment({ run: 1 });
    expect(pull.comments[0]?.body).toContain(BOX);

    await comment({ run: 2 });
    expect(pull.comments).toHaveLength(1);
    expect(pull.comments[0]?.body).toContain('the run did not happen');
    expect(pull.comments[0]?.body).not.toContain(BOX);

    await comment({ run: 1 });
    expect(pull.comments).toHaveLength(1);
    expect(pull.comments[0]?.body).toContain('need review');
    expect(pull.comments[0]?.body).not.toContain('the run did not happen');

    await comment({ run: 2 });
    await reported('unchanged');
    await comment({ run: 0 });
    expect(pull.comments).toHaveLength(1);
    expect(pull.comments[0]?.body).toContain('nothing to review');
    expect(pull.comments[0]?.body).not.toContain('the run did not happen');
  });

  it.each([
    ['an earlier step stopped the job, so the run left no code', { failed: true }],
    ['the run crashed with a code that is not a verdict', { run: 137 }],
  ])('says so when %s', async (_, job) => {
    await comment(job);

    expect(pull.comments).toHaveLength(1);
    expect(pull.comments[0]?.body).toContain('the run did not happen');
  });

  it('leaves the comment alone when the run gave a verdict and a later step failed', async () => {
    await reported('changed');
    await comment({ run: 1, failed: true });

    expect(pull.comments).toEqual([]);
  });

  it('leaves the comment alone when the docket of a run that happened could not be rendered', async () => {
    await reported('changed');
    await comment({ run: 1 });
    const [{ body }] = pull.comments as [{ body: string }];

    await rm(join(at, 'report.json'));
    // The same job used the action for another suite first, and its docket is still in the runner's folder.
    await writeFile(join(at, 'variance-comment.md'), 'the docket of another suite');
    await comment({ run: 1 });

    expect(pull.comments.map((one) => one.body)).toEqual([body]);
  });

  it('warns and posts nothing on a CLI older than the action, which v1 moves ahead of', async () => {
    const printed = await comment({ run: 2, refuses: '--did-not-run' });

    expect(printed).toContain('::warning::');
    expect(pull.comments).toEqual([]);
  });

  it.each(['write the report page', 'publish the suite index and the subject costs', 'commit regenerated baselines'])(
    'has nothing for the step "%s" to act on, after a crash as after a 2',
    (step) => {
      expect(conditionOf(step)).toMatch(/ && steps\.run\.outputs\.happened == 'true' \}\}$/u);
    },
  );
});

describe('a tick that accepted', () => {
  /** The docket a reviewer ticks, and the image the rerun proposes in its place. */
  async function ticked(proposes: 'changed' | 'unchanged', job: Job): Promise<string> {
    await reported('changed');
    await comment({ run: 1 });
    await reported(proposes);
    // What another use of the action accepted earlier in the same job.
    await writeFile(join(at, 'variance-accepted.txt'), 'accept baselines');
    await writeFile(join(at, 'after.png'), Buffer.from(PIXEL, 'base64'));
    await writeFile(join(at, 'after.json'), JSON.stringify({ identity: {}, documentDigest: 'd' }));
    return comment(job);
  }

  it('leaves the name of who accepted in the comment', async () => {
    await ticked('changed', { run: 0, tickedBy: 'ana' });

    expect(pull.comments).toHaveLength(1);
    expect(pull.comments[0]?.body).toContain('nothing to review');
    expect(pull.comments[0]?.body).toContain('Accepted by `ana`');
  });

  it('names nobody when the rerun proposed nothing, so nothing was accepted', async () => {
    const printed = await ticked('unchanged', { run: 0, tickedBy: 'ana' });

    expect(printed).toContain('accepted 0 subject(s)');
    expect(pull.comments[0]?.body).toContain('nothing to review');
    expect(pull.comments[0]?.body).not.toContain('ana');
  });

  it('clears the docket without the name on a CLI older than the action', async () => {
    const printed = await ticked('changed', { run: 0, tickedBy: 'ana', refuses: '--by' });

    expect(printed).not.toContain('::warning::');
    expect(pull.comments[0]?.body).toContain('A later run found nothing to review');
    expect(pull.comments[0]?.body).not.toContain('ana');
  });
});
