/**
 * @spec TLA+
 * Run `node tools/tla-plan.mjs --java <command> --jar <path> tools/tla-test-plans/pr-top-up.json`
 * to check the contract and its counterexamples. The Git replays read the plans TLC emits.
 */
export const TOP_UP_PLAN = String.raw`
------------------------------ MODULE TopUp ------------------------------
EXTENDS Sequences, TLC, Json

CONSTANT Policy

Tests == {"pull-request", "main-advance", "new-push", "older", "untouched"}
VARIABLES phase, main, previous, usable, origin, mode, rebased, overlap, baseOf, selected
vars == <<phase, main, previous, usable, origin, mode, rebased, overlap, baseOf, selected>>

(* S is the checked merge over M1. M2 changes another dependency. The next
   push adds one edit, and a rebase can undo the original PR edit. The
   prior push also holds an ancestor row, and leaves one file to main.
   Missing commits or probe mismatch refuse the carried suite as a whole.
   Overlapping, incompatible module cuts can make the folded record owe
   mainline tests even when their own stand has no changes. *)
Content(revision, test) ==
    CASE test = "pull-request" -> revision \in {"S", "D", "next"}
      [] test = "main-advance" -> revision \in {"M2", "D", "next", "rebased"}
      [] test = "new-push" -> revision \in {"next", "rebased"}
      [] OTHER -> revision \in {"M2", "D", "next", "rebased"}
NextHead == IF rebased THEN "rebased" ELSE "next"

Init == /\ phase = "last-push"
        /\ main = "M1"
        /\ previous \in SUBSET (Tests \ {"untouched"})
        /\ usable \in {"available", "missing-commit", "wrong-probes"}
        /\ origin \in {"S", "D"}
        /\ mode \in {"checkout", "last-push", "shallow-last-push"}
        /\ rebased \in BOOLEAN
        /\ overlap \in BOOLEAN
        /\ baseOf = [test \in Tests |-> "M1"]
        /\ selected = {}

Publish == /\ phase = "last-push"
           /\ phase' = "main-published"
           /\ main' = "M2"
           /\ UNCHANGED <<previous, usable, origin, mode, rebased, overlap, baseOf, selected>>

Eligible(test) == usable = "available" /\ test \in previous
Stand(test) == IF test = "older" THEN "M1" ELSE origin
OwnAllowed(test) ==
    main = "M1" \/ Stand(test) = "D" \/ (Stand(test) = "S" /\ mode = "last-push")
ObservedBase(test) == IF Eligible(test) /\ OwnAllowed(test) THEN Stand(test) ELSE main

Carry == /\ phase \in {"last-push", "main-published"}
         /\ phase' = "carried"
         /\ baseOf' = [test \in Tests |->
             CASE Policy = "drop-on-repin" /\ main = "M2" /\ Stand(test) # "D" -> main
               [] Policy = "trust-missing" /\ test \in previous /\ OwnAllowed(test) -> Stand(test)
               [] Policy = "keep-old-ancestor" /\ Eligible(test) /\ mode = "last-push" -> Stand(test)
               [] Policy = "drop-on-one-old-row" /\ main = "M2" /\ "older" \in previous -> main
               [] OTHER -> ObservedBase(test)]
         /\ UNCHANGED <<main, previous, usable, origin, mode, rebased, overlap, selected>>

FoldOwed(bases) ==
    IF overlap /\ bases["main-advance"] = "S" /\ bases["untouched"] = "M2"
    THEN {"older", "untouched"} ELSE {}

Select == /\ phase = "carried"
          /\ phase' = "selected"
          /\ selected' = {test \in Tests :
              Content(baseOf[test], test) # Content(NextHead, test)} \cup FoldOwed(baseOf)
          /\ UNCHANGED <<main, previous, usable, origin, mode, rebased, overlap, baseOf>>

Done == /\ phase = "selected"
        /\ UNCHANGED vars
Next == Publish \/ Carry \/ Select \/ Done
Spec == Init /\ [][Next]_vars

PreserveObservation == phase \in {"carried", "selected"} =>
    \A test \in Tests : baseOf[test] = ObservedBase(test)

NoMissedTest == phase = "selected" =>
    \A test \in Tests :
        Content(ObservedBase(test), test) # Content(NextHead, test) => test \in selected
NoRepeatedTest == phase = "selected" =>
    \A test \in selected \ FoldOwed([one \in Tests |-> ObservedBase(one)]) :
        Content(ObservedBase(test), test) # Content(NextHead, test)

ReplayInput ==
    /\ phase = "selected" /\ main = "M2"
    /\ origin = "S" /\ usable = "available" /\ ~rebased
    /\ previous = Tests \ {"untouched"}

MixedTopUp == ReplayInput /\ mode = "last-push"

MixedSelection == MixedTopUp =>
    selected = (IF overlap THEN {"main-advance", "new-push", "older", "untouched"}
                ELSE {"main-advance", "new-push"})
Replay ==
    ReplayInput /\ (mode = "last-push" \/ (mode = "shallow-last-push" /\ ~overlap))

ReplayKind ==
    CASE mode = "shallow-last-push" -> "shallow history"
      [] overlap -> "two versions of one module"
      [] OTHER -> "separate modules"

Export ==
    IF Replay
    THEN PrintT("VARIANCE_TEST_PLAN " \o ToJson(
        [cuts |-> ReplayKind, selected |-> selected,
         kept |-> {test \in Tests : baseOf[test] = "S"}]))
    ELSE TRUE
=============================================================================
`;

import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { codeUnitOrder } from '@variance-authority/core/segment';
import { updateSourceIndex } from '@variance-authority/sense';
import { INSTRUMENTATION_ID } from '@variance-authority/sense/instrument';
import {
  commitRunsFile, landRun, readCommitRuns, seedTestCoverage, sourceCut, testCoverageFile, withIndexLock, writeCommitRuns, writeTestCoverage, type TestCoverage,
} from '@variance-authority/sense/test-selection';
import { afterEach, expect, it, vi } from 'vitest';
import plans from './__fixtures__/carry-top-up.cases.json' with { type: 'json' };
import { keepPushed, takePushed, takenLines } from './carry-pushed.js';
import { GIT_SHARE, originAndCi, publishRaw } from './mainline-fixture.js';
import { git } from './milestone-pin.fixture.js';
import { selectSuite } from './select-command.js';
import { suiteBase } from './suite-base.js';

const PULL_REQUEST = 'test/pr.test.ts';
const MAIN_ADVANCE = 'test/main.test.ts';
const NEW_PUSH = 'test/push.test.ts';
const SUPERSEDED = 'test/older.test.ts';
const UNTOUCHED = 'test/untouched.test.ts';
const RAN = [MAIN_ADVANCE, PULL_REQUEST, NEW_PUSH];
const TESTS = [...RAN, SUPERSEDED, UNTOUCHED];
const planFiles = new Map([
  ['pull-request', PULL_REQUEST],
  ['main-advance', MAIN_ADVANCE],
  ['new-push', NEW_PUSH],
  ['older', SUPERSEDED],
  ['untouched', UNTOUCHED],
]);
const PR_SOURCE = 'src/pr.ts';
const MAIN_SOURCE = 'src/main.ts';
const OTHER_SOURCE = 'src/other.ts';
const BIN = resolve(import.meta.dirname, '../../dist/bin.js');
const run = promisify(execFile);
const SUITE = { suite: 'unit' } as const;
const AT = '2026-01-01T00:00:00.000Z';

let home: string;

afterEach(async () => {
  vi.unstubAllEnvs();
  await rm(home, { recursive: true, force: true });
});

function filesInPlan(tests: readonly string[]): string[] {
  return tests.map((test) => {
    const file = planFiles.get(test);
    if (file === undefined) throw new Error('The TopUp plan names an unknown test: ' + test);
    return file;
  }).sort(codeUnitOrder);
}

function useCache(name: string) {
  vi.stubEnv('VARIANCE_AUTHORITY_CACHE', join(home, name));
}

async function text(root: string, file: string, contents: string) {
  await writeFile(join(root, file), `${contents}\n`);
}

async function commit(root: string, message: string): Promise<string> {
  await git(root, 'add', '-A');
  await git(root, 'commit', '--quiet', '-m', message);
  return git(root, 'rev-parse', 'HEAD');
}

async function coverage(root: string, at: string, files: readonly string[], overlap: boolean): Promise<TestCoverage> {
  const readers = new Map<string, readonly string[]>([
    [PR_SOURCE, [PULL_REQUEST]],
    [MAIN_SOURCE, overlap ? [MAIN_ADVANCE, SUPERSEDED, UNTOUCHED] : [MAIN_ADVANCE]],
    [OTHER_SOURCE, overlap ? [] : [SUPERSEDED, UNTOUCHED]],
  ]);
  const entered = [...readers].map(([file, readers]) => ({ file, testFiles: readers.filter((one) => files.includes(one)) }));
  return {
    version: 3,
    instrumentation: INSTRUMENTATION_ID,
    commit: at,
    tests: files.map((file) => ({ file, complete: true, preconditions: [] })),
    modules: await Promise.all(entered.filter(({ testFiles }) => testFiles.length > 0).map(async ({ file, testFiles }) => {
      const source = await readFile(join(root, file), 'utf8');
      const cut = sourceCut(source, file, 'presence')!;
      return { file, sourceDigest: cut.sourceDigest, instrumented: true, blocks: cut.rows.map((row) => ({ ...row, testFiles })) };
    })),
  };
}

async function publish(main: string, at: string, overlap: boolean) {
  useCache('main-cache');
  const file = testCoverageFile(main, SUITE);
  await writeTestCoverage(file, await coverage(main, at, TESTS, overlap));
  await writeCommitRuns(commitRunsFile(file), { commit: at, latest: AT, runs: 1, landings: [{ files: [...TESTS].sort(), first: AT, latest: AT, runs: 1 }], standing: [] });
  await publishRaw(home, main, at, { withRuns: true, share: 'git' });
}

const replays = [
  { cuts: 'separate modules', overlap: false, shallow: false, incomplete: [] },
  { cuts: 'two versions of one module', overlap: true, shallow: false, incomplete: [SUPERSEDED, UNTOUCHED] },
  { cuts: 'shallow history', overlap: false, shallow: true, incomplete: [PULL_REQUEST] },
];
const plansByCut = new Map(plans.map((plan) => [plan.cuts, plan]));
if (plans.length !== replays.length || plansByCut.size !== replays.length) {
  throw new Error('Expected exactly one TLC plan for every TopUp replay.');
}

it.each(replays)('takes a divergent last-push record with $cuts', async ({ cuts, overlap, shallow, incomplete }) => {
  home = await realpath(await mkdtemp(join(tmpdir(), 'variance-carry-top-up-')));
  const plan = plansByCut.get(cuts);
  if (plan === undefined) throw new Error('Expected a TLC TopUp plan for ' + cuts + '.');
  const selected = new Set(filesInPlan(plan.selected));
  const kept = filesInPlan(plan.kept);
  const skipped = TESTS.filter((file) => !selected.has(file)).sort(codeUnitOrder);
  const { ci: main, origin } = await originAndCi(home);
  await mkdir(join(main, 'src'));
  await mkdir(join(main, 'test'));
  await text(main, 'variance.config.json', JSON.stringify({ suites: { unit: { kind: 'unit', carry: 'share' } }, share: GIT_SHARE }));
  await text(main, PR_SOURCE, 'export function pr() {\n  return 0;\n}');
  await text(main, MAIN_SOURCE, 'export function main() {\n  return 0;\n}');
  await text(main, OTHER_SOURCE, 'export function other() {\n  return 0;\n}');
  await text(main, PULL_REQUEST, "import { pr } from '../src/pr'; it('pr', () => pr());");
  await text(main, MAIN_ADVANCE, "import { main } from '../src/main'; it('main', () => main());");
  await text(main, SUPERSEDED, overlap ? "import { main } from '../src/main'; it('older', () => main());" : "import { other } from '../src/other'; it('older', () => other());");
  await text(main, UNTOUCHED, overlap ? "import { main } from '../src/main'; it('untouched', () => main());" : "import { other } from '../src/other'; it('untouched', () => other());");
  await text(main, NEW_PUSH, "it('push', () => {});");
  await git(main, 'commit', '--quiet', '--allow-empty', '-m', 'before the recorded milestone');
  const first = await commit(main, 'first main');
  await git(main, 'remote', 'add', 'origin', origin);
  await git(main, 'push', '--quiet', 'origin', 'main');
  await publish(main, first, overlap);

  const previous = join(home, 'previous');
  await git(home, 'clone', '--quiet', origin, previous);
  useCache('previous-cache');
  expect(await suiteBase(previous, { env: {} })).toMatchObject({ from: 'mainline', mainline: { commit: first } });
  const own = testCoverageFile(previous, SUITE);
  await withIndexLock(own, (lock) => seedTestCoverage(lock, previous, INSTRUMENTATION_ID));
  await landRun(own, await coverage(previous, first, [SUPERSEDED], overlap), previous);
  await text(previous, PR_SOURCE, 'export function pr() {\n  return 1;\n}');
  const branch = await commit(previous, 'first PR push');
  await git(previous, 'checkout', '--quiet', '--detach', first);
  await git(previous, 'merge', '--quiet', '--no-ff', '--no-edit', branch);
  const checked = await git(previous, 'rev-parse', 'HEAD');
  await landRun(own, await coverage(previous, checked, RAN, overlap), previous);
  const carried = join(home, 'carried');
  expect((await keepPushed(previous, carried, 'refs/remotes/origin/main')).bundled).toContain(checked);

  await text(main, MAIN_SOURCE, 'export function main() {\n  return 1;\n}');
  await text(main, OTHER_SOURCE, 'export function other() {\n  return 1;\n}');
  const newest = await commit(main, 'main advances');
  await git(main, 'push', '--quiet', 'origin', 'main');
  await publish(main, newest, overlap);

  await git(previous, 'checkout', '--quiet', '--detach', branch);
  await text(previous, NEW_PUSH, "it('changed in the next push', () => {});");
  await commit(previous, 'next PR push');
  await git(previous, 'push', '--quiet', 'origin', 'HEAD:refs/heads/pr');
  const next = join(home, 'next');
  const clone = shallow ? ['--depth', '3', '--no-single-branch', pathToFileURL(origin).href] : [origin];
  await git(home, 'clone', '--quiet', ...clone, next);
  expect(await git(next, 'rev-parse', '--is-shallow-repository')).toBe(String(shallow));
  await git(next, 'merge', '--quiet', '--no-ff', '--no-edit', 'origin/pr');
  useCache('next-cache');
  expect(await suiteBase(next, { env: {} })).toMatchObject({ from: 'mainline', mainline: { commit: newest } });
  await expect(git(next, 'cat-file', '-e', `${checked}^{commit}`)).rejects.toThrow();
  const taken = await takePushed(next, carried, { env: {}, instrumentation: INSTRUMENTATION_ID });

  await updateSourceIndex(next);
  const result = await selectSuite({ root: next, ...SUITE });
  expect([...result.skip].sort(codeUnitOrder)).toEqual(skipped);
  const runs = await readCommitRuns(testCoverageFile(next, SUITE));
  const rebase = taken.rebased?.get('unit');
  expect(rebase?.kept).toEqual(kept);
  if (shallow) {
    expect(runs).toMatchObject({ commit: newest, over: newest });
    expect(rebase).toMatchObject({ droppedBecause: { 'newer-record': 1, unplaceable: 3 } });
  } else {
    expect(runs).toMatchObject({
      commit: checked, over: newest,
      landings: [{ files: kept }],
      standing: [{ commit: newest, files: TESTS.filter((file) => !kept.includes(file)).sort(codeUnitOrder) }],
    });
    expect(rebase).toMatchObject({ dropped: [SUPERSEDED] });
    expect(takenLines(taken)).toContain('unit reads from what the last push ran. No mainline cases were set aside for `review --against`.');
    expect(takenLines(taken)).toContain(`unit moved to mainline ${newest.slice(0, 12)}, keeping 3 and dropping 1 of the last push's test files (1 ran before the new mainline record).`);
  }
  expect(result.reading.incomplete ?? []).toEqual(incomplete);

  const cli = await run(process.execPath, [BIN, 'select', '--suite', 'unit', '--format', 'plain'], { cwd: next });
  expect(cli.stdout.trim().split('\n').sort(codeUnitOrder)).toEqual(skipped);
});
