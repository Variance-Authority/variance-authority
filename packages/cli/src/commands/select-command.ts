/** Locate the suite record, ask the native selector, and hand the answer to the runner or CLI. */

import { isTestCoverageFile, recordDigestAt } from '@variance-authority/sense/coverage';
import { encodeAsSetExecutionIndex } from '@variance-authority/sense/execution';
import { enteredSelectionLines, selectionJourneyConversion } from '@variance-authority/sense/suites';
import { isCI } from 'ci-info';
import { resolve } from 'node:path';
import { oneRecord } from '../args.js';
import { OperatorError } from '../exit.js';
import { readExecutionIndex } from './execution-input.js';
import { recordHeld } from './mainline-selected.js';
import { budgetedSuite } from './select-budget.js';
import { withCases } from './select-cases.js';
import { explainedOutput } from './select-explain.js';
import { handReading, handedReading, queueAnswer, queueIdentity } from './select-hand.js';
import { handedChange } from './select-handed.js';
import type { Leg } from './select-leg.js';
import { readOnce, selectionOnce, type Cutting } from './select-recorded.js';
import type { SuiteReading, SuiteRequest } from './select-suite.js';
import { selectionOf } from './select-tested-state.js';
import { testedDecision } from './select-tested.js';
import { withUntested } from './select-untested.js';
import { formatSelection, selectionNotes, type SelectFormat } from './select.js';
import { recordedOrMainline, type FoundRecord } from './suite-base.js';

/** What `variance select` was asked for, once the flags are off the command line. */
export interface SelectRequest {
  readonly cwd: string;
  /** `--since <ref>`: where to measure from when the journal names no commit of its own. */
  readonly since?: string;
  /** `explain` reads the selection by hops for an agent, and is no runner's input (`select-explain.ts`). */
  readonly format: SelectFormat | 'explain';
  readonly noGit?: boolean;
  /** `--execution <file>`: a journey file to read instead of the recorded journal. */
  readonly execution?: string;
  /** `--diff <patch>`: the change, handed in; `-` is stdin. */
  readonly diff?: string;
  /** `--suite <name>`: whose record is read, when more than one suite is declared. */
  readonly suite?: string;
  /** `--at-distance <hops>`: one leg of the selection, by import hops from the change. */
  readonly atDistance?: Leg;
  /** `--ran-at <commit>`: the pull request's tested tree, which a merge queue merged onto `since`. */
  readonly ranAt?: string;
}

/**
 * The two streams, kept apart by the caller that writes them.
 *
 * Returned as a pair rather than written here, so the whole command is one
 * value a test can read — and so that nothing in the reading can reach stdout
 * by accident, which is the property the skip list rests on.
 */
export interface SelectOutput {
  /** Skip data, and nothing else. */
  readonly out: string;
  /** Everything a person needs and no runner may parse. */
  readonly err: string;
}

/** Read the journal against what has changed, and say what may be skipped. */
export async function selectOutput(request: SelectRequest): Promise<SelectOutput> {
  const { cwd, format, ...asked } = request;
  if (format === 'explain') return await explainedOutput({ root: cwd, ...asked }, selectSuite);
  const { reading } = await selectSuite({ root: cwd, ...asked });
  return { out: formatSelection(reading, format, cwd), err: deprecated(format) + selectionNotes(reading) };
}

/**
 * The two runner formats hand a selection to a runner on its command line,
 * which a large one outgrows; the seam takes it in memory instead (spec 0098).
 * They print this for one minor release, then go without an alias.
 */
function deprecated(format: SelectFormat): string {
  if (format !== 'vitest' && format !== 'jest') return '';
  return (
    `\`--format ${format}\` is deprecated: set VARIANCE_AUTHORITY_SINCE, and a config wrapped by \`withTestSelection\` ` +
    'drops the skipped files inside the runner, with no path on its command line\n'
  );
}

/**
 * The selection, as the sets a runner acts on and the reading `variance select`
 * prints. Every caller asks this one function: the command, and each seam that
 * drops the files in `skip` inside its runner.
 */
export async function selectSuite(request: SuiteRequest): Promise<SuiteReading> {
  if (request.budget !== undefined) {
    const handoff = request.reading ?? request.hand;
    if (handoff !== undefined && request.ranAt !== undefined) {
      throw new OperatorError(`the merge queue reading ${handoff} cannot use a local test budget`);
    }
    return await budgetedSuite({ ...request, budget: request.budget }, selectSuite);
  }
  return withUntested(await readSuite(request));
}

/** Read the change and its queue decision, or use the ones the planner handed on. */
async function readSuite(request: SuiteRequest): Promise<SuiteReading> {
  const waves = request.beneath === true || (request.reading !== undefined && request.placeAtDistance !== undefined);
  const cutting: Cutting = {
    ...(request.atDistance === undefined ? {} : { leg: request.atDistance }),
    ...(waves ? { partition: true } : {}),
    ...(waves && request.placeAtDistance !== undefined ? { placing: request.placeAtDistance } : {}),
  };
  if (request.reading !== undefined) return await handedSuite(request.reading, request, cutting);
  const explicit = request.record ?? request.execution;
  const named = explicit === undefined ? undefined : resolve(request.root, explicit);
  const found: FoundRecord = named === undefined ? await recordedOrMainline(request) : { at: named, held: await recordHeld(named) };
  const queue = request.hand === undefined || request.ranAt === undefined
    ? undefined : await queueIdentity(request.hand, request, named === undefined ? found.suite ?? null : undefined);
  const read = found.held ? digestOf(found.at) : undefined;
  // A journey file is no suite's record, so a suite beside it names whose settings read the change.
  if (read !== undefined) oneRecord(request.suite, request.execution, '--execution');
  const patch = await handedChange(request);
  let journey: Uint8Array | undefined;
  if (named !== undefined && read === undefined) {
    const conversion = selectionJourneyConversion(named, patch, request.since !== undefined, request.atDistance !== undefined);
    if (conversion.refused !== undefined) throw new OperatorError(conversion.refused);
    if (conversion.needed) journey = encodeAsSetExecutionIndex(await readExecutionIndex(named));
  }
  const { root, since, ranAt, suite } = request;
  const noGit = request.noGit === true;
  const once = await readOnce({
    root, noGit, ci: isCI,
    ...(suite === undefined ? {} : { suite }),
    ...(named === undefined ? { located: found.at } : { execution: named }),
    ...(patch === undefined ? {} : { patch }),
    ...(journey === undefined ? {} : { journey }),
    ...(since === undefined ? {} : { since }),
  }, cutting, found.source);
  const selected = selectionOnce(once, cutting)!;
  const ordinary = { ...selected.suite, ...(read === undefined ? {} : { read }) };
  const decision = ranAt === undefined || since === undefined ? undefined
    : await testedDecision({ root, since, ranAt, suite, noGit }, ordinary, selectSuite);
  const answer = decision === undefined ? ordinary : selectionOf(decision, ordinary);
  if (request.hand !== undefined) {
    const { reading, whole } = answer;
    await handReading(request.hand, {
      ...(queue === undefined ? { once } : { queue: { identity: queue, reading, whole: [...whole] } }),
      ...(read === undefined ? {} : { read }),
    }, request.placementRead);
  }
  const lines = request.grain === 'case' ? enteredSelectionLines(selected.answer) : undefined;
  return lines === undefined ? answer
    : await withCases(answer, found.at, { whole: [...ordinary.whole], because: ordinary.reading.causes ?? [] }, lines);
}

/** The planner's reading, cut to this shard's leg. */
async function handedSuite(file: string, request: SuiteRequest, cutting: Cutting): Promise<SuiteReading> {
  const held = await handedReading(file);
  if ('queue' in held) return await queueAnswer(file, request, held);
  const { once, read } = held;
  const picked = selectionOnce(once, cutting);
  if (picked === undefined) {
    throw new OperatorError(`the reading this shard was handed, ${file}, was made without \`--at-distance\`, so it cannot cut a leg by distance: hand one \`variance shards --since … --at-distance 0- --hand\` wrote`);
  }
  if (request.ranAt !== undefined) {
    throw new OperatorError(`the reading this shard was handed, ${file}, lacks the planner's merge queue decision`);
  }
  return { ...picked.suite, handed: true, ...(read === undefined ? {} : { read }) };
}

/** Which record was read, or nothing where the file is no snapshot: the selection says so itself. */
function digestOf(at: string): string | undefined {
  try {
    return isTestCoverageFile(at) ? recordDigestAt(at) : undefined;
  } catch {
    return undefined;
  }
}
