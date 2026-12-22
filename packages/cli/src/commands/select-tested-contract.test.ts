import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { codeUnitOrder } from '@variance-authority/core/segment';
import { expect, it } from 'vitest';
import { replaying } from '../../../../tools/tla-plan-replaying.js';
import cases from './__fixtures__/select-tested-contract.cases.json' with { type: 'json' };
import { indexOutput } from './index-command.js';
import { git } from './mainline-fixture.js';
import { selectSuite } from './select-command.js';
import { shardsOutput } from './shards-command.js';
import { DEV, OTHER, TOTAL, queued, scratch, written, type Files, type Queue } from './select-tested.fixture.js';

/** @spec TLA+ ../../../../tools/tla-test-plans/evidence/QueueReuse.tla */

const home = scratch();
const testFiles = {
  other: 'test/other.test.ts',
  total: 'test/total.test.ts',
} as const;
type FileKind = keyof typeof testFiles;

type Plan = {
  scenario: string;
  ordinary: FileKind[];
  skip: FileKind[];
  wholeTreeProof: boolean;
  shardFiles: number;
};

const changedOther = { 'src/other.ts': OTHER.replace('+ 1', '+ 2') };
const changedTotal = { 'src/total.ts': TOTAL.replace('0.9', '0.8') };
const defaultQueue: Queue = { base: changedTotal, prs: [changedOther], recordAt: 'fork' };
const rate = 'export const rate = 1;\n';
const ratedOther = "import { rate } from './rate';\nexport function other(price: number): number {\n  return price + rate;\n}\n";

const unrecordedTest = 'test/unrecorded.test.ts';
const fixtures: Record<string, { queue: Queue; onCurrentBase?: true; uncommitted?: Files }> = {
  'checked-tree': { queue: defaultQueue, onCurrentBase: true },
  'dirty-tree': { queue: defaultQueue, onCurrentBase: true, uncommitted: { 'src/other.ts': OTHER.replace('+ 1', '+ 3') } },
  disjoint: { queue: defaultQueue },
  'superseded-head': { queue: { ...defaultQueue, past: { 'src/other.ts': OTHER.replace('+ 1', '+ 3') } } },
  'two-prs': { queue: { ...defaultQueue, prs: [{ 'src/another.ts': rate }, changedOther] } },
  'unrecorded-file': {
    queue: { ...defaultQueue, start: { [unrecordedTest]: "it('runs the newly collected file', () => {});\n" } },
    onCurrentBase: true,
  },
  'historical-revert': {
    queue: {
      ...defaultQueue,
      start: { 'src/rate.ts': rate, 'src/other.ts': ratedOther },
      entered: { 'src/rate.ts': testFiles.other },
      reverted: { 'src/rate.ts': 'export const rate = 2;\n' },
      prs: [{ 'src/other.ts': ratedOther.replace('price + rate', 'price + rate + 1') }],
    },
  },
  'wrong-mainline': { queue: { ...defaultQueue, base: changedOther } },
};

function paths(kinds: readonly FileKind[]): string[] {
  return kinds.map((kind) => testFiles[kind]).sort(codeUnitOrder);
}

for (const exported of cases as readonly Plan[]) {
  const { scenario } = exported;
  it(`matches the generated merge queue case for ${scenario}`, async () => {
    const plan = replaying(exported);
    const fixture = fixtures[scenario];
    if (fixture === undefined) throw new Error(`No checkout is built for the exported scenario ${scenario}`);
    const checkout = await queued(home(), fixture.queue);
    let ranAt = checkout.tested;
    if (fixture.onCurrentBase) {
      // Have the queue merge the PR actually checked on this base. Its second
      // parent is the commit the planner would hand to --ran-at.
      await git(checkout.dir, 'checkout', '--quiet', '-b', 'checked-on-current-main', ranAt);
      await git(checkout.dir, ...DEV, 'rebase', '--onto', checkout.base, checkout.fork);
      ranAt = await git(checkout.dir, 'rev-parse', 'HEAD');
      await git(checkout.dir, 'checkout', '--quiet', '-b', 'gh-readonly-queue/main/contract-rebuilt', checkout.base);
      await git(checkout.dir, ...DEV, 'merge', '--quiet', '--no-ff', '--no-edit', ranAt);
      expect(await git(checkout.dir, 'rev-parse', 'HEAD^2')).toBe(ranAt);
    }
    if (fixture.onCurrentBase || scenario === 'wrong-mainline') {
      expect(await git(checkout.dir, 'rev-parse', 'HEAD^{tree}')).toBe(await git(checkout.dir, 'rev-parse', `${ranAt}^{tree}`));
      const mergeBase = await git(checkout.dir, 'merge-base', '--all', checkout.base, ranAt);
      expect(mergeBase === checkout.base).toBe(Boolean(fixture.onCurrentBase));
    }
    if (fixture.uncommitted) await written(checkout.dir, fixture.uncommitted);
    await indexOutput({ cwd: checkout.dir });

    const ordinary = await selectSuite({ root: checkout.dir, since: checkout.base });
    expect([...ordinary.skip].sort(codeUnitOrder)).toEqual(paths(plan.ordinary));

    const asked = await selectSuite({ root: checkout.dir, since: checkout.base, ranAt });
    expect([...asked.skip].sort(codeUnitOrder)).toEqual(paths(plan.skip));
    expect(asked.notes.some((note) => note.includes('skips every test file: HEAD\'s tree'))).toBe(plan.wholeTreeProof);

    const collected = join(home(), 'collected.txt');
    const collectedFiles: string[] = Object.values(testFiles);
    if (scenario === 'unrecorded-file') collectedFiles.push(unrecordedTest);
    await writeFile(collected, collectedFiles.join('\n') + '\n');
    const shards = JSON.parse(await shardsOutput({ cwd: checkout.dir, since: checkout.base, ranAt, collected, format: 'json' }));
    expect(shards.files).toBe(plan.shardFiles);
    expect(shards.skipped).toBe(collectedFiles.length - plan.shardFiles);
    expect(shards.shards === 0).toBe(shards.files === 0);
    if (scenario === 'unrecorded-file') expect(shards.untimed).toBe(1);
  });
}
