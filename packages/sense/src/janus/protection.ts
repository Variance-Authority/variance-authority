// compass: variance-authority.reach
/**
 * What the recorded tests of one test file would not notice broken. Each
 * region an asked test entered is broken in the extreme every way the policy names for its
 * kind, served under a command that runs the tests, and every
 * asked test that entered it is judged by its own record of that run: the
 * extreme mutation of pseudo-tested code (Niedermayr, Juergens & Wagner, CSED
 * 2016; Descartes, ASE 2018). The record chooses the regions, so no coverage
 * pass runs first, and no source file or record is written. Breaks are tried
 * first in shared runs (`repeated.ts`) where the runner's seam can repeat a
 * case (Vitest's; Jest and Rstest have none yet); one they cannot judge gets a
 * run of its own, after a canary shows a failure reaches the record at all.
 * Each verdict is kept under the record's cache root by what its run read
 * (`kept.ts`).
 */

import type { StdioOptions } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { checkoutPath } from '../checkout-path.js';
import { digestString } from '../digest.js';
import type { NativeJourneyCase } from '../native-journeys.js';
import caseBreaks from '../test-selection/case-breaks.cjs';
import { CACHE_VARIABLE, configuredCacheRoot } from '../test-selection/cache-layers.js';
import { askedOrder, cutOf, extremeBreak, judgedBy, readBy, type Asked, type Cut, type ExtremeRefusal, type ExtremeRegion, type TestRead } from './extreme.js';
import { askedTests } from './asked-tests.js';
import { canaryOf } from './canary.js';
import type { Block } from '../instrument/index.js';
import { switchedText, type BreakOperator } from './break-text.js';
import type { ExtremePolicy, Stop } from './extreme-policy.js';
import { fineSites, type FineSite } from './fine-break.js';
import { regionsUnder } from '../test-selection/source-target.js';
import { keepVerdicts, keptVerdicts } from './kept.js';
import { keptAnswer, learnable, reuseOf, type Learnt, type Unbroken } from './reuse.js';
import { repeatedRun, type RepeatedEnd, type Repeating, type RepeatedVerdict } from './repeated.js';
import { servedRun } from './serve-base.js';
import { standaloneEndEnv, stoppedEnds } from './standalone-ends.js';

/** One break of a region, and what each asked test that entered it did under it. */
export interface ProtectedRegion {
  readonly region: ExtremeRegion;
  /** The break the row is for; absent when the region could not be broken any way. */
  readonly operator?: BreakOperator;
  /** What a fine break changes, as a reader names it, and the column of the token it changes; the region then stands at the token's line. */
  readonly change?: { readonly text: string; readonly column: number };
  /** Test name to its verdict; empty when the region was not broken, with the reason in `unbroken`. */
  readonly verdicts: ReadonlyMap<string, RepeatedVerdict>;
  /** Test name to how it stopped, for each test that failed under the break whose run's record says. */
  readonly stops: ReadonlyMap<string, Stop>;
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
  /** How many regions the rows are of: a region broken two ways has a row for each. */
  readonly regionCount: number;
  /** Why the canary said nothing, when it did not: no survivor of this answer is vouched for by it. */
  readonly canary?: string;
  /** How many more breaks of the regions the asked tests entered there were once the cap of breaks was run, which were not tried. */
  readonly pastCap: number;
  /** How many fine breaks were not tried because the runner has no seam to repeat a case in place, where a run of its own cannot tell one a test passed from one it never reached: counted, not listed. */
  readonly unrepeated: number;
  /** How many breaks were judged in the shared runs that repeat each case per break. */
  readonly repeated: number;
  /** Runs of the command, one per break the shared runs did not judge: the unbroken ones, the shared ones and the canary not counted. */
  readonly runs: number;
  /** How many breaks were answered whole by verdicts an earlier ask kept, none of their tests' reads changed since. */
  readonly reused: number;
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
  /** One function, or a scope that holds functions, whose regions are broken, as `covering --function` names it; every region when absent. */
  readonly function?: string;
  /** The command that runs the asked tests, started in `cwd`. */
  readonly command: readonly [string, ...string[]];
  readonly cwd: string;
  /** How many breaks to give a run of their own, fewest other tests first, once the run that repeats cases has judged what it could. */
  readonly limit: number;
  /** Which regions are broken, how long a run may take and what its end says. */
  readonly policy: ExtremePolicy;
}

/** How many breaks run at once: each is a whole run of the command in a scratch cache of its own, and the unbroken run is judged at the same width. The runs that repeat cases are split as wide. */
const CONCURRENCY = 4;

interface Entering extends Asked {
  readonly tests: Map<string, NativeJourneyCase>;
}

/** One row of the answer: a region, and the break it is for when it was broken any way. */
interface Row {
  readonly each: Entering;
  readonly operator?: BreakOperator;
  /** The region where it stands now, once the cut located it; where the recording placed it until then. */
  readonly region: ExtremeRegion;
  /** The fine break the row is for, which only the shared runs judge. */
  readonly site?: FineSite;
}

/** Whether a region is of the function `scope` names or written inside it, read as `covering --function` reads a name. */
const underName = ({ kind, function: name }: ExtremeRegion, scope: string): boolean => name != null && regionsUnder([{ kind, name }], scope).length > 0;

/** A break to run: the row it answers, and the file's text with the break made. */
interface Plan {
  readonly row: Row;
  readonly cut: Cut;
  readonly identity: NonNullable<Entering['identity']>;
  readonly text: string;
  /** The span the break is made in, for its switch. */
  readonly block: Block;
  readonly at: { readonly line: number; readonly endLine: number; readonly apart: ReadonlySet<string> };
}

/** The tests that entered the region `block` is owned by, which reach its condition, with its own; its own alone when the recording holds no entered region there, as a branch at a module's top level has. */
function reachingCondition(branch: Entering, cut: Cut, block: Block, all: readonly Entering[]): Entering['tests'] {
  const owner = block.owner === undefined ? undefined : cut.blocks.get(block.owner);
  const row = owner === undefined ? undefined : cut.rows.find((each) => each.block === owner);
  const around = row === undefined ? undefined : all.find(({ region, identity }) => region.file === branch.region.file && identity?.key === row.key && identity.digest === row.row.digest);
  return around === undefined ? branch.tests : new Map([...around.tests, ...branch.tests]);
}

/**
 * Break each region an asked test entered under `command`, every way the
 * policy names, and judge each entering test by its record of the run.
 * Refused when the record names no such test, or more than one suite recorded
 * it or the file; when it holds no region they entered; and, with a region left
 * to break, when the configuration names a cache root the runs would record
 * into, on Windows, when the command cannot start, when no asked test ends with
 * nothing broken.
 */
export async function protectionOf({ root, file: asking, name, source: spelled, function: named, command, cwd, limit, policy }: ProtectionAsk): Promise<Protection | ExtremeRefusal> {
  const begun = performance.now();
  // The record's spelling of the test file, which a failure's frame is read against.
  const testPlace = checkoutPath(root, asking);
  if ('outside' in testPlace) return { refused: testPlace.outside };
  const file = testPlace.path;
  const place = spelled === undefined ? undefined : checkoutPath(root, spelled);
  if (place !== undefined && 'outside' in place) return { refused: place.outside };
  const source = place?.path;
  const asked = askedTests(root, file, name, new Set(Object.keys(policy.breaks)));
  if ('refused' in asked) return asked;
  const { left } = asked;
  // A stop is judged by where it was thrown: in a file the record probes, entered or not, since a break may send the code into one no test entered, or on the test's side.
  const sources = new Set(asked.tests.flatMap(({ probed }) => probed));
  const judging: ExtremePolicy = { ...policy, verdict: (end) => policy.verdict({ ...end, sources }) };
  const tests = asked.tests.length + left.length;
  const entering = new Map<string, Entering>();
  for (const { test, regions } of asked.tests) {
    for (const each of regions) {
      if (source !== undefined && each.region.file !== source) continue;
      if (named !== undefined && !underName(each.region, named)) continue;
      const held = entering.get(each.key) ?? { ...each, tests: new Map() };
      held.tests.set(test.name, test);
      entering.set(each.key, held);
    }
  }
  if (entering.size === 0) {
    if (named !== undefined) {
      const functions = [...new Set(asked.tests.flatMap(({ regions }) => regions).filter(({ region }) => source === undefined || region.file === source).flatMap(({ region }) => region.function == null ? [] : [region.function]))];
      return { refused: `\`${named}\` is not a function or scope of a region a test of ${file} entered${source === undefined ? '' : ` in ${source}`}. ${functions.length === 0 ? 'No region they entered has a function.' : `It has ${functions.join(', ')}.`}` };
    }
    return { refused: `the recording holds no region ${source === undefined ? '' : `of ${source} `}that a test of ${file} entered` };
  }
  const cuts = new Map<string, Cut | undefined>();
  for (const { mode, region } of entering.values()) {
    const key = `${mode}\0${region.file}`;
    if (mode !== undefined && !cuts.has(key)) cuts.set(key, await cutOf(root, region.file, mode));
  }
  const record = performance.now() - begun;

  const all = [...entering.values()].sort(askedOrder);
  const rows: Row[] = [];
  const answered = new Map<Row, ProtectedRegion>();
  const said = ({ region, operator, site }: Row, verdicts: ProtectedRegion['verdicts'], stops: ProtectedRegion['stops'], reason?: string): ProtectedRegion => ({
    region, ...(operator === undefined ? {} : { operator }), ...(site === undefined ? {} : { change: { text: site.change, column: site.column } }),
    verdicts, stops, ...(reason === undefined ? {} : { unbroken: reason }),
  });
  const unbroken = (row: Row, reason: string): void => {
    rows.push(row);
    answered.set(row, said(row, new Map(), new Map(), reason));
  };
  const plans: Plan[] = [];
  for (const each of all) {
    const { region, identity, mode } = each;
    const cut = mode === undefined ? undefined : cuts.get(`${mode}\0${region.file}`);
    const reason =
      mode === undefined ? 'its recording was made by probes this build does not cut, so no region of the file can be matched to it'
      : identity === undefined ? 'its recording holds no one region at its lines, so which to break cannot be told'
      : cut === undefined ? 'the checkout no longer holds the file, or the instrumenter does not cut it'
      : undefined;
    if (reason !== undefined || identity === undefined || cut === undefined) {
      unbroken({ each, region }, reason ?? '');
      continue;
    }
    const located = extremeBreak(cut, identity, policy.breaks[region.kind] ?? []);
    if ('reason' in located) {
      unbroken({ each, region }, located.reason);
      continue;
    }
    const placed = { ...region, line: located.line, end: located.endLine };
    for (const broken of located.breaks) {
      // A branch taken always is reached by every test that gets to its condition, not only by those that take it: the enclosing region's tests are asked, and one that never reaches the condition reads as not reached.
      const reaching = broken.operator === 'alwaysTaken' ? { ...each, tests: reachingCondition(each, cut, located.block, all) } : each;
      const row = { each: reaching, operator: broken.operator, region: placed };
      if ('reason' in broken) unbroken(row, broken.reason);
      else {
        rows.push(row);
        plans.push({ row, cut, identity, text: broken.text, block: located.block, at: located });
      }
    }
    // A function's own code, each piece broken alone: tried only where the shared runs repeat cases.
    // TODO: Vitest and Jest repeat a case in place (`vitest-case-breaks.cts`, `jest-case-breaks.cts`); Rstest and Playwright have no such seam, so no fine break is tried under them.
    const fine = region.kind === 'function' ? fineSites(cut.path, cut.source, located.block, cut.rows.map(({ block }) => block).filter(({ kind }) => kind === 'function')).filter(({ operator }) => policy.fine.includes(operator)) : [];
    for (const site of fine) {
      const row = { each, operator: site.operator, region: { ...placed, line: site.line, end: site.line }, site };
      const refused = site.switched('true');
      if (typeof refused === 'string') unbroken(row, refused);
      else {
        rows.push(row);
        plans.push({ row, cut, identity, text: '', block: located.block, at: located });
      }
    }
  }
  // The breaks given a run of their own: every one until the run that repeats cases says which it judged.
  let planned = plans.slice(0, limit);
  let past = plans.length - planned.length;
  let repeated = 0;
  let unrepeated = 0;
  let reused = 0;
  let canary: string | undefined;
  const answer = (runs: number, verify: number): Protection => {
    const shown = rows.filter((row) => answered.has(row));
    return {
      file,
      ...(name === undefined ? {} : { test: asked.tests[0]!.test.name }),
      ...(source === undefined ? {} : { source }),
      tests,
      left,
      regions: shown.map((row) => answered.get(row)!),
      regionCount: new Set(shown.map(({ each }) => each.key)).size,
      ...(canary === undefined ? {} : { canary }),
      pastCap: past,
      unrepeated,
      repeated,
      runs,
      reused,
      took: { record, verify },
    };
  };
  // Nothing to break: the rows say why, and the command is not run for a baseline nothing is judged by.
  if (plans.length === 0) return answer(0, 0);
  const everyTest = [...new Map(plans.flatMap(({ row }) => [...row.each.tests])).entries()];
  const keptAsk = { root, file, command, cwd, policy };
  const kept = await keptVerdicts(keptAsk, everyTest.map(([each]) => each));
  // A break's verdicts are kept by its file, the identity of its region, the region's whole text, and the break: a fine one by where in the region it stands.
  const keys = plans.map(({ row, cut, identity, block }) => JSON.stringify([
    row.region.file, identity.key, identity.digest, digestString(cut.source.slice(block.start, block.end)), row.operator!,
    ...(row.site === undefined ? [] : [row.site.start - block.start, row.site.end - block.start, row.site.change]),
  ]));
  const reuse = reuseOf(kept, everyTest.map(([each]) => each), plans.map(({ row }, id) => ({ key: keys[id]!, tests: [...row.each.tests.keys()] })));
  const judged = new Set<string>();
  const keptOf = (id: number) => keptAnswer(kept, keys[id]!, plans[id]!.row.each.tests.keys(), reuse.needed[id]!, judged);
  const learnt: Learnt['verdicts'][number][] = [];
  // A break a run judged answers by the kept verdicts its run left standing and what the run said, and keeps what it learnt.
  const conclude = (id: number, row: Row, ends: Iterable<readonly [string, RepeatedEnd]>): void => {
    const [verdicts, stops] = keptOf(id);
    for (const [testName, { verdict, stop }] of ends) {
      verdicts.set(testName, verdict);
      if (stop !== undefined) stops.set(testName, stop);
    }
    learnt.push(...learnable(keys[id]!, reuse.needed[id]!, verdicts, stops));
    answered.set(row, said(row, verdicts, stops));
  };
  // A runner an earlier ask found without the seam tries no fine break, while the reads of the tests that entered it hold: no run is started to learn that again.
  const unseamed = (id: number): boolean => kept.seamless === true && plans[id]!.row.site !== undefined && [...reuse.needed[id]!].every((each) => kept.holding.has(each));
  unrepeated = reuse.run.filter(unseamed).length;
  const toRun = reuse.run.filter((id) => !unseamed(id)).map((id) => ({ plan: plans[id]!, id }));
  let runs = 0;
  const verifyStart = performance.now();
  // Refused only where a run would start: an answer the record gives runs nothing, wherever it is asked.
  const unsafe = refusedBeforeRuns(root);
  if (unsafe !== undefined) return unsafe;
  const scratch = await mkdtemp(join(tmpdir(), 'variance-extreme-'));
  const ran = runIn(scratch, command, cwd);
  let repeating: Repeating | undefined;
  // How many runs go at once: one, once runs at once are found to collide.
  // An ask that keeps the unbroken run an earlier ask ran alone runs as that one did.
  let width = reuse.unbroken !== undefined && kept.alone === true ? 1 : CONCURRENCY;
  try {
    const repeats = toRun.map(({ plan: { row, cut, block }, id }) => ({ path: cut.path, source: cut.source, span: row.site ?? block, operator: row.operator!, tests: [...reuse.needed[id]!] }));
    repeating = repeatedRun(ran, scratch, root, file, repeats, judging, width);
    // Each test is judged or left out as the unbroken run says: the one an earlier ask kept while it answers, or one run now.
    const tests = everyTest.map(([, test]) => test);
    const wide = reuse.unbroken === undefined ? await baselineOf(ran, root, file, tests, command, policy, Math.min(width, toRun.length)) : { unbroken: reuse.unbroken, collided: false };
    let { unbroken } = wide;
    // Runs at once that collide, on a port or a folder a command takes for itself, leave a test stopped in some copies: when one run alone keeps more tests, the ask runs one at a time.
    if (wide.collided) {
      // The run alone goes with nothing beside it: the run that repeats cases would take the same port or folder.
      await repeating.stop();
      const { unbroken: alone } = await baselineOf(ran, root, file, tests, command, policy, 1);
      if (leftOut(alone) < leftOut(unbroken)) {
        width = 1;
        unbroken = alone;
      }
      repeating = repeatedRun(ran, join(scratch, 'alone'), root, file, repeats, judging, width);
    }
    if ('refused' in unbroken) return unbroken;
    const { deadline } = unbroken;
    everyTest.forEach(([each], at) => {
      const why = unbroken.left[at];
      if (why === undefined) judged.add(each);
      else left.push(`${each}: ${why}`);
    });
    repeating.idle(deadline);
    for (const id of reuse.fromKept) answered.set(plans[id]!.row, said(plans[id]!.row, ...keptOf(id)));
    reused = reuse.fromKept.length;
    // The seam of one project can decline a test the other's repeats, so the shared runs do not answer for a name the command runs more than one test of.
    const inRun = await repeating.judged(judged, new Set([...judged].filter((each) => unbroken.cases.get(each)! > 1)));
    const unsaidIn = repeating.unsaid();
    const [alone, seamed] = [repeating.alone(), repeating.seamed()];
    // A break the shared runs could not judge gets one run however many tests entered it, where asking each test apart costs one per break per test.
    const stalled = new Set(toRun.filter((_, at) => alone.has(at)).map(({ id }) => id));
    const own = ({ plan: { row }, id }: (typeof toRun)[number]): boolean => row.site === undefined || stalled.has(id);
    // A break a run of its own follows waits for every judged test, which that run judges; any other answers with what the shared runs said, and each judged test they could not judge is not judged, as one a run of its own could not.
    const concluded = toRun.map((item, at) => {
      const { plan: { row }, id } = item;
      const ends = inRun[at];
      if (ends === undefined) return false;
      const unsaid = unsaidIn[at]!;
      if (unsaid.length > 0 && own(item)) return false;
      conclude(id, row, [...ends, ...unsaid.map((each): [string, RepeatedEnd] => [each, { verdict: 'unjudged' }])]);
      repeated += 1;
      return true;
    });
    // A fine break's text is made only for its run of its own: its switch, on. One whose switch cannot go in is not broken, and takes no run.
    const switched = new Map<number, string>();
    const apart = toRun.filter((item, at) => {
      const { plan: { row, cut }, id } = item;
      if (concluded[at]) return false;
      if (row.site !== undefined) {
        const { text, made: [made] } = switchedText(cut.path, cut.source, [{ span: row.site, operator: row.operator!, on: 'true' }]);
        if (typeof made === 'string') {
          answered.set(row, said(row, new Map(), new Map(), made));
          return false;
        }
        switched.set(id, text);
      }
      if (own(item)) return true;
      // No test it needs is judged: it answers with no verdict, as a region's break does, whatever the runner.
      if (![...reuse.needed[id]!].some((each) => judged.has(each))) {
        conclude(id, row, []);
        return false;
      }
      // A run stopped before its seam spoke says nothing of the runner: only one known without the seam leaves a fine break untried.
      if (seamed === false) {
        unrepeated += 1;
        return false;
      }
      return true;
    });
    // A region's break and a fine break a shared run hung or exited under take the runs of their own first: a fine break the shared runs left unjudged takes those left, and `limit` bounds the runs all of them cost.
    apart.sort((one, other) => Number(own(other)) - Number(own(one)));
    planned = apart.map(({ plan }) => plan).slice(0, limit);
    past = apart.length - planned.length;
    canary = kept.canary;
    if (planned.length > 0) {
      canary = await canaryOf(ran, root, file, planned, judged, deadline, policy);
    }
    const settle = async (item: (typeof toRun)[number]): Promise<void> => {
      const { plan: { row, cut, identity, text, at }, id } = item;
      const { each } = row;
      const unread = (reason: string): void => void answered.set(row, said(row, new Map(), new Map(), reason));
      runs += 1;
      const broken = switched.get(id) ?? text;
      const { served, cache } = await ran({ [cut.path]: broken }, deadline, { cacheEnv: standaloneEndEnv });
      if (served === undefined) return unread('the command could not be started');
      // A run that read no broken file says nothing of the break, however it ended.
      if (served.unread.length > 0) unread('no process the command started read the file, so the break was not run');
      else {
        const finished = served.late ? await stoppedEnds(cache, root, file) : undefined;
        const ends = [...each.tests].filter(([testName]) => judged.has(testName) && reuse.needed[id]!.has(testName)).map(([testName, test]): [string, RepeatedEnd] => {
          const count = unbroken.cases.get(testName);
          const recorded = judgedBy(root, file, test, cache, count, { module: each.region.file, key: identity.key, apart: at.apart });
          const early = count === 1 && !recorded.cases ? finished?.get(testName) : undefined;
          const end = early ?? recorded;
          if (served.late && end.stopped === undefined) return [testName, { verdict: 'hung' }];
          // A run of its own sees the function entered, not the fine site reached: the break a shared run hung or exited under was reached there, so only a fine break the shared runs left unjudged is unseen.
          const verdict = judging.verdict({ ...end, unseen: !own(item), fine: row.site !== undefined });
          const stop = verdict === 'proven' || verdict === 'noticed' || verdict === 'failed' ? policy.stop(end) : undefined;
          return [testName, { verdict, ...(stop === undefined ? {} : { stop }) }];
        });
        conclude(id, row, ends);
      }
      await rm(cache, { recursive: true, force: true });
    };
    const settling = apart.slice(0, planned.length);
    // A rolling pool: a slot takes the next break as soon as its run ends, so one break that runs to its deadline holds only its own slot.
    const pool = Math.min(width, settling.length);
    let next = 0;
    await Promise.all(Array.from({ length: pool }, async () => {
      while (next < settling.length) await settle(settling[next++]!);
    }));
    const seamless = seamed === undefined ? kept.seamless === true : !seamed;
    await keepVerdicts(keptAsk, { deadline, ...(canary === undefined ? {} : { canary }), ...(seamless ? { seamless } : {}), ...(width === 1 ? { alone: true } : {}), tests: unbroken.learnt, verdicts: learnt });
  } finally {
    // The run that repeats cases is over before its scratch goes, however this ended.
    await repeating?.stop();
    await rm(scratch, { recursive: true, force: true });
  }
  return answer(runs, performance.now() - verifyStart);
}

/** How many tests an unbroken run leaves out, every one where it was refused. */
function leftOut(unbroken: Unbroken | ExtremeRefusal): number {
  return 'refused' in unbroken ? Number.POSITIVE_INFINITY : unbroken.left.filter((why) => why !== undefined).length;
}

/** Why no run may start: a configured cache root every run would record into, or a platform that cannot stop what a run started. */
function refusedBeforeRuns(root: string): ExtremeRefusal | undefined {
  if (configuredCacheRoot(root) !== undefined) {
    return { refused: 'the checkout\'s configuration names a cache root, which every run of the command records into, so a broken run would land in the record: ask from a checkout whose configuration names none' };
  }
  // Windows stops a process alone, not what it started, so a run stopped at its deadline would leave its workers running.
  if (process.platform === 'win32') return { refused: 'on Windows a run stopped at its deadline leaves the processes it started running, so a break that hangs cannot be stopped whole: ask on another platform' };
  return undefined;
}

/**
 * Each run records into a cache of its own under `scratch`, so what a run's
 * record says is that run's: no break folds into the checkout's record or into
 * another run's. What a run prints goes nowhere: the verdicts are read from
 * the record, and every run passed through would print the runner's whole
 * output again.
 */
function runIn(scratch: string, command: readonly [string, ...string[]], cwd: string) {
  const stdio: StdioOptions = 'ignore';
  return async (files: Readonly<Record<string, string>>, deadline: number, extra: { readonly env?: Readonly<Record<string, string>>; readonly preload?: string; readonly signal?: AbortSignal; readonly cacheEnv?: (cache: string) => Readonly<Record<string, string>> } = {}) => {
    const cache = await mkdtemp(join(scratch, 'run-'));
    const supervision = { stdio, deadline, ...(extra.signal === undefined ? {} : { signal: extra.signal }) };
    const served = await servedRun(files, new Set(), command, cwd, { env: { ...extra.env, ...extra.cacheEnv?.(cache), [CACHE_VARIABLE]: cache }, ...(extra.preload === undefined ? {} : { preload: extra.preload }), supervision });
    return { served, cache };
  };
}

/**
 * `width` runs with nothing broken, at once as the breaks run, whether each
 * test stopped in each of them, undefined where a run's record does not say,
 * and what each test read; `collided` when a test stopped in some of the runs
 * and not in the others.
 * Refused when the command cannot start or is still running after the
 * unbroken deadline. `deadline` is what a break may take.
 */
async function baselineOf(ran: ReturnType<typeof runIn>, root: string, file: string, tests: readonly NativeJourneyCase[], command: readonly [string, ...string[]], policy: ExtremePolicy, width: number): Promise<{ readonly unbroken: Unbroken | ExtremeRefusal; readonly collided: boolean }> {
  const begun = performance.now();
  const runs = await Promise.all(Array.from({ length: width }, () => ran({}, policy.unbrokenDeadline)));
  const elapsed = performance.now() - begun;
  try {
    if (runs.some(({ served }) => served === undefined)) return { unbroken: { refused: `\`${command[0]}\` could not be started: no such command` }, collided: false };
    if (runs.some(({ served }) => served!.late)) return { unbroken: { refused: 'the command was still running with nothing broken after ten minutes, so it was stopped: ask with a command that runs the one test' }, collided: false };
    const exit = runs.find(({ served }) => served!.exit !== 0)?.served!.exit ?? runs[0]!.served!.exit;
    const ends = tests.map((test) => runs.map(({ served, cache }) => ({ ...judgedBy(root, file, test, cache), exit: served!.exit })));
    const left = ends.map((each) => policy.leftOut(each, exit));
    const collided = ends.some((each) => policy.collides(each));
    const cases = new Map(tests.map((test, at) => [test.name, Math.max(1, ...ends[at]!.map((end) => end.cases ?? 0))]));
    if (left.every((why) => why !== undefined)) {
      const why = tests.map((test, at) => `${test.name}: ${left[at]}`).join('; ');
      return { collided, unbroken: { refused: `no test of ${file} ends with nothing broken in a record the command leaves (exit ${exit}), so no break can be judged: ${why}. Run the tests with a command that records them, such as the runner under \`variance\`, and alone to see why one stops` } };
    }
    // What each test read, from the first run whose record says.
    const learnt = new Map(tests.map((test, at) => {
      const reads = runs.reduce<TestRead | undefined>((found, { cache }) => found ?? readBy(root, file, test, cache, cases.get(test.name)! > 1), undefined);
      return [test.name, { reads, cases: cases.get(test.name)!, ...(left[at] === undefined ? {} : { left: left[at] }) }] as const;
    }));
    return { unbroken: { deadline: caseBreaks.deadlineAfter(policy.deadline, elapsed), left, cases, learnt }, collided };
  } finally {
    await Promise.all(runs.map(({ cache }) => rm(cache, { recursive: true, force: true })));
  }
}
