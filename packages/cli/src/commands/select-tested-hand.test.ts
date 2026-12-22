import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { changeHops } from '@variance-authority/sense/selection-run';
import { kept, shardOf } from '@variance-authority/sense/suites';
import { recordDigestAt } from '@variance-authority/sense/coverage';
import { expect, it, vi } from 'vitest';
import { replaying } from '../../../../tools/tla-plan-replaying.js';
import cases from './__fixtures__/select-tested-hand.cases.json' with { type: 'json' };
import { indexOutput } from './index-command.js';
import { git } from './mainline-fixture.js';
import { selectSuite } from './select-command.js';
import { DEV, TOTAL, queued, scratch } from './select-tested.fixture.js';
import { shardsOutput } from './shards-command.js';
import { suiteTimes } from './suite-times.js';

/** @spec TLA+ ../../../../tools/tla-test-plans/evidence/QueueHandoff.tla */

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
  differentCoordinate: '' | 'head' | 'suite' | 'base' | 'tested';
};

function paths(kinds: readonly FileKind[]): string[] {
  return kinds.map((kind) => testFiles[kind]).sort();
}

it.each(cases as readonly Plan[])('places the merge queue plan for $scenario', async (exported) => {
  const plan = replaying(exported);
  const queue = await queued(home(), {
    start: { [testFiles.extra]: "it('runs the unrecorded file', () => {});\n" },
    base: { 'src/total.ts': TOTAL.replace('0.9', '0.8') },
    prs: [{ 'src/other.ts': "import { total } from './total';\nexport function other(price: number): number {\n  return total(price) + 1;\n}\n" }],
    recordAt: 'fork',
  });
  const { base, tested: ranAt } = queue;
  const head = await git(queue.dir, 'rev-parse', 'HEAD');
  const missingObjects = join(home(), 'missing-objects');
  await mkdir(missingObjects);
  const objectDirectory = process.env.GIT_OBJECT_DIRECTORY;
  const loseTestedObject = async () => {
    vi.stubEnv('GIT_OBJECT_DIRECTORY', missingObjects);
    expect(await git(queue.dir, 'rev-parse', '--verify', 'HEAD')).toBe(head);
    await expect(git(queue.dir, 'rev-parse', '--verify', `${ranAt}^{commit}`)).rejects.toThrow();
  };
  await indexOutput({ cwd: queue.dir });
  const collected = join(home(), 'collected.txt');
  await writeFile(collected, files.join('\n') + '\n');

  const atDistance = { from: 0, to: 2 };
  const hand = join(home(), 'reading.json');
  const times = await suiteTimes({ root: queue.dir });
  expect(times).not.toHaveProperty('unread');
  if (!plan.plannerReads) await loseTestedObject();
  const priced = JSON.parse(await shardsOutput({
    cwd: queue.dir, since: base, ranAt, atDistance, hand, collected,
    budget: 90_000, workers: 1, max: 2, format: 'json',
  }));
  expect(priced).toMatchObject({ files: plan.admitted.length, matrix: ['1/2', '2/2'] });

  if (!plan.plannerReads) vi.stubEnv('GIT_OBJECT_DIRECTORY', objectDirectory);
  const read = {
    root: queue.dir, since: base, ranAt, suite: 'unit',
    atDistance: { ...atDistance, by: 'environment' as const }, beneath: true,
  };
  const take = async (index: number, asked: Partial<Parameters<typeof selectSuite>[0]> = {}) => {
    const selection = await selectSuite({ ...read, reading: hand, ...asked });
    expect(selection.read).toBe(recordDigestAt(priced.recording));
    const admitted = kept(selection, files);
    expect(admitted).toEqual(paths(plan.admitted));
    return shardOf(admitted, { index, count: priced.matrix.length }, times).take.map((at) => admitted[at]);
  };

  expect(await take(1)).toEqual(paths(plan.first));
  if (!plan.secondReads) await loseTestedObject();
  if (plan.differentCoordinate === 'head') {
    await git(queue.dir, ...DEV, 'commit', '--quiet', '--allow-empty', '-m', 'another checkout');
  }
  const absent = join(home(), 'missing-reading.json');
  let refusal: string | undefined;
  const second = await take(2, {
    ...(plan.differentCoordinate === 'suite' ? { suite: 'another' } : {}),
    ...(plan.differentCoordinate === 'base' ? { since: queue.fork } : {}),
    ...(plan.differentCoordinate === 'tested' ? { ranAt: queue.fork } : {}),
    ...(plan.secondHasReading ? {} : { reading: absent }),
  }).catch((error: Error) => {
    refusal = error.message;
    return [];
  });
  if (plan.differentCoordinate !== '') expect(refusal).toMatch(new RegExp(`different ${plan.differentCoordinate}`, 'i'));
  else if (!plan.secondHasReading) expect(refusal).toContain(absent);
  else expect(refusal).toBeUndefined();
  expect(second).toEqual(paths(plan.second));
  if (plan.scenario === 'healthy') {
    const artifact = JSON.parse(await readFile(hand, 'utf8'));
    expect(artifact).toMatchObject({
      queue: { identity: { head, suite: 'unit', base, tested: ranAt }, reading: { skip: [testFiles.total] } },
    });
    expect(artifact).not.toHaveProperty('input');
    const hops = await changeHops(queue.dir, times, queue.dir, hand);
    if (typeof hops !== 'function') throw new Error(hops.unread);
    expect(hops(testFiles.other)).toBeTypeOf('number');
    const implicit = { root: queue.dir, since: base, ranAt, atDistance };
    const fromRecord = join(home(), 'from-record.json');
    const written = await selectSuite({ ...implicit, record: priced.recording, hand: fromRecord });
    const handed = await selectSuite({ ...implicit, reading: fromRecord });
    expect(handed.reading).toEqual(written.reading);
    expect(handed.read).toBe(written.read);
    await expect(selectSuite({ ...read, atDistance: { from: 0, to: 3 }, reading: hand })).rejects.toThrow('the single distance leg the planner priced');
    await expect(selectSuite({ ...read, reading: hand, budget: 1, collected: files }))
      .rejects.toThrow('cannot use a local test budget');
    await expect(selectSuite({ ...read, hand: join(home(), 'budgeted-reading.json'), budget: 1, collected: files }))
      .rejects.toThrow('cannot use a local test budget');
  }
});
