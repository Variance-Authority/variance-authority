import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { kept, recordDigestAt, shardOf } from '@variance-authority/sense/test-selection';
import { expect, it } from 'vitest';
import cases from './__fixtures__/select-tested-hand.cases.json' with { type: 'json' };
import { indexOutput } from './index-command.js';
import { git } from './mainline-fixture.js';
import { selectSuite } from './select-command.js';
import { TOTAL, queued, scratch } from './select-tested.fixture.js';
import { shardsOutput } from './shards-command.js';
import { suiteTimes } from './suite-times.js';

/** @spec TLA+ ./__fixtures__/QueueHandoff.tla */

const home = scratch();
const testFiles = {
  extra: 'test/unrecorded.test.ts',
  other: 'test/other.test.ts',
  total: 'test/total.test.ts',
} as const;
const files = Object.values(testFiles).sort();

type FileKind = keyof typeof testFiles;
type Plan = {
  scenario: string;
  admitted: FileKind[];
  first: FileKind[];
  second: FileKind[];
  plannerReads: boolean;
  secondReads: boolean;
  secondHasReading: boolean;
};

function paths(kinds: readonly FileKind[]): string[] {
  return kinds.map((kind) => testFiles[kind]).sort();
}

it.each(cases as readonly Plan[])('places the merge queue plan for $scenario', async (plan) => {
  const queue = await queued(home(), {
    start: { [testFiles.extra]: "it('runs the unrecorded file', () => {});\n" },
    base: { 'src/total.ts': TOTAL.replace('0.9', '0.8') },
    prs: [{ 'src/other.ts': "import { total } from './total';\nexport function other(price: number): number {\n  return total(price) + 1;\n}\n" }],
    recordAt: 'fork',
  });
  const ranAt = 'refs/heads/checked';
  if (plan.plannerReads) await git(queue.dir, 'update-ref', ranAt, queue.tested);
  await indexOutput({ cwd: queue.dir });
  const collected = join(home(), 'collected.txt');
  await writeFile(collected, files.join('\n') + '\n');

  const atDistance = { from: 0, to: 2 };
  const hand = join(home(), 'reading.json');
  const times = await suiteTimes({ root: queue.dir });
  expect(times).not.toHaveProperty('unread');
  const priced = JSON.parse(await shardsOutput({
    cwd: queue.dir, since: queue.base, ranAt, atDistance, hand, collected,
    budget: 90_000, workers: 1, max: 2, format: 'json',
  }));
  expect(priced).toMatchObject({ files: plan.admitted.length, matrix: ['1/2', '2/2'] });

  if (!plan.plannerReads) await git(queue.dir, 'update-ref', ranAt, queue.tested);
  const read = { root: queue.dir, atDistance: { ...atDistance, by: 'environment' as const }, beneath: true };
  const take = async (index: number) => {
    const selection = await selectSuite({ ...read, reading: hand });
    expect(selection.read).toBe(recordDigestAt(priced.recording));
    const admitted = kept(selection, files);
    expect(admitted).toEqual(paths(plan.admitted));
    return shardOf(admitted, { index, count: priced.matrix.length }, times).take.map((at) => admitted[at]);
  };

  expect(await take(1)).toEqual(paths(plan.first));
  if (!plan.secondReads) await git(queue.dir, 'update-ref', '-d', ranAt);
  if (plan.secondHasReading) {
    expect(await take(2)).toEqual(paths(plan.second));
  } else {
    const absent = join(home(), 'missing-reading.json');
    await expect(selectSuite({ ...read, reading: absent })).rejects.toThrow(absent);
  }
  if (plan.scenario === 'healthy') {
    await expect(selectSuite({ ...read, atDistance: { from: 0, to: 3 }, reading: hand })).rejects.toThrow('the single distance leg the planner priced');
  }
});
