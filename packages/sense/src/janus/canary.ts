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
import type { ExtremePolicy } from './extreme-policy.js';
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

/**
 * What the canary says: every file a planned break stands in is made to throw
 * first thing in each function around a region of it a planned break stands
 * in, or as it loads where no function holds the region, all in one run, and
 * every judged test that stops on that vouches for the record. A canary that
 * could not start, whose files no process read, or that was still
 * running at its deadline, or a run where a test survived the throw or left no
 * record of its end, says nothing either way: the breaks run, and why it said
 * nothing is returned for the answer to name. Undefined when it vouched for the
 * record: every judged test stopped.
 */
export async function canaryOf(ran: Ran, root: string, file: string, planned: readonly Planned[], judged: ReadonlySet<string>, deadline: number, policy: ExtremePolicy): Promise<string | undefined> {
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
  const { served, cache } = await ran(files, deadline);
  try {
    if (served === undefined) return 'the command could not be started';
    if (served.late) return 'its run was still going at the deadline';
    // A file a throw in another kept every test from reaching is unread, and the tests' ends still say whether the throw stopped them.
    if (served.unread.length === entering.size) return `no process the command started read ${modules(served.unread)}`;
    // The canary is a break every judged test entered: one that stops on it shows a failure reaches its record.
    const said = [...tests].map(([testName, test]) => {
      const { stopped, threw } = judgedBy(root, file, test, cache);
      // A test expected to fail passes on the throw, and its body's end in the record shows that the throw reached it.
      return [testName, policy.verdict({ stopped: threw === true || stopped, entered: true })] as const;
    });
    const passed = said.filter(([, verdict]) => verdict === 'survived').map(([testName]) => testName);
    if (passed.length === 0) {
      // A test whose run left no record of its end vouches for nothing: only a stop the record holds says a failure reaches it.
      const silent = said.filter(([, verdict]) => verdict !== 'noticed' && verdict !== 'proven' && verdict !== 'failed').map(([testName]) => testName);
      return silent.length === 0 ? undefined : `its run left no record of how ${silent.join('; ')} ended`;
    }
    // A test may expect the throw, or the code it calls may catch it: its pass says nothing of a break it survives, and a break it stops is stopped all the same.
    return `with ${modules(entering.keys())} made to throw where they entered ${entering.size === 1 ? 'it' : 'them'}, ${passed.join('; ')} still ended without stopping`;
  } finally {
    await rm(cache, { recursive: true, force: true });
  }
}
