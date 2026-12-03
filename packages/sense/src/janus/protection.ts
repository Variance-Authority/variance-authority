// compass: variance-authority.reach
/**
 * How the regions of one source file are protected, asked of a test file
 * instead of one test: each region a test of the file entered is broken in the
 * extreme once, under a command that runs the whole file, and every test's own
 * record of that run says whether that test noticed. That is one run per
 * region however many tests entered it, where asking each test costs one run
 * per region per test.
 */

import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { testsRan } from '../journeys.js';
import type { NativeJourneyCase } from '../native-journeys.js';
import { caseSectionsAt } from '../test-selection/case-record.js';
import { decodeExecutionTests } from '../test-selection/execution-format.js';
import { baselineOf, cutOf, enteredRegions, extremeBreak, judgedBy, refusedBeforeRuns, runIn, type Cut, type ExtremeRefusal, type ExtremeRegion } from './extreme.js';
import { EXTREME, type Verdict } from './extreme-policy.js';

/** One region, and what each test that entered it did when it was broken. */
export interface ProtectedRegion {
  readonly region: ExtremeRegion;
  /** Test name to its verdict; empty when the region was not broken, with the reason in `unbroken`. */
  readonly verdicts: ReadonlyMap<string, Verdict | 'hung'>;
  readonly unbroken?: string;
}

/**
 * A source file's answer: its regions, each with every judged test's verdict on
 * its break, how many runs that took, and where the time went.
 */
export interface Protection {
  readonly source: string;
  /** The tests of the file the recording holds. */
  readonly tests: number;
  /** Tests left out of every verdict, each with why: the recording does not name one suite for it, or it stops or leaves no record with nothing broken. */
  readonly left: readonly string[];
  readonly regions: readonly ProtectedRegion[];
  /** How many more regions the file's tests entered once the cap of breaks was run, which were not tried. */
  readonly pastCap: number;
  /** Runs of the command, the unbroken one not counted. */
  readonly runs: number;
  /** Milliseconds the recording took to read, and the breaks to run. */
  readonly took: { readonly record: number; readonly verify: number };
}

/** The ask: the test file whose tests are asked, the source whose regions are broken, and the command that runs the file. */
export interface ProtectionAsk {
  readonly root: string;
  readonly source: string;
  readonly file: string;
  readonly command: readonly [string, ...string[]];
  readonly cwd: string;
  /** How many regions to break: each costs one run of the command. */
  readonly limit: number;
}

/** How many breaks run at once: each is a whole run of the command in a scratch cache of its own. */
const CONCURRENCY = 4;

interface Entering {
  readonly region: ExtremeRegion;
  readonly mode: Parameters<typeof cutOf>[2] | undefined;
  readonly identity: { readonly key: string; readonly digest: string } | undefined;
  readonly tests: Map<string, NativeJourneyCase>;
}

/**
 * Break each region of `source` that a test of `file` entered, once, under
 * `command`, and judge every test that entered it by its own record of that
 * run. Refused on the grounds `extremeBreaks` refuses, and when the recording
 * holds no test of the file or no region of the source that one entered.
 */
export async function protectionOf({ root, source, file, command, cwd, limit }: ProtectionAsk): Promise<Protection | ExtremeRefusal> {
  const policy = EXTREME;
  const begun = performance.now();
  const names = testNames(root, file);
  if ('refused' in names) return names;
  const left: string[] = [];
  const entering = new Map<string, Entering>();
  for (const name of names) {
    const entered = enteredRegions(root, file, name, policy.broken);
    if ('refused' in entered) {
      left.push(`${name}: ${entered.refused}`);
      continue;
    }
    for (const asked of entered.regions) {
      if (asked.region.file !== source) continue;
      const key = asked.identity === undefined ? `${asked.region.line}\0${asked.region.end}` : `${asked.identity.key}\0${asked.identity.digest}`;
      const held = entering.get(key) ?? { ...asked, tests: new Map() };
      held.tests.set(name, entered.test);
      entering.set(key, held);
    }
  }
  if (entering.size === 0) return { refused: `the recording holds no region of ${source} that a test of ${file} entered` };
  const unsafe = refusedBeforeRuns(root);
  if (unsafe !== undefined) return unsafe;
  const cuts = new Map<Entering['mode'], Cut | undefined>();
  for (const { mode } of entering.values()) if (mode !== undefined && !cuts.has(mode)) cuts.set(mode, await cutOf(root, source, mode));
  const record = performance.now() - begun;

  const all = [...entering.values()].sort((a, b) => a.region.others - b.region.others || a.region.line - b.region.line || b.region.end - a.region.end);
  const answered = new Map<Entering, ProtectedRegion>();
  const plans: { readonly each: Entering; readonly cut: Cut; readonly identity: NonNullable<Entering['identity']>; readonly broken: Extract<ReturnType<typeof extremeBreak>, { text: string }> }[] = [];
  for (const each of all) {
    const { region, identity, mode } = each;
    const cut = mode === undefined ? undefined : cuts.get(mode);
    const reason =
      identity === undefined ? 'its recording holds no one region at its lines, so which to break cannot be told'
      : mode === undefined ? 'its recording was made by probes this build does not cut, so no region of the file can be matched to it'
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
  let runs = 0;
  const verifyStart = performance.now();
  const scratch = await mkdtemp(join(tmpdir(), 'variance-protect-'));
  try {
    const ran = runIn(scratch, command, cwd);
    // Nothing to break: the rows say why, and the command is not run for a baseline nothing is judged by.
    if (planned.length === 0) return { source, tests: names.length, left, regions: all.map((each) => answered.get(each)!), pastCap: 0, runs, took: { record, verify: 0 } };
    const everyTest = [...new Map(planned.flatMap(({ each }) => [...each.tests])).entries()];
    const base = await baselineOf(ran, root, file, everyTest.map(([, test]) => test), command, policy);
    if ('refused' in base) return base;
    const judged = new Set<string>();
    everyTest.forEach(([name], at) => {
      if (base.stopped[at] === false) judged.add(name);
      else left.push(`${name}: ${base.stopped[at] === undefined ? 'the command leaves no record of how it ended' : `it stops with nothing broken (exit ${base.exit})`}`);
    });
    if (judged.size === 0) return { refused: `no test of ${file} ends with nothing broken in a record the command leaves (exit ${base.exit}), so no break can be judged: ${left.join('; ')}` };
    const settle = async ({ each, cut, identity, broken }: (typeof plans)[number]): Promise<void> => {
      const unread = (reason: string): void => void answered.set(each, { region: each.region, verdicts: new Map(), unbroken: reason });
      runs += 1;
      const { served, cache } = await ran({ [cut.path]: broken.text }, base.deadline);
      if (served === undefined) return unread('the command could not be started');
      if (served.unread.length > 0) unread('no process the command started read the file, so the break was not run');
      else {
        const verdicts = new Map<string, Verdict | 'hung'>();
        for (const [name, asked] of each.tests) {
          if (judged.has(name)) verdicts.set(name, served.late ? 'hung' : policy.verdict(judgedBy(root, file, asked, cache, { module: source, key: identity.key, apart: broken.apart })));
        }
        answered.set(each, { region: { ...each.region, line: broken.line, end: broken.endLine }, verdicts });
      }
      await rm(cache, { recursive: true, force: true });
    };
    for (let at = 0; at < planned.length; at += CONCURRENCY) await Promise.all(planned.slice(at, at + CONCURRENCY).map(settle));
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
  const shown = all.filter((each) => answered.has(each));
  return { source, tests: names.length, left, regions: shown.map((each) => answered.get(each)!), pastCap: plans.length - planned.length, runs, took: { record, verify: performance.now() - verifyStart } };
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
