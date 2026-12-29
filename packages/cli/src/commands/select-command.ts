/**
 * The half of `variance select` with a disk, a subprocess and a snapshot in it.
 *
 * The decision is next door in [`select.ts`](./select.ts), a pure function over
 * a reading. This is what has to happen before it can be asked: find the
 * journal, learn the commit its line ranges are coordinates in, walk git for the
 * diff, and read the snapshot. The split is the one every narrowing in this
 * package uses, and it matters most here — the rules this command ships are the
 * ones that decide whether somebody else's suite runs, and they have to be
 * assertable with no cache, no repository and no tests.
 *
 * ## Configuration is optional
 *
 * Every other command that touches a store or a baseline refuses without
 * `variance.config.json`, because a run that guessed its subjects would observe
 * something nobody chose. This command has no subjects, and is asked by
 * repositories whose tests `vitest` or `jest` run and which may configure this
 * tool for nothing else. The root config is read when there is one, for what a
 * record is — the declared suites, and the share a suite is given to — and for
 * what each suite rests on before reach: its `before`, and the repository's.
 * A change anywhere those entries load runs the whole suite
 * ([`select-before.ts`](./select-before.ts)).
 *
 * The file graph is built over the whole checkout, because the answer is wrong
 * without it. A test that mocks a module ran that module's source to learn its
 * shape, so the recording holds it, but only the graph knows the mock is there.
 * The same graph answers a changed stylesheet or asset by the module that
 * imports it. No taint table is read beyond the mock reader, which runs unasked.
 *
 * The install is compared at the same point the diff is measured from, for
 * the reason `variance run --since` compares it: a bumped package changes no
 * line a test covered, so a diff that touched only the lockfile reaches nobody
 * the journal can see. A test that last ran before the journal's commit ran on
 * the install at that commit, so its install is compared from there. The graph
 * answers a bumped name by the measured files that import it, and a lockfile
 * that cannot be compared is named and changes no other answer.
 */

import { isTestCoverageFile, recordDigestAt } from '@variance-authority/sense/coverage';
import { oneRecord } from '../args.js';
import { OperatorError } from '../exit.js';
import { recordHeld } from './mainline-selected.js';
import { budgetedSuite } from './select-budget.js';
import { withCases } from './select-cases.js';
import { explainedOutput } from './select-explain.js';
import { handReading, handedReading, queueAnswer, queueIdentity } from './select-hand.js';
import { handedChange, journeyAsked } from './select-handed.js';
import type { Leg } from './select-leg.js';
import { besideMainline, entered, readOnce, selectionOnce, type Cutting } from './select-recorded.js';
import type { SuiteReading, SuiteRequest } from './select-suite.js';
import { selectionOf } from './select-tested-state.js';
import { testedDecision } from './select-tested.js';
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
  return await readSuite(request);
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
  const named = request.record ?? request.execution;
  const found: FoundRecord = named === undefined ? await recordedOrMainline(request) : { at: named, held: await recordHeld(named) };
  const queue = request.hand === undefined || request.ranAt === undefined
    ? undefined : await queueIdentity(request.hand, request, named === undefined ? found.suite ?? null : undefined);
  const read = found.held ? digestOf(found.at) : undefined;
  // A journey file is no suite's record, so a suite beside it names whose settings read the change.
  if (read !== undefined) oneRecord(request.suite, request.execution, '--execution');
  const patch = await handedChange(request);
  if (request.execution !== undefined && found.held && read === undefined) journeyAsked(patch, request);
  const { root, since, ranAt, suite } = request;
  const noGit = request.noGit === true;
  const once = await besideMainline(readOnce({
    root, noGit,
    ...(suite === undefined ? {} : { suite }),
    ...(named === undefined ? { located: found.at } : { execution: named }),
    ...(patch === undefined ? {} : { patch }),
    ...(since === undefined ? {} : { since }),
  }, cutting, found.source), found.at, root, suite);
  const ordinary = { ...selectionOnce(once, cutting)!, ...(read === undefined ? {} : { read }) };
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
  const lines = request.grain === 'case' ? entered(once, ordinary) : undefined;
  return lines === undefined ? answer
    : await withCases(answer, found.at, { whole: [...ordinary.whole], because: ordinary.reading.causes ?? [] }, lines);
}

/** The planner's reading, cut to this shard's leg. */
async function handedSuite(file: string, request: SuiteRequest, cutting: Cutting): Promise<SuiteReading> {
  const held = await handedReading(file);
  if ('queue' in held) return await queueAnswer(file, request, held);
  const { once, read } = held;
  const reading = selectionOnce(once, cutting);
  if (reading === undefined) {
    throw new OperatorError(`the reading this shard was handed, ${file}, was made without \`--at-distance\`, so it cannot cut a leg by distance: hand one \`variance shards --since … --at-distance 0- --hand\` wrote`);
  }
  if (request.ranAt !== undefined) {
    throw new OperatorError(`the reading this shard was handed, ${file}, lacks the planner's merge queue decision`);
  }
  return { ...reading, handed: true, ...(read === undefined ? {} : { read }) };
}

/** Which record was read, or nothing where the file is no snapshot: the selection says so itself. */
function digestOf(at: string): string | undefined {
  try {
    return isTestCoverageFile(at) ? recordDigestAt(at) : undefined;
  } catch {
    return undefined;
  }
}
