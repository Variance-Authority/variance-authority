import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { sourceCut } from '../test-selection/coverage-rows.js';
import { canaryOf } from './canary.js';
import type { Cut } from './extreme.js';
import { EXTREME } from './extreme-policy.js';
import type { OptionedRun } from './serve-base.js';

const SOURCE = 'export function size(n) {\n  return n;\n}\n';
const blocks = sourceCut(SOURCE, 'size.js', 'presence')?.blocks ?? [];
const cut: Cut = { path: 'size.js', source: SOURCE, rows: [], rowsByBlock: new Map(), rowsByKey: new Map(), blocks: new Map(blocks.map((block) => [block.ordinal, block])) };
const planned = [{ row: { each: { region: { file: 'size.js' }, tests: new Map() } }, cut, block: blocks.find(({ kind }) => kind === 'function')! }];

/** What the canary says when its one run ends as `served` says, and the deadline that run was given. */
async function canaryEnding(served: OptionedRun | undefined): Promise<{ said: Awaited<ReturnType<typeof canaryOf>>; deadline: number | undefined }> {
  let deadline: number | undefined;
  const ran = async (_files: Readonly<Record<string, string>>, given: number) => {
    deadline = given;
    return { served, cache: await mkdtemp(join(tmpdir(), 'variance-canary-')) };
  };
  const said = await canaryOf(ran, '/checkout', 'size.test.js', planned, new Set(), EXTREME);
  return { said, deadline };
}

describe('the canary', () => {
  it('runs under the bound of a run nothing timed, and says nothing with no time when its command cannot start', async () => {
    expect(await canaryEnding(undefined)).toEqual({ said: { silence: 'the command could not be started' }, deadline: EXTREME.unbrokenDeadline });
  });

  it('says nothing with no time when its run is still going at that bound', async () => {
    expect(await canaryEnding({ exit: 1, unread: [], unsought: [], late: true })).toEqual({ said: { silence: 'its run was still going at the deadline' }, deadline: EXTREME.unbrokenDeadline });
  });

  it('says nothing, with how long its run took, when no process read its file', async () => {
    const { said } = await canaryEnding({ exit: 0, unread: ['size.js'], unsought: [], late: false });

    expect([said.silence, typeof said.took]).toEqual(['no process the command started read size.js', 'number']);
  });

  it('gives how long its run took when the run ended on its own', async () => {
    const { said } = await canaryEnding({ exit: 0, unread: [], unsought: [], late: false });

    expect([said.silence, typeof said.took]).toEqual([undefined, 'number']);
  });
});
