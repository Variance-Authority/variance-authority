import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ACTION, actionAt, runScript } from './variance-action-steps.ts';

/**
 * A job that merges the shards' reports restores no baselines and renders
 * nothing, so an accept there would take every subject as new. The action's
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

/** The first step, over these inputs and the action's defaults for the rest. */
async function first(given: Readonly<Record<string, string>>) {
  const { inputs, runs } = actionAt(ACTION);
  const [step] = runs.steps;
  // A condition would be a second place the refusal could be lost, and nothing here evaluates one.
  expect(step!.if).toBeUndefined();
  const env = Object.fromEntries(
    Object.entries(step!.env ?? {}).map(([name, value]) => {
      const [, input, compared] = /^\$\{\{ inputs\.([\w-]+)( == 'true')? \}\}$/u.exec(value) ?? [];
      if (input === undefined || inputs[input] === undefined) throw new Error(`${name} reads ${value}, which is no input`);
      const held = given[input] ?? inputs[input].default ?? '';
      // GitHub compares two strings without regard to case.
      return [name, compared === undefined ? held : String(held.toLowerCase() === 'true')];
    }),
  );
  return runScript(step!.run!, { cwd: at, env: { PATH: process.env['PATH'], ...env } });
}

const reports = 'shards/*/report.json';

describe('a job that merges shard reports', () => {
  it.each(['accept', 'tick-to-accept'])('is refused when it is also told to accept, naming `%s`', async (input) => {
    const { status, printed } = await first({ reports, [input]: 'true' });

    expect(status).toBe(1);
    expect(printed).toMatch(new RegExp(`^::error::\`${input}\` cannot be used beside \`reports\``, 'mu'));
  });

  it('is refused for `True`, which the steps that accept read as on', async () => {
    expect((await first({ reports, accept: 'True', 'tick-to-accept': 'TRUE' })).status).toBe(1);
  });

  it('is told of both inputs at once', async () => {
    const { printed } = await first({ reports, accept: 'true', 'tick-to-accept': 'true' });

    expect(printed.match(/^::error::/gmu)).toHaveLength(2);
  });

  it.each([{ reports }, { accept: 'true' }, { 'tick-to-accept': 'true' }, {}])('goes on with %o', async (given) => {
    expect(await first(given)).toEqual({ status: 0, printed: '' });
  });
});

it('refuses the removed `image-ref`, naming what replaces it', async () => {
  const { status, printed } = await first({ 'image-ref': 'refs/variance/shop' });

  expect(status).toBe(1);
  expect(printed).toContain('::error::image-ref is removed: set image-ref-prefix');
});
