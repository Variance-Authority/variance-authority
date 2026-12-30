import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ACTION, actionAt, envOf, expressions, runScript } from './variance-action-steps.ts';

/**
 * A job that merges the shards' reports restores no baselines, renders nothing
 * and writes no run report, so an accept there would take every subject as new,
 * or promote the report of an older run. The action's
 * first step is run as a runner runs it, before any step can restore, render or
 * keep anything.
 */

let at = '';
beforeEach(async () => {
  at = await mkdtemp(join(tmpdir(), 'variance-action-refuses-'));
});
afterEach(async () => {
  await rm(at, { recursive: true, force: true });
});

/** The first step, over these inputs and the action's defaults for the rest. A step whose `if:` does not hold does nothing. */
async function first(inputs: Readonly<Record<string, string>>) {
  const step = actionAt(ACTION).runs.steps[0]!;
  const evaluate = expressions({ inputs });
  if (step.if !== undefined && evaluate(step.if) !== true) return { status: 0, printed: '' };
  return runScript(step.run!, { cwd: at, env: { PATH: process.env['PATH'], ...envOf(step, evaluate) } });
}

const reports = 'shards/*/report.json';

describe('a job that merges shard reports', () => {
  it.each(['accept', 'tick-to-accept', 'commit-baselines'])('is refused when it is also told to accept, naming `%s`', async (input) => {
    const { status, printed } = await first({ reports, [input]: 'true' });

    expect(status).toBe(1);
    expect(printed).toMatch(new RegExp(`^::error::\`${input}\` cannot be used beside \`reports\``, 'mu'));
  });

  it('is refused for `True`, which the steps that accept read as on', async () => {
    expect((await first({ reports, accept: 'True', 'tick-to-accept': 'TRUE' })).status).toBe(1);
    expect((await first({ reports, 'commit-baselines': 'True' })).status).toBe(1);
  });

  it('is told of every such input at once', async () => {
    const { printed } = await first({ reports, accept: 'true', 'tick-to-accept': 'true', 'commit-baselines': 'true' });

    expect(printed.match(/^::error::/gmu)).toHaveLength(3);
  });

  it.each([{ reports }, { accept: 'true' }, { 'tick-to-accept': 'true' }, { 'commit-baselines': 'true' }, {}])('goes on with %o', async (given) => {
    expect(await first(given)).toEqual({ status: 0, printed: '' });
  });
});

it('refuses the removed `image-ref`, naming what replaces it', async () => {
  const { status, printed } = await first({ 'image-ref': 'refs/variance/shop' });

  expect(status).toBe(1);
  expect(printed).toContain('::error::image-ref is removed: set image-ref-prefix');
});
