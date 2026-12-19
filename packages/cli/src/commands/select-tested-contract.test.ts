import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { digestString } from '@variance-authority/core/format';
import { codeUnitOrder } from '@variance-authority/core/segment';
import { expect, it } from 'vitest';
import bundle from './__fixtures__/select-tested-contract.cases.json' with { type: 'json' };
import { indexOutput } from './index-command.js';
import { git } from './mainline-fixture.js';
import { selectSuite } from './select-command.js';
import { shardsOutput } from './shards-command.js';
import { DEV, OTHER, TOTAL, queued, scratch, type Queue } from './select-tested.fixture.js';

const queueReuseSpec = String.raw`
-------------------- MODULE QueueReuse --------------------
EXTENDS FiniteSets, Sequences, TLC, Json

CONSTANT Policy
VARIABLE state

Files == {"other", "total"}
Scenarios == {"checked-tree", "disjoint", "historical-revert", "wrong-mainline",
              "superseded-head", "dirty-tree", "two-prs", "unrecorded-file"}

ExactlyOneCurrentPR(scenario) ==
  scenario \notin {"superseded-head", "dirty-tree", "two-prs"}

EqualTree(scenario) == scenario \in {"checked-tree", "wrong-mainline", "dirty-tree", "unrecorded-file"}
PassedBaseIncluded(scenario) == scenario \in {"checked-tree", "dirty-tree", "unrecorded-file"}
Clean(scenario) == scenario # "dirty-tree"

MainAtSomePoint(scenario) ==
  CASE scenario = "historical-revert" -> Files
    [] scenario = "wrong-mainline" -> {"other"}
    [] OTHER -> {"total"}

OnlyOneSide(main) ==
  {file \in Files : (file = "other" /\ file \notin main)
                   \/ (file # "other" /\ file \in main)}

WholeTreeProof(scenario) ==
  EqualTree(scenario) /\ PassedBaseIncluded(scenario) /\ Clean(scenario)

EligibleReuse(scenario) ==
  IF WholeTreeProof(scenario) THEN Files
  ELSE IF ExactlyOneCurrentPR(scenario) THEN OnlyOneSide(MainAtSomePoint(scenario))
  ELSE {}

Reuse(scenario) ==
  IF Policy = "trust-matching-tree" /\ EqualTree(scenario) THEN Files
  ELSE IF Policy = "endpoint-only" /\ scenario = "historical-revert" THEN OnlyOneSide({"total"})
  ELSE EligibleReuse(scenario)

Collected(scenario) ==
  IF scenario = "unrecorded-file" THEN Files \cup {"unrecorded"} ELSE Files

ShardFiles(scenario, skip) ==
  LET inventory == IF Policy = "trust-recorded-inventory" THEN Files ELSE Collected(scenario)
  IN Cardinality(inventory \ skip)

Init == state = [phase |-> "start"]

Plan ==
  /\ state.phase = "start"
  /\ \E scenario \in Scenarios, ordinary \in SUBSET Files:
       LET skip == ordinary \cup Reuse(scenario)
       IN state' = [phase |-> "planned", scenario |-> scenario, ordinary |-> ordinary,
                    skip |-> skip, shardFiles |-> ShardFiles(scenario, skip),
                    wholeTreeProof |-> WholeTreeProof(scenario)]

NoUnearnedReuse ==
  state.phase = "planned" => (state.skip \ state.ordinary) \subseteq EligibleReuse(state.scenario)

NoLostOrdinarySkips ==
  state.phase = "planned" => state.ordinary \subseteq state.skip

NoLostCollectedFile ==
  state.phase = "planned" => state.shardFiles = Cardinality(Collected(state.scenario) \ state.skip)

Export ==
  IF state.phase = "start" THEN TRUE ELSE PrintT("QUEUE_PLAN " \o ToJson(state))
============================================================
`;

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

const plans = bundle.cases as readonly Plan[];

it('uses cases generated from the current inline TLA+ contract', () => {
  const regenerate = 'Regenerate the cases with node tools/queue-test-plan.mjs <java> <tla2tools.jar> --write.';
  expect(Buffer.byteLength(queueReuseSpec), regenerate).toBe(bundle.specBytes);
  expect(digestString(queueReuseSpec), regenerate).toBe(bundle.specDigest);
  expect(plans.map((plan) => plan.scenario)).toEqual(expect.arrayContaining(Object.keys(fixtures)));
});

const changedOther = { 'src/other.ts': OTHER.replace('+ 1', '+ 2') };
const changedTotal = { 'src/total.ts': TOTAL.replace('0.9', '0.8') };
const defaultQueue: Queue = { base: changedTotal, prs: [changedOther], recordAt: 'fork' };
const rate = 'export const rate = 1;\n';
const ratedOther = "import { rate } from './rate';\nexport function other(price: number): number {\n  return price + rate;\n}\n";

const unrecordedTest = 'test/unrecorded.test.ts';
const fixtures: Record<string, { queue: Queue; onCurrentBase?: true }> = {
  'checked-tree': { queue: defaultQueue, onCurrentBase: true },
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

for (const [scenario, fixture] of Object.entries(fixtures)) {
  it(`matches the generated merge queue case for ${scenario}`, async () => {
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
    await indexOutput({ cwd: checkout.dir });

    const ordinary = await selectSuite({ root: checkout.dir, since: checkout.base });
    const ordinaryFiles = [...ordinary.skip].sort(codeUnitOrder);
    const matching = plans.filter((plan) => plan.scenario === scenario && paths(plan.ordinary).join('\n') === ordinaryFiles.join('\n'));
    expect(matching).toHaveLength(1);
    const plan = matching[0]!;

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
