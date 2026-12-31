// compass: variance-authority.reach
/**
 * How a question reads the records a repository keeps: which record a suite's
 * question reads, what the mainline said when none was held, which suites a
 * question is asked of, and how each suite's refusal is kept beside the others'
 * answers. `covering` and `grow` ask different questions of a record, and both
 * read it here, so the fetch, the refusals and the suite order are one.
 */

import { declaredSuites, SUITE_KINDS, type DeclaredSuite, type SuiteKind } from '@variance-authority/sense/suites';
import { testCoverageFile } from '@variance-authority/sense/record-location';
import type { CoveringSource } from '../covering-args.js';
import { asOperator } from '../as-operator.js';
import { OperatorError, type RefusalKind } from '../exit.js';
import { recordOf } from './covering-frame.js';
import { recordedExecutionFile } from './execution-input.js';
import { GapRefusal, type EvidenceGap } from './evidence-gap.js';
import { graphOnce, type Graph } from './gap-selection.js';
import { recordedOrMainline, type FoundRecord } from './suite-base.js';
import { nothingRecorded, recordToRead } from './suite-record.js';
import { disagreement, TestFileRefusal, type Entered } from './covering-unloaded.js';

/** A suite whose record could not answer, and why. */
export interface SuiteRefusal {
  readonly suite: string;
  readonly kind: SuiteKind;
  /** Present when a program can act on the refusal: `unrecorded`, `unloaded` for a file the suite never loaded, `older` for one its record predates, or `test` for a test file. */
  readonly refused?: RefusalKind;
  readonly reason: string;
  /** The run that would answer the question the refusal leaves open, when one would (`evidence-gap.ts`). */
  readonly gap?: EvidenceGap;
  /** What the cases of a test file entered, under `test`, when the record could tell. */
  readonly entered?: Entered;
  /** The fact that disagrees with the kind the suite declares, when one does. */
  readonly disagrees?: string;
}

/**
 * The per-case index a question reads, and its snapshot and commit when it
 * says: the one `--execution` names, else the one beside the record `found`.
 */
export async function recordAt(
  request: CoveringSource,
  found: FoundRecord | undefined,
): Promise<{ readonly from: string; readonly record: Awaited<ReturnType<typeof recordOf>> }> {
  const from = request.execution ?? (await recordedExecutionFile(request.root, request.suite, found));
  const record = await recordOf(found === undefined ? request : { ...request, record: found.at }, from);
  return { from, record };
}

/** The record {@link recordedOrMainline} finds, as a reader of what ran opens it ({@link recordToRead}). */
export async function foundToRead(request: CoveringSource, options: Parameters<typeof recordedOrMainline>[1] = {}): Promise<FoundRecord> {
  const found = await recordedOrMainline(request, options);
  const at = await recordToRead(request.root, found.suite ?? request.suite, found.at);
  return at === found.at ? found : { ...found, at, held: true };
}

/** What the mainline answered when no record was held: why, and the only thing a reader can act on. */
export function missedSaid(found: FoundRecord | undefined): string | undefined {
  return found?.held === false ? found.source?.says : undefined;
}

/**
 * The suites a question is asked of, as declared. When it names a suite
 * explicitly, `selected` is its declaration. A `--suite` the root config does
 * not declare is refused here, where the refusal is the operator's, rather
 * than failing as a missing file.
 */
export function suitesToRead(request: Pick<CoveringSource, 'root' | 'suite' | 'execution'>): { readonly suites?: readonly DeclaredSuite[]; readonly selected?: DeclaredSuite } {
  if (request.execution !== undefined) return {};
  const declared = asOperator(() => declaredSuites(request.root));
  if (request.suite === undefined && declared !== undefined) return { suites: declared };
  asOperator(() => testCoverageFile(request.root, { suite: request.suite }));
  const selected = declared?.find((one) => one.name === request.suite);
  return selected === undefined ? {} : { selected };
}

/**
 * Ask every suite in turn, nearest first, over one file graph: each reads its own record, and
 * all of them the same checkout. A suite's refusal is its answer; when every
 * suite refuses for want of a record, the question is refused, with each
 * suite's gap joined.
 */
export async function askEach<T>(
  root: string,
  suites: readonly DeclaredSuite[],
  read: (suite: DeclaredSuite, graph: Graph) => Promise<T>,
  graph: Graph = graphOnce(root),
): Promise<readonly ((T & { readonly suite: string; readonly kind: SuiteKind }) | SuiteRefusal)[]> {
  const answers: ((T & { readonly suite: string; readonly kind: SuiteKind }) | SuiteRefusal)[] = [];
  for (const one of nearestFirst(suites)) {
    const named = { suite: one.name, kind: one.kind };
    try {
      answers.push({ ...named, ...(await read(one, graph)) });
    } catch (error) {
      if (!(error instanceof OperatorError)) throw error;
      const entered = error instanceof TestFileRefusal ? error.entered : undefined;
      const disagrees = disagreement(one.kind, entered);
      answers.push({
        ...named,
        ...(error.kind === undefined ? {} : { refused: error.kind }),
        reason: error.message,
        ...(error instanceof GapRefusal ? { gap: error.gap } : {}),
        ...(entered === undefined ? {} : { entered }),
        ...(disagrees === undefined ? {} : { disagrees }),
      });
    }
  }
  const refusals = answers.filter((answer): answer is SuiteRefusal => 'reason' in answer);
  if (refusals.length === answers.length && refusals.every((answer) => answer.refused === 'unrecorded')) {
    const refused = nothingRecorded(root, suites.map((one) => one.name));
    const gap = joined(refusals.flatMap((answer) => (answer.gap === undefined ? [] : [answer.gap])));
    throw gap === undefined ? refused : new GapRefusal(refused.message, { kind: 'unrecorded', gap });
  }
  return answers;
}

/**
 * The gaps of suites none of which recorded a run, as one: each suite's fetch,
 * and one first run of every suite the share does not hold.
 */
function joined(gaps: readonly EvidenceGap[]): EvidenceGap | undefined {
  const [first] = gaps;
  if (first === undefined) return undefined;
  const wired = gaps.flatMap((gap) => (gap.run === undefined ? [] : [gap.run.suite]));
  const named = wired.filter((suite) => suite !== undefined);
  const run = wired.length === 0 ? undefined : named.length > 1 ? { suites: named } : named.length === 1 ? { suite: named[0]! } : {};
  const { run: _, cost: __, ...rest } = first;
  return { ...rest, ...(run === undefined ? {} : { run }), next: gaps.flatMap((gap) => gap.next) };
}

/**
 * The declared suites in the order the kinds are listed, unit first, and by
 * name within a kind. The reader asks which tests judge a change, and the
 * nearest judge is the one run first; a suite named `chromium` sorting ahead
 * of `unit` would bury the unit tests under every end-to-end journey.
 */
export function nearestFirst(declared: readonly DeclaredSuite[]): readonly DeclaredSuite[] {
  return [...declared].sort((a, b) => SUITE_KINDS.indexOf(a.kind) - SUITE_KINDS.indexOf(b.kind));
}
