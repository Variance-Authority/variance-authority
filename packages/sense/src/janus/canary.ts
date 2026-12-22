// compass: variance-authority.reach
/**
 * The canary `proves` throws before it runs a break of its own: a run that
 * shows a failure inside a judged test reaches that test's record, so a break
 * the test survives says something of the test, not of the record.
 */

import { rm } from 'node:fs/promises';
import { codeUnitOrder } from '@variance-authority/core/segment';
import type { NativeJourneyCase } from '../native-journeys.js';
import type { Block } from '../instrument/index.js';
import { enteredThrows } from './break-text.js';
import { judgedBy, type Cut } from './extreme.js';
import { saysNothing, type ExtremePolicy } from './extreme-policy.js';
import type { OptionedRun } from './serve-base.js';

/** What the canary throws where a judged test enters the file: a failure inside the test's own run, which any test whose failures reach the record stops on. */
const CANARY = 'variance proves: canary';

/** One run of the command with `files` served in place of the checkout's, recorded into `cache`. */
type Ran = (files: Readonly<Record<string, string>>, deadline: number) => Promise<{ served: OptionedRun | undefined; cache: string }>;

/** A planned break, as far as the canary reads it: the file it stands in, its span, and the tests that entered its region. */
interface Planned {
  readonly row: { readonly each: { readonly region: { readonly file: string }; readonly tests: ReadonlyMap<string, NativeJourneyCase> } };
  readonly cut: Cut;
  readonly block: Block;
}

/** Why a break has no verdict where nothing the command started read its file. */
export const UNREAD = 'no process the command started read the file, so the break was not run';

/** What the canary said, and how long its run took. */
interface Said {
  /** Why it vouched for no survivor: it could not start, no process read its files, its run was still going at its deadline, or a test survived the throw or left no record of its end. Absent when every judged test stopped. */
  readonly silence?: string;
  /** Milliseconds its run took, when it ended on its own: a run on text the checkout does not hold, so cold. */
  readonly took?: number;
  /** Why no break can be judged by a run either: no process read a broken file, or every judged test passed and none ran over the text this run was served, with no other run beside it. */
  readonly barren?: string;
}

/**
 * Throw first thing in each function around a planned break's region, or as
 * the module loads where no function holds it, in one run: every judged test
 * that stops on that vouches for the record. The breaks run whatever it says,
 * unless it says that none can be judged.
 */
export async function canaryOf(ran: Ran, root: string, file: string, planned: readonly Planned[], judged: ReadonlySet<string>, policy: ExtremePolicy): Promise<Said> {
  const entering = new Map<string, { cut: Cut; module: string; spans: Block[] }>();
  const tests = new Map<string, NativeJourneyCase>();
  for (const { row: { each }, cut, block } of planned) {
    const held = entering.get(cut.path) ?? { cut, module: each.region.file, spans: [] };
    held.spans.push(block);
    entering.set(cut.path, held);
    for (const [testName, test] of each.tests) if (judged.has(testName)) tests.set(testName, test);
  }
  // A throw at load fails a runner's whole file before any case runs, and leaves no case's end to read: each judged test is made to fail inside its own run, in the function it entered, or at its end where only its file's load entered it.
  const files = Object.fromEntries([...entering].map(([path, { cut, spans }]) => [path, enteredThrows(path, cut.source, cut.blocks, spans, CANARY)]));
  const modules = (paths: Iterable<string>): string => [...paths].map((path) => entering.get(path)!.module).sort(codeUnitOrder).join(', ');
  // The first run on new text pays a cold start no earlier run measured, so it has the bound of a run nothing timed.
  const begun = performance.now();
  const { served, cache } = await ran(files, policy.unbrokenDeadline);
  const took = performance.now() - begun;
  try {
    if (served === undefined) return { silence: 'the command could not be started' };
    if (served.late) return { silence: 'its run was still going at the deadline' };
    // A file a throw in another kept every test from reaching is unread, and the tests' ends still say whether the throw stopped them.
    if (served.unread.length === entering.size) return { silence: `no process the command started read ${modules(served.unread)}`, barren: UNREAD, took };
    // The canary is a break every judged test entered: one that stops on it shows a failure reaches its record.
    const broke = { files: new Set([...entering.values()].map(({ module }) => module)), alone: true };
    const ends = [...tests].map(([testName, test]) => {
      const { stopped, threw, over } = judgedBy(root, file, test, cache, 1, broke);
      // A test expected to fail passes on the throw, and its body's end in the record shows that the throw reached it.
      return { testName, stopped: threw === true || stopped, over };
    });
    const passed = ends.filter(({ stopped }) => stopped === false);
    if (passed.length > 0 && passed.length === ends.length && passed.every(saysNothing)) return { barren: 'no test ran over its own run\'s text of the file, as when a server was up before the ask, so the break was not run', took };
    const names = (some: typeof ends): string => some.map(({ testName }) => testName).join('; ');
    // A test may expect the throw, or the code it calls may catch it: its pass says nothing of a break it survives, and a break it stops is stopped all the same.
    if (passed.length > 0) return { silence: `with ${modules(entering.keys())} made to throw where they entered ${entering.size === 1 ? 'it' : 'them'}, ${names(passed)} still ended without stopping`, took };
    // A test whose run left no record of its end, or of the text it ran over, vouches for nothing: only a stop the record holds says a failure reaches it.
    const silent = ends.filter(saysNothing);
    if (silent.length === 0) return { took };
    const unended = silent.filter(({ stopped }) => stopped === undefined);
    return { silence: unended.length > 0 ? `its run left no record of how ${names(unended)} ended` : `its run left no record that ${names(silent)} ran over its text`, took };
  } finally {
    await rm(cache, { recursive: true, force: true });
  }
}
