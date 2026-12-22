import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { digestString } from '@variance-authority/core/format';
import {
  decodeExecutionIndex,
  encodeAsSetExecutionIndex,
  encodeExecutionIndex,
  type ExecutionBlock,
  type ExecutionIndex,
} from '@variance-authority/sense/execution';
import { commitRunsAfter, landCases, writeCommitRuns } from '@variance-authority/sense/landing';
import { commitRunsFile, type CommitRuns } from '@variance-authority/sense/commit-runs';
import { writeTestCoverage, type TestCoverage } from '@variance-authority/sense/coverage';
import { motionAgainst, motionOfLast, motionOfRuns } from './covering-motion.js';
import { motionText } from './covering-motion-text.js';
import { runsWrote } from './record-runs.js';
import runInPart from './__fixtures__/run-in-part.cases.json' with { type: 'json' };

const DISCOUNTS = { id: 'total.test.ts > discounts', file: 'total.test.ts', name: 'discounts', stopped: false };
const REFUNDS = { id: 'total.test.ts > refunds', file: 'total.test.ts', name: 'refunds', stopped: false };
const CHECKS_OUT = { id: 'flow.test.tsx > checks out', file: 'flow.test.tsx', name: 'checks out', stopped: false };

function block(name: string, startLine: number, tests: readonly number[]): ExecutionBlock {
  return {
    kind: 'function', name, path: 'entry', startLine, endLine: startLine + 4, source: true,
    crossings: tests.map((test) => ({ test, distance: 0 })),
  };
}

/** A directory outside any checkout, so an index written there is never part of a diff. */
async function records(): Promise<string> {
  return mkdtemp(join(tmpdir(), 'variance-covering-motion-'));
}

/**
 * A record at `file` holding `now` as its case index, with the before layer
 * and the last run's name when given, the way a run keeps them. It holds no
 * coverage of its own: the question here reads its cases, and the test files
 * and commit `recorded` names.
 */
async function keep(
  file: string,
  now: ExecutionIndex,
  layers: { readonly before?: ExecutionIndex; readonly last?: object } = {},
  recorded: Pick<TestCoverage, 'commit' | 'tests'> = { tests: [] },
): Promise<void> {
  await writeTestCoverage(file, { version: 3, instrumentation: 'fixture-instrumentation', modules: [], ...recorded }, {
    index: encodeExecutionIndex(now),
    ...(layers.before === undefined ? {} : { before: encodeExecutionIndex(layers.before) }),
    ...(layers.last === undefined ? {} : { last: Buffer.from(JSON.stringify(layers.last)) }),
  });
}

const cwd = process.cwd();
afterEach(() => process.chdir(cwd));

const git = (at: string, args: readonly string[]): string =>
  execFileSync('git', args, { cwd: at, stdio: 'pipe', encoding: 'utf8' }).trim();

/** A checkout with `main` at `first`, and the change on a branch of its own. */
async function checkout(): Promise<{ root: string; first: string }> {
  const root = await mkdtemp(join(tmpdir(), 'variance-covering-against-'));
  await mkdir(join(root, 'src'), { recursive: true });
  git(root, ['init', '--quiet', '--initial-branch', 'main']);
  git(root, ['config', 'user.email', 'fixture@example.test']);
  git(root, ['config', 'user.name', 'Fixture']);
  await writeFile(join(root, 'src/total.ts'), 'export const total = 1;\n');
  await writeFile(join(root, 'src/other.ts'), 'export const other = 1;\n');
  await writeFile(join(root, 'total.test.ts'), 'it("discounts", () => {});\n');
  git(root, ['add', '-A']);
  git(root, ['commit', '--quiet', '-m', 'first']);
  process.chdir(root);
  return { root, first: git(root, ['rev-parse', 'HEAD']) };
}

/** The cases `discounts` ran at the base: both functions. */
const RETIRED: ExecutionIndex = {
  tests: [DISCOUNTS],
  modules: [{ file: 'src/total.ts', blocks: [block('applyDiscount', 10, [0]), block('round', 30, [0])] }],
};

describe('the before layer of a landing', () => {
  /** `count` lines of a module, each a comment naming its line. */
  const lines = (count: number, word = 'line') => Array.from({ length: count }, (_, at) => `// ${word} ${at + 1}\n`).join('');
  const BASE_TEXT = lines(60);
  // Twenty lines written above the rest, so every region now stands where the one below it stood.
  const HEAD_TEXT = `${lines(20, 'added')}${BASE_TEXT}`;

  /** A checkout whose `src/total.ts` is `BASE_TEXT` at `base`, and `HEAD_TEXT` at `head`, which is checked out. */
  async function changed(): Promise<{ root: string; base: string; head: string }> {
    const { root } = await checkout();
    await writeFile(join(root, 'src/total.ts'), BASE_TEXT);
    git(root, ['commit', '--quiet', '-am', 'base']);
    const base = git(root, ['rev-parse', 'HEAD']);
    await writeFile(join(root, 'src/total.ts'), HEAD_TEXT);
    git(root, ['commit', '--quiet', '-am', 'change']);
    return { root, base, head: git(root, ['rev-parse', 'HEAD']) };
  }

  it('reads nothing moved for test files a change left alone, when the shards of one run landed at its commit', async () => {
    // The run ran two untouched test files over the shifted module, and each
    // case still calls what it called at the base.
    const { root, base, head } = await changed();
    const dir = await records();
    const previous = {
      index: encodeAsSetExecutionIndex({
        tests: [DISCOUNTS, CHECKS_OUT],
        modules: [{ file: 'src/total.ts', blocks: [block('applyDiscount', 10, [0]), block('round', 30, [1])] }],
      }),
      last: Buffer.from(JSON.stringify({ commit: base, at: '2026-09-25T00:00:00.000Z', files: [DISCOUNTS.file, CHECKS_OUT.file], cases: [] })),
    };
    // The one record the combine folds the run's shards into.
    const path = join(dir, 'combined.bin');
    await keep(path, {
      tests: [DISCOUNTS, CHECKS_OUT],
      modules: [{ file: 'src/total.ts', blocks: [block('applyDiscount', 30, [0]), block('round', 50, [1])] }],
    });
    const modules = [{ file: 'src/total.ts', sourceDigest: digestString(HEAD_TEXT) }];
    const tests = [DISCOUNTS, CHECKS_OUT].map((test) => ({ file: test.file, complete: true }));
    const execution = join(dir, 'coverage.bin');
    const { sections } = await landCases(execution, previous, root, { path, coverage: { commit: head, tests, modules } }, new Map([['src/total.ts', digestString(BASE_TEXT)]]), base);
    await writeTestCoverage(execution, { version: 3, instrumentation: 'fixture-instrumentation', tests: [], modules: [] }, sections);

    const full = decodeExecutionIndex(sections.index!);
    const wrote = await runsWrote(execution, { commit: head, landings: [{ files: [DISCOUNTS.file, CHECKS_OUT.file] }] });
    const motion = await motionOfRuns(full, execution, wrote, root);

    expect(motion.base.at).toBe(base);
    expect(motion.moved?.regions).toEqual([]);
    expect(motion.moved?.testFiles).toEqual([]);
    expect(motion.unmeasured).toBeUndefined();
  });

  it('leaves a module the layer was cut from another text unmeasured, rather than read its regions as lost', async () => {
    const { root, base, head } = await changed();
    const execution = join(await records(), 'coverage.bin');
    const last = { commit: head, before: base, at: '2026-09-25T00:00:00.000Z', files: [DISCOUNTS.file], cases: [DISCOUNTS.id] };
    // At the base `discounts` called both regions; now no case calls either, twenty lines down.
    const full: ExecutionIndex = {
      tests: [DISCOUNTS],
      modules: [{ file: 'src/total.ts', blocks: [block('applyDiscount', 30, []), block('round', 50, [])] }],
    };
    const read = async () => motionOfRuns(full, execution, await runsWrote(execution, { commit: head, landings: [{ files: [DISCOUNTS.file] }] }), root);
    await keep(execution, full, { before: RETIRED, last: { ...last, beforeTexts: { 'src/total.ts': digestString(HEAD_TEXT) } } });

    const motion = await read();

    expect(motion.moved?.regions).toEqual([]);
    expect(motion.unmeasured).toEqual(['src/total.ts']);
    expect(motionText(motion)).toContain(
      `Not compared, the cases before were recorded over another text than ${base.slice(0, 12)} holds: src/total.ts.`,
    );

    // The same layer named at the base's text is compared, and loses both.
    await keep(execution, full, { before: RETIRED, last: { ...last, beforeTexts: { 'src/total.ts': digestString(BASE_TEXT) } } });
    const compared = await read();
    expect(compared.moved?.regions.map((region) => [region.name, region.motion])).toEqual([['applyDiscount', 'lost'], ['round', 'lost']]);
    expect(compared.unmeasured).toBeUndefined();

    // A layer that names texts, but none for this module, was cut from a text nobody knew.
    await keep(execution, full, { before: RETIRED, last: { ...last, beforeTexts: { 'src/other.ts': digestString(BASE_TEXT) } } });
    const unnamed = await read();
    expect(unnamed.moved?.regions).toEqual([]);
    expect(unnamed.unmeasured).toEqual(['src/total.ts']);
    expect(motionText(unnamed)).toContain(
      `Not compared, the cases before were recorded over another text than ${base.slice(0, 12)} holds: src/total.ts.`,
    );
  });

  /**
   * What `total.test.ts` is compared by after one run of it, whole or in part:
   * a case stopped entering a region only where the run is known to have run it.
   *
   * @spec TLA+ ../../../../tools/tla-test-plans/evidence/RunInPart.tla
   */
  describe('of a test file run whole or in part', () => {
    const CASES = [DISCOUNTS, REFUNDS, CHECKS_OUT];
    const WHOLE = { discounts: ['applyDiscount', 'round'], refunds: ['refund'] };
    const planned = runInPart.map((plan) => ({ ...plan, ran: plan.run.ran as Regions }));

    /** The regions each case entered. */
    type Regions = Readonly<Record<string, readonly string[]>>;
    /** One run: what each case it ran entered, the test files it ran the whole of, and what its edit left of the cases it did not run. */
    interface Run { readonly ran: Regions; readonly finished: readonly string[]; readonly left?: Regions }

    /** `src/total.ts` as `cases` entered it, its regions `down` lines further than at the base. */
    function entered(cases: Regions, down: number): ExecutionIndex {
      const tests = CASES.filter(({ name }) => cases[name] !== undefined);
      const by = (region: string) => tests.flatMap(({ name }, test) => cases[name]!.includes(region) ? [test] : []);
      return { tests, modules: [{ file: 'src/total.ts', blocks: [
        block('applyDiscount', 10 + down, by('applyDiscount')), block('round', 30 + down, by('round')), block('refund', 50 + down, by('refund')),
      ] }] };
    }

    /**
     * A record of a whole run at the base, in which each case entered what
     * `whole` says, then of `made` at `head`, the last of them last, with the
     * record of the base beside it.
     */
    async function after(whole: Regions, made: readonly Run[], unnamed = false) {
      const { root, base, head } = await changed();
      const files = [...new Set(entered(whole, 0).tests.map(({ file }) => file))];
      const at = (commit: string, { ran, finished }: Run) => {
        const { tests } = entered(ran, 0);
        const of = [...new Set([...tests.map(({ file }) => file), ...finished])];
        return {
          instrumentation: 'fixture-instrumentation', commit,
          tests: of.map((file) => ({ file, complete: finished.includes(file), preconditions: [] })),
          laid: new Map(of.map((file) => [file, tests.filter((test) => test.file === file).map(({ id }) => id)])),
        };
      };
      let snapshot = at(base, { ran: whole, finished: files });
      let runs: CommitRuns = commitRunsAfter(undefined, undefined, snapshot);
      let rows = whole;
      for (const run of made) {
        const next = at(head, run);
        runs = commitRunsAfter(snapshot, runs, next);
        rows = { ...Object.fromEntries(Object.entries(rows).filter(([name]) => !run.finished.includes(CASES.find((test) => test.name === name)!.file))), ...run.left, ...run.ran };
        snapshot = { ...next, tests: files.map((file) => next.tests.find((test) => test.file === file) ?? snapshot.tests.find((test) => test.file === file)!) };
      }
      // A record a run before it named cases wrote says which files ran in part, and none of their cases.
      if (unnamed) runs = { ...runs, landings: runs.landings.map(({ cases: _, ...landing }) => landing) };
      const cases = [...at(head, made.at(-1)!).laid.values()].flat();
      const announced = [...new Set(made.flatMap((run) => [...at(head, run).laid.keys()]))];
      const full = entered(rows, 20);
      const execution = join(await records(), 'coverage.bin');
      await keep(execution, full, {
        before: entered(whole, 0),
        last: { commit: head, before: base, at: runs.latest, files: announced, cases, beforeTexts: { 'src/total.ts': digestString(BASE_TEXT) } },
      }, { commit: head, tests: snapshot.tests });
      await writeCommitRuns(commitRunsFile(execution), runs);
      const against = join(await records(), 'coverage.bin');
      await keep(against, entered(whole, 0), {}, { commit: base, tests: at(base, { ran: whole, finished: files }).tests });
      return { root, base, execution, against, full, cases, runs: { commit: head, landings: runs.landings } };
    }

    /** What the motion says of regions, and of what it did not compare. */
    const said = (motion: Awaited<ReturnType<typeof motionOfLast>>) => ({
      regions: motion.moved?.regions.map((region) => [region.name, region.motion]),
      not: motionText(motion).filter((line) => line.startsWith('Not ')),
    });

    /** What `plan` says of the run: every region a case stopped entering, and whether a case is left out of the comparison. */
    const expected = ({ stoppedEntering, notCompared, run }: (typeof planned)[number]) => ({
      regions: Object.values(stoppedEntering).flat().map((region) => [region, 'lost']),
      not: notCompared.length === 0 ? [] : [
        // The edit dropped what `discounts` had of `round`, and no run names `discounts`.
        ...(run.named ? [] : ['Not measured, 1 region whose cases are not known to have run since its file changed:']),
        'Not compared, the cases no run at this commit is known to have run, of test files run in part: total.test.ts.',
      ],
    });

    const recordOf = ({ run, ran }: (typeof planned)[number]) =>
      after(WHOLE, [{ ran, finished: run.finished ? [DISCOUNTS.file] : [] }], !run.named);

    it.each(planned)('after a run made $history, the runs at its commit are compared by the cases they ran', async (plan) => {
      const { root, execution, full, runs } = await recordOf(plan);

      expect(said(await motionOfRuns(full, execution, await runsWrote(execution, runs), root))).toEqual(expected(plan));
    });

    it.each(planned)('after a run made $history, the cases of the last run are compared by the same', async (plan) => {
      const { root, execution, full, cases } = await recordOf(plan);
      // The case index names the cases the last run ran, where its landing does not.
      const told = plan.run.named ? plan : planned.find(({ history }) => history.includes('part'))!;

      expect(said(await motionOfLast(full, execution, cases, root))).toEqual(expected(told));
    });

    const OF_PART = 'Not compared, the cases no run at this commit is known to have run, of test files run in part: total.test.ts.';
    const UNMEASURED = 'Not measured, 1 region whose cases are not known to have run since its file changed:';

    it.each([
      { much: 'the whole', ran: { discounts: ['applyDiscount'], refunds: ['refund'] }, finished: [DISCOUNTS.file], not: [] },
      { much: 'part', ran: { discounts: ['applyDiscount'] }, finished: [], not: [OF_PART] },
    ])('says what an earlier run at the commit of the last one lost, when it ran $much of its test file', async ({ ran, finished, not }) => {
      const { root, execution, full, cases } = await after({ ...WHOLE, 'checks out': ['refund'] }, [
        { ran, finished },
        { ran: { 'checks out': ['refund'] }, finished: [CHECKS_OUT.file] },
      ]);

      expect(said(await motionOfLast(full, execution, cases, root))).toEqual({ regions: [['round', 'lost']], not });
    });

    // The edit took `refunds`, which the run left out, off the lines of `refund`; `discounts` ran, and stopped entering `round`.
    const EDITED: Run = { ran: { discounts: ['applyDiscount'] }, finished: [], left: { refunds: [] } };

    it.each([
      { asked: 'every module', file: undefined },
      { asked: 'the module the edit is in', file: 'src/total.ts' },
    ])('does not measure a region an edit took from the case the last run left out, asked of $asked', async ({ file }) => {
      const { root, execution, full, cases } = await after(WHOLE, [EDITED]);

      expect(said(await motionOfLast(full, execution, cases, root, file))).toEqual({ regions: [['round', 'lost']], not: [UNMEASURED, OF_PART] });
    });

    it.each([
      { named: 'the cases it ran', known: true, regions: [['round', 'lost']], not: [UNMEASURED, OF_PART] },
      { named: 'none of its cases', known: false, regions: [], not: [UNMEASURED.replace('1 region whose cases are not known to have run since its', '2 regions whose cases are not known to have run since their'), OF_PART] },
    ])('reads what the last run ran from the record it wrote, naming $named, when the runs record is still the commit before\'s', async ({ known, regions, not }) => {
      const { root, base, execution, full, cases } = await after(WHOLE, [EDITED]);
      await writeCommitRuns(commitRunsFile(execution), commitRunsAfter(undefined, undefined, {
        instrumentation: 'fixture-instrumentation', commit: base, tests: [{ file: DISCOUNTS.file, complete: true, preconditions: [] }],
      }));

      expect(said(await motionOfLast(full, execution, known ? cases : [], root))).toEqual({ regions, not });
    });

    it('compares the cases a run in part ran with a base named by `--against`, and does not measure the ones it left out', async () => {
      const { root, base, execution, against } = await after(WHOLE, [EDITED]);

      expect(said(await motionAgainst(execution, against, { since: base, mergeBase: base }, root))).toEqual({ regions: [['round', 'lost']], not: [UNMEASURED] });
    });

    it('reads a runs record of another commit as no runs record, compared with a base named by `--against`', async () => {
      const { root, base, execution, against, runs } = await after(WHOLE, [EDITED]);
      const compared = async () => said(await motionAgainst(execution, against, { since: base, mergeBase: base }, root));
      await writeCommitRuns(commitRunsFile(execution), { ...commitRunsAfter(undefined, undefined, {
        instrumentation: 'fixture-instrumentation', commit: base, tests: [{ file: DISCOUNTS.file, complete: true, preconditions: [] }],
      }), landings: runs.landings });
      const foreign = await compared();
      await rm(commitRunsFile(execution));

      expect(foreign).toEqual(await compared());
    });
  });
});
