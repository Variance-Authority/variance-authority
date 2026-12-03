// compass: variance-authority.reach
/**
 * How the regions of one source file are protected, asked of the file instead
 * of one test: each region the recording has a test file's tests enter is
 * broken in the extreme once, under a command that runs the whole file, and
 * every test's own record says whether that test noticed. That is one run per
 * region however many tests entered it, where asking each test costs one run
 * per region per test.
 *
 * A region nested in one a test survived is not predicted survived for it:
 * measured on `format/value.ts`, 20 of 34 such predictions held.
 */

import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { testsRan } from '../journeys.js';
import type { NativeJourneyCase } from '../native-journeys.js';
import { CACHE_VARIABLE } from '../test-selection/cache-layers.js';
import { caseSectionsAt } from '../test-selection/case-record.js';
import { decodeExecutionTests } from '../test-selection/execution-format.js';
import { cutOf, enteredRegions, extremeBreak, judgedBy, type Asked, type ExtremeRefusal, type ExtremeRegion } from './extreme.js';
import { EXTREME, type ExtremePolicy, type Verdict } from './extreme-policy.js';
import { servedRun } from './serve-base.js';

/** One region, and what each test that entered it did when it was broken. */
export interface ProtectedRegion {
  readonly region: ExtremeRegion;
  /** Test name to its verdict; empty when the region was not broken, with the reason in `unbroken`. */
  readonly verdicts: ReadonlyMap<string, Verdict | 'hung'>;
  readonly unbroken?: string;
}

/**
 * A source file's answer: its regions, each with every test's verdict on its
 * break, how many runs that took, and where the time went.
 */
export interface Protection {
  readonly source: string;
  readonly tests: number;
  readonly regions: readonly ProtectedRegion[];
  /** Runs of the command, the unbroken one not counted. */
  readonly runs: number;
  /** Milliseconds the recording took to read, and the breaks to run. */
  readonly took: { readonly record: number; readonly verify: number };
}

export interface ProtectionAsk {
  readonly root: string;
  readonly source: string;
  /** The test file whose tests are asked; the command runs it. */
  readonly file: string;
  readonly command: readonly [string, ...string[]];
  readonly cwd: string;
  readonly policy?: ExtremePolicy;
  /** How many breaks run at once. */
  readonly concurrency?: number;
}

interface Entering {
  readonly asked: Asked;
  readonly tests: Map<string, NativeJourneyCase>;
}

/**
 * Break each region of `source` that a test of `file` entered, once, under
 * `command` run at `concurrency` at a time, and judge every test that entered
 * it by its own record of that run. Refused when the recording holds no test of
 * the file or no region of the source it entered, when the checkout no longer
 * cuts the source, and when the command cannot start.
 */
export async function protectionOf(ask: ProtectionAsk): Promise<Protection | ExtremeRefusal> {
  const { root, source, file, command, cwd, policy = EXTREME, concurrency = 4 } = ask;
  const begun = performance.now();
  const names = testNames(root, file);
  if ('refused' in names) return names;
  const entering = new Map<string, Entering>();
  for (const name of names) {
    const entered = enteredRegions(root, file, name, policy.broken);
    if ('refused' in entered) continue;
    for (const asked of entered.regions) {
      if (asked.region.file !== source || asked.identity === undefined) continue;
      const key = `${asked.identity.key}\0${asked.identity.digest}`;
      const held = entering.get(key) ?? { asked, tests: new Map() };
      held.tests.set(name, entered.test);
      entering.set(key, held);
    }
  }
  const mode = [...entering.values()][0]?.asked.mode;
  if (mode === undefined) return { refused: `the recording holds no region of ${source} that a test of ${file} entered` };
  const cut = await cutOf(root, source, mode);
  if (cut === undefined) return { refused: `the checkout no longer holds ${source}, or the instrumenter does not cut it` };
  const record = performance.now() - begun;

  const scratch = await mkdtemp(join(tmpdir(), 'variance-protect-'));
  const regions = [...entering.values()].sort((a, b) => a.asked.region.line - b.asked.region.line || b.asked.region.end - a.asked.region.end);
  const answered = new Map<Entering, ProtectedRegion>();
  let runs = 0;
  const verifyStart = performance.now();
  try {
    const clock = performance.now();
    const unbroken = await servedRun({}, new Set(), command, cwd, { env: { [CACHE_VARIABLE]: await mkdtemp(join(scratch, 'run-')) }, supervision: { stdio: ['ignore', 'ignore', 'ignore'], deadline: policy.unbrokenDeadline } });
    if (unbroken === undefined) return { refused: `\`${command[0]}\` could not be started: no such command` };
    const deadline = policy.deadlineAfter(performance.now() - clock);
    const settle = async (each: Entering): Promise<void> => {
      const { region, identity } = each.asked;
      const unread = (reason: string): void => void answered.set(each, { region, verdicts: new Map(), unbroken: reason });
      const broken = extremeBreak(cut, identity!);
      if ('reason' in broken) return unread(broken.reason);
      const cache = await mkdtemp(join(scratch, 'run-'));
      runs += 1;
      const served = await servedRun({ [cut.path]: broken.text }, new Set(), command, cwd, { env: { [CACHE_VARIABLE]: cache }, supervision: { stdio: ['ignore', 'ignore', 'ignore'], deadline } });
      if (served === undefined) return unread('the command could not be started');
      if (served.unread.length > 0) return unread('no process the command started read the file');
      const verdicts = new Map<string, Verdict | 'hung'>();
      for (const [name, asked] of each.tests) {
        verdicts.set(name, served.late ? 'hung' : policy.verdict(judgedBy(root, file, asked, cache, { module: source, key: identity!.key, apart: broken.apart })));
      }
      answered.set(each, { region: { ...region, line: broken.line, end: broken.endLine }, verdicts });
      await rm(cache, { recursive: true, force: true });
    };
    for (let at = 0; at < regions.length; at += concurrency) await Promise.all(regions.slice(at, at + concurrency).map(settle));
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
  return { source, tests: names.length, regions: regions.map((each) => answered.get(each)!), runs, took: { record, verify: performance.now() - verifyStart } };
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
