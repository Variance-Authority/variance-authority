// compass: variance-authority.reach
/**
 * What the recorded tests of one test file would not notice broken. Each
 * region an asked test entered is broken in the extreme once — a function
 * returns nothing, a branch, continuation or handler is skipped — and served
 * under a command that runs the tests, and every asked test that entered it is
 * judged by its own record of that run. That is the extreme mutation of
 * pseudo-tested code (Niedermayr, Juergens & Wagner, CSED 2016; Descartes, ASE
 * 2018): the record chooses the regions, so no coverage pass runs first, and
 * nothing is written to the checkout or its record. One run per region however
 * many tests entered it, where asking each test apart costs one per region per
 * test.
 */

import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { codeUnitOrder } from '@variance-authority/core/segment';
import { testsRan } from '../journeys.js';
import type { NativeJourneyCase } from '../native-journeys.js';
import { caseSectionsAt } from '../test-selection/case-record.js';
import { decodeExecutionTests } from '../test-selection/execution-format.js';
import { baselineOf, cutOf, enteredRegions, extremeBreak, judgedBy, refusedBeforeRuns, runIn, type Asked, type Cut, type ExtremeRefusal, type ExtremeRegion } from './extreme.js';
import type { ExtremePolicy, Verdict } from './extreme-policy.js';

/** One region, and what each asked test that entered it did when it was broken. */
export interface ProtectedRegion {
  readonly region: ExtremeRegion;
  /** Test name to its verdict; empty when the region was not broken, with the reason in `unbroken`. */
  readonly verdicts: ReadonlyMap<string, Verdict | 'hung'>;
  readonly unbroken?: string;
}

/** The answer: each region broken or not, with every judged test's verdict on its break, how many runs that took, and where the time went. */
export interface Protection {
  readonly file: string;
  /** The asked test's recorded name, when one test was asked. */
  readonly test?: string;
  /** The source file whose regions were broken, when one was asked. */
  readonly source?: string;
  /** The tests asked: one, or every test of the file the recording holds. */
  readonly tests: number;
  /** Tests left out of every verdict, each with why: the recording does not name one suite for it, or it stops or leaves no record with nothing broken. */
  readonly left: readonly string[];
  readonly regions: readonly ProtectedRegion[];
  /** How many more regions the asked tests entered once the cap of breaks was run, which were not tried. */
  readonly pastCap: number;
  /** Runs of the command, the unbroken one not counted. */
  readonly runs: number;
  /** Milliseconds the recording took to read, and the breaks to run. */
  readonly took: { readonly record: number; readonly verify: number };
}

/** The ask: the test file, and optionally one test of it and one source file to break, with the command that runs the tests. */
export interface ProtectionAsk {
  /** The checkout the record is kept for, and the files' root. */
  readonly root: string;
  readonly file: string;
  /** One test of the file, by its name or a word of it, as `testsRan` takes it; every test the recording holds for the file when absent. */
  readonly name?: string;
  /** One source file whose regions are broken; every file the asked tests entered when absent. */
  readonly source?: string;
  /** The command that runs the asked tests, started in `cwd`. */
  readonly command: readonly [string, ...string[]];
  readonly cwd: string;
  /** How many regions to break, fewest other tests first: each costs one run of the command. */
  readonly limit: number;
  /** Which regions are broken, how long a run may take and what its end says. */
  readonly policy: ExtremePolicy;
}

/** How many breaks run at once: each is a whole run of the command in a scratch cache of its own. */
const CONCURRENCY = 4;

interface Entering extends Asked {
  readonly tests: Map<string, NativeJourneyCase>;
}

/**
 * Break each region an asked test entered, once, under `command`, and judge
 * every asked test that entered it by its own record of that run. Refused when
 * the record names no such test, or more than one suite recorded the one
 * asked; when it holds no region the asked tests entered; when the checkout's
 * configuration names a cache root the runs would record into; when the
 * command cannot start; and when no asked test ends with nothing broken.
 */
export async function protectionOf({ root, file, name, source, command, cwd, limit, policy }: ProtectionAsk): Promise<Protection | ExtremeRefusal> {
  const begun = performance.now();
  const asked = askedTests(root, file, name, policy.broken);
  if ('refused' in asked) return asked;
  const { left } = asked;
  const tests = asked.tests.length + left.length;
  const entering = new Map<string, Entering>();
  for (const { test, regions } of asked.tests) {
    for (const each of regions) {
      if (source !== undefined && each.region.file !== source) continue;
      const { identity, region } = each;
      const key = `${each.mode ?? ''}\0${region.file}\0${identity === undefined ? `${region.line}\0${region.end}` : `${identity.key}\0${identity.digest}`}`;
      const held = entering.get(key) ?? { ...each, tests: new Map() };
      held.tests.set(test.name, test);
      entering.set(key, held);
    }
  }
  if (entering.size === 0) return { refused: `the recording holds no region ${source === undefined ? '' : `of ${source} `}that a test of ${file} entered` };
  const unsafe = refusedBeforeRuns(root);
  if (unsafe !== undefined) return unsafe;
  const cuts = new Map<string, Cut | undefined>();
  for (const { mode, region } of entering.values()) {
    const key = `${mode}\0${region.file}`;
    if (mode !== undefined && !cuts.has(key)) cuts.set(key, await cutOf(root, region.file, mode));
  }
  const record = performance.now() - begun;

  const order = (a: Entering, b: Entering): number =>
    a.region.others - b.region.others || codeUnitOrder(a.region.file, b.region.file) || a.region.line - b.region.line || a.region.end - b.region.end;
  const all = [...entering.values()].sort(order);
  const answered = new Map<Entering, ProtectedRegion>();
  const plans: { readonly each: Entering; readonly cut: Cut; readonly identity: NonNullable<Entering['identity']>; readonly broken: Extract<ReturnType<typeof extremeBreak>, { text: string }> }[] = [];
  for (const each of all) {
    const { region, identity, mode } = each;
    const cut = mode === undefined ? undefined : cuts.get(`${mode}\0${region.file}`);
    const reason =
      mode === undefined ? 'its recording was made by probes this build does not cut, so no region of the file can be matched to it'
      : identity === undefined ? 'its recording holds no one region at its lines, so which to break cannot be told'
      : cut === undefined ? 'the checkout no longer holds the file, or the instrumenter does not cut it'
      : undefined;
    if (reason !== undefined || identity === undefined || cut === undefined) {
      answered.set(each, { region, verdicts: new Map(), unbroken: reason ?? '' });
      continue;
    }
    const broken = extremeBreak(cut, identity);
    if ('reason' in broken) answered.set(each, { region, verdicts: new Map(), unbroken: broken.reason });
    else plans.push({ each, cut, identity, broken });
  }
  const planned = plans.slice(0, limit);
  const answer = (runs: number, verify: number): Protection => {
    const shown = all.filter((each) => answered.has(each));
    return {
      file,
      ...(name === undefined ? {} : { test: asked.tests[0]!.test.name }),
      ...(source === undefined ? {} : { source }),
      tests,
      left,
      regions: shown.map((each) => answered.get(each)!),
      pastCap: plans.length - planned.length,
      runs,
      took: { record, verify },
    };
  };
  // Nothing to break: the rows say why, and the command is not run for a baseline nothing is judged by.
  if (planned.length === 0) return answer(0, 0);
  let runs = 0;
  const verifyStart = performance.now();
  const scratch = await mkdtemp(join(tmpdir(), 'variance-extreme-'));
  try {
    const ran = runIn(scratch, command, cwd);
    const everyTest = [...new Map(planned.flatMap(({ each }) => [...each.tests])).entries()];
    const base = await baselineOf(ran, root, file, everyTest.map(([, test]) => test), command, policy);
    if ('refused' in base) return base;
    const judged = new Set<string>();
    everyTest.forEach(([each], at) => {
      if (base.stopped[at] === false) judged.add(each);
      else left.push(`${each}: ${base.stopped[at] === undefined ? 'the command leaves no record of how it ended' : `it stops with nothing broken (exit ${base.exit})`}`);
    });
    if (judged.size === 0) {
      return { refused: `no test of ${file} ends with nothing broken in a record the command leaves (exit ${base.exit}), so no break can be judged: ${left.join('; ')}. Run the tests with a command that records them, such as the runner under \`variance\`, and alone to see why one stops` };
    }
    const settle = async ({ each, cut, identity, broken }: (typeof plans)[number]): Promise<void> => {
      const unread = (reason: string): void => void answered.set(each, { region: each.region, verdicts: new Map(), unbroken: reason });
      runs += 1;
      const { served, cache } = await ran({ [cut.path]: broken.text }, base.deadline);
      if (served === undefined) return unread('the command could not be started');
      // A run that read no broken file says nothing of the break, however it ended.
      if (served.unread.length > 0) unread('no process the command started read the file, so the break was not run');
      else {
        const verdicts = new Map<string, Verdict | 'hung'>();
        for (const [testName, test] of each.tests) {
          if (judged.has(testName)) verdicts.set(testName, served.late ? 'hung' : policy.verdict(judgedBy(root, file, test, cache, { module: each.region.file, key: identity.key, apart: broken.apart })));
        }
        answered.set(each, { region: { ...each.region, line: broken.line, end: broken.endLine }, verdicts });
      }
      await rm(cache, { recursive: true, force: true });
    };
    for (let at = 0; at < planned.length; at += CONCURRENCY) await Promise.all(planned.slice(at, at + CONCURRENCY).map(settle));
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
  return answer(runs, performance.now() - verifyStart);
}

/**
 * The asked tests with the regions each entered: the one named, refused as
 * `enteredRegions` refuses it, or every test the recording holds for the file,
 * a test it refuses left out with why.
 */
function askedTests(root: string, file: string, name: string | undefined, broken: ReadonlySet<string>): { tests: { test: NativeJourneyCase; regions: Asked[] }[]; left: string[] } | ExtremeRefusal {
  if (name !== undefined) {
    const entered = enteredRegions(root, file, name, broken);
    return 'refused' in entered ? entered : { tests: [entered], left: [] };
  }
  const names = testNames(root, file);
  if ('refused' in names) return names;
  const tests: { test: NativeJourneyCase; regions: Asked[] }[] = [];
  const left: string[] = [];
  for (const each of names) {
    const entered = enteredRegions(root, file, each, broken);
    if ('refused' in entered) left.push(`${each}: ${entered.refused}`);
    else tests.push(entered);
  }
  return { tests, left };
}

/** The names of the tests the recording holds for a test file. */
function testNames(root: string, file: string): string[] | ExtremeRefusal {
  const found = new Set<string>();
  for (const { recording } of testsRan(root, file)) {
    const index = caseSectionsAt(recording, ['index']).index;
    if (index === undefined) continue;
    for (const test of decodeExecutionTests(index)) if (test.file === file) found.add(test.name);
  }
  return found.size === 0 ? { refused: `the recording holds no test declared in ${file}` } : [...found];
}
