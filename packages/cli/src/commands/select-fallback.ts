/**
 * What a selection runs when the record cannot answer: the test files that
 * import a changed file, by the source index.
 *
 * A test runs only for a reason, so a doubt adds none. No journal, no coverage,
 * a diff from the record git cannot produce, an install it cannot compare and
 * nothing recorded whole all read the imports, on a laptop and in CI alike,
 * building the source index where none is kept. A changed file the index does
 * not hold, a lockfile among them, selects nothing and is named. A change to
 * what the suite declares in `before` still runs the whole suite, because that
 * is declared, not a doubt. When no diff can be read from any base there is
 * nothing to select by, and the command refuses. The tests left are skipped and
 * named, and a skipped file keeps its stand; the run on the mainline that asks
 * for no selection is where a test only it reaches fails (ADR-0106).
 */

import { existsSync } from 'node:fs';
import { isCI } from 'ci-info';
import { askCoverageFile, isTestCoverageFile } from '@variance-authority/sense/coverage';
import { changedLines } from '@variance-authority/sense/change';
import { affectedBy, idOf, nodesOfKind, RUNTIME_EDGES, trailOf, type Relations } from '@variance-authority/core/relate';
import { codeUnitOrder } from '@variance-authority/core/segment';
import { isTestName, isTestPath } from '@variance-authority/sense/checkout';
import { preconditionDistance, type ExecutionNarrowing, type SelectionCause, type TestDistance } from '@variance-authority/sense/narrowing';
import { OperatorError } from '../exit.js';
import { diffSince, topLevel } from './since.js';
import { selectMainline } from './mainline-selected.js';
import type { Group, GroupAnswer } from './select-groups.js';
import { restingOf, suiteIgnore, type Resting } from './select-before.js';
import { handedChange, isHanded } from './select-journey.js';
import { indexUpToCheckout, relationsFor } from './source-graph.js';
import type { SuiteRequest } from './select-suite.js';
import type { SelectGround } from './select.js';
import { many } from './prose-counts.js';
import type { TestSelection } from './select.js';

/** What the imports selected, what they left, and what they could not place. */
export interface FallbackAnswer {
  readonly rung: 'importers';
  /** Nothing changed, so there was nothing to import. */
  readonly unchanged: boolean;
  readonly selected: readonly string[];
  readonly left: readonly string[];
  /** Every file a changed file reaches, a test the graph cannot name by its name among them: the runner's discovery says which are tests. */
  readonly reached: readonly string[];
  /** The changed files the source index does not hold, which select nothing. */
  readonly unheld: readonly string[];
  /** Why the source index could not be brought up to the checkout, when it could not: the imports are read as it stands. */
  readonly stale?: string;
}

/** What the imports are asked: the changed files, from the top of the checkout, and what it already knows. */
export interface FallbackQuestion {
  readonly relations: Relations;
  readonly changed: readonly string[];
  /** The test files the record holds whole, which the graph may not name as tests. */
  readonly whole: readonly string[];
}

/** The test files that import a changed file, and every other test file left. */
export function importersOf(question: FallbackQuestion): FallbackAnswer {
  const { relations, changed } = question;
  const { files, missing } = affectedBy(relations, changed, { through: RUNTIME_EDGES });
  const universe = [
    ...new Set([
      ...nodesOfKind(relations, 'file').map((id) => relations.names[id]!).filter(isTestPath),
      ...question.whole,
    ]),
  ].sort(codeUnitOrder);
  const reached = new Set(files);
  return {
    rung: 'importers',
    unchanged: question.changed.length === 0,
    selected: universe.filter((test) => reached.has(test)),
    left: universe.filter((test) => !reached.has(test)),
    reached: [...reached].sort(codeUnitOrder),
    unheld: [...new Set(missing)].sort(codeUnitOrder),
  };
}

/** The test files a record does not hold, parted by the imports: those the change reaches, and those it leaves. */
export interface Unrecorded {
  /** The narrowing with the reached ones among its incomplete tests, each with the imports that reach it. */
  readonly narrowing: ExecutionNarrowing;
  /** How far the change travelled to each reached one, by imports. */
  readonly distances: readonly TestDistance[];
  /** The test files the change reaches by imports. */
  readonly reached: readonly string[];
  /** Those it does not. */
  readonly left: readonly string[];
}

/**
 * `narrowing`, with the imports answering for each test file its record does
 * not hold: one that imports a changed file runs, and any other is left. The
 * graph names tests of every suite, so what it leaves may be another suite's,
 * which skipping costs nothing. A file that only sits with the tests, and a
 * test the graph does not hold either, have no answer here and are in neither
 * list.
 */
export function unrecordedBy(relations: Relations, changed: readonly string[], narrowing: ExecutionNarrowing): Unrecorded {
  const held = new Set([...narrowing.whole, ...narrowing.entered, ...(narrowing.incomplete ?? [])]);
  const others = nodesOfKind(relations, 'file').map((id) => relations.names[id]!).filter((test) => !held.has(test) && isTestName(test));
  const found = reachedOf(relations, changed, others);
  const reached = found.map(({ test }) => test).sort(codeUnitOrder);
  const runs = new Set(reached);
  return {
    narrowing: found.length === 0 ? narrowing : {
      ...narrowing,
      incomplete: [...(narrowing.incomplete ?? []), ...reached].sort(codeUnitOrder),
      because: [...(narrowing.because ?? []), ...found.map(causeOf)],
    },
    distances: found.map(distanceOf),
    reached,
    left: others.filter((test) => !runs.has(test)).sort(codeUnitOrder),
  };
}

/** Why a source index stayed behind the checkout, and the changed files the record does not place either, which it therefore names. */
export function staleNote(stale: string | undefined, unplaced: readonly string[]): readonly string[] {
  return stale === undefined || unplaced.length === 0 ? [] : [`${stale}, and the record holds no measurement of ${unplaced.join(', ')}`];
}

/** A test file a change reaches, and the files the change came through, the changed one first. */
interface ReachedTest {
  readonly test: string;
  readonly trail: readonly string[];
}

/** Those of `tests` that are changed themselves or import a changed file. */
function reachedOf(relations: Relations, changed: readonly string[], tests: readonly string[]): readonly ReachedTest[] {
  const { traversal } = affectedBy(relations, changed, { through: RUNTIME_EDGES });
  return tests.flatMap((test) => {
    const id = idOf(relations, 'file', test);
    if (id === undefined || traversal.mask[id] !== 1) return [];
    return [{ test, trail: trailOf(traversal, id).map((step) => relations.names[step]!) }];
  });
}

function causeOf({ test, trail }: ReachedTest): SelectionCause {
  return { test, via: [trail.length === 1 ? { kind: 'precondition', name: test } : { kind: 'importer', trail }] };
}

function distanceOf({ test, trail }: ReachedTest): TestDistance {
  if (trail.length === 1) return preconditionDistance(test, test);
  return { test, bearing: trail.length === 2 ? 'direct' : 'transitive', hops: trail.length - 1, from: trail[0]!, trail };
}

/**
 * The answer of a group whose change the record cannot be read against: of
 * `tests`, or of every test the group's own `answer` holds, those that are
 * changed or import a file of `changed` are entered, and no other. A doubt adds
 * no test, so what the record would have entered does not count.
 */
export function importedOf(relations: Relations, changed: readonly string[], tests: readonly string[], answer?: GroupAnswer): GroupAnswer {
  const narrowing = answer?.narrowing ?? { whole: [], entered: [], unread: [], stale: [] };
  const found = reachedOf(relations, changed, [...new Set([...tests, ...narrowing.entered, ...narrowing.whole])]);
  return {
    ...answer,
    narrowing: { ...narrowing, entered: found.map(({ test }) => test), because: found.map(causeOf) },
    distances: found.map(distanceOf),
  };
}

/**
 * `groups`, with the change from the mainline's merge base, or `since`, as the
 * changed files of each group git could not write a diff for.
 */
export async function withFallbackChange(groups: readonly Group[], root: string, since: string | undefined): Promise<readonly Group[]> {
  if (groups.every((group) => group.diff !== undefined)) return groups;
  const diff = await changeSince(root, since);
  const changed = diff === undefined ? groups[0]!.changed : [...changedLines(diff).keys()];
  return groups.map((group) => (group.diff === undefined ? { ...group, changed } : group));
}

/** What the selection already read when it declined: the changed files, and the graph once it was built. */
export interface Held {
  readonly changed: readonly string[];
  readonly relations?: Relations;
}

/**
 * The imports' answer for a reading declined on `ground` for the reason `declined`, or the changed files
 * the suite rests on, which run the whole suite, with the change they were read from. A change not yet read is the
 * patch handed in, or the diff from `--since`, else from `HEAD`'s merge base
 * with the mainline, so committed work counts, else, outside CI, from `HEAD`:
 * CI's change is committed, so there `HEAD` would read as no change. A `--since`
 * that cannot be read is refused, never read from another base, and so is a
 * change no base gives. The test files the `record` holds count whatever their
 * names say.
 */
export async function fallbackAnswer(
  request: SuiteRequest,
  ground: SelectGround,
  declined: string,
  held?: Held,
  record?: string,
): Promise<FallbackAnswer | (Required<Pick<Resting, 'whole'>> & { readonly changed: readonly string[] })> {
  const root = (await topLevel(request.root)) ?? request.root;
  const diff = held !== undefined ? undefined : isHanded(request) ? await handedChange(request) : await changeSince(root, request.since);
  const changed = held?.changed ?? (diff === undefined ? undefined : [...changedLines(diff).keys()]);
  if (changed === undefined) {
    throw new OperatorError(
      isCI
        ? `${declined}, and git found no merge base with the mainline to read what changed from, so there is nothing to select by. ` +
          'Fetch the history the change starts from, as `fetch-depth: 0` does for `actions/checkout`, or name the commit with `--since`.'
        : `${declined}, and git could not read what changed from the mainline's merge base or from \`HEAD\` either, so there is nothing to select by. ` +
          'Run it in a git checkout, and in a shallow clone fetch the history the change starts from.',
    );
  }
  let relations = held?.relations ?? request.relations;
  let stale: string | undefined;
  if (relations === undefined) {
    stale = await indexUpToCheckout(root, false, !request.noGit);
    relations = await relationsFor(root, ['.'], [], [], request.noGit, changed);
  }
  // A reading that declined before it looked at what the suite rests on has not said, so it is asked here.
  const { whole } = await restingOf(root, request.suite, changed, await suiteIgnore(root, request.suite));
  if (whole !== undefined) return { whole, changed };
  const answer = importersOf({
    relations,
    changed,
    whole: [...(ground.kind === 'read' ? ground.narrowing.whole : []), ...recordedTests(record)],
  });
  return stale === undefined ? answer : { ...answer, stale };
}

/** The diff from `since`, or, unasked, from the mainline fork, else, outside CI, `HEAD`; a `since` it cannot read is refused. */
async function changeSince(root: string, since: string | undefined): Promise<string | undefined> {
  if (since === undefined) {
    const fork = await mainlineFork(root);
    const diff = fork === undefined ? undefined : await diffSince(fork, [], undefined, { cwd: root });
    return diff ?? (isCI ? undefined : await diffSince('HEAD', [], undefined, { cwd: root }));
  }
  const diff = await diffSince(since, [], undefined, { cwd: root });
  if (diff === undefined) {
    throw new OperatorError(
      `\`--since ${since}\` could not read what changed. Reading it from another base would select for a change you did not ask about, so it refuses instead. Check that the ref exists, and in a shallow clone fetch it.`,
    );
  }
  return diff;
}

/** The test files `record` holds, or none when it is no record or holds no coverage. */
function recordedTests(record: string | undefined): readonly string[] {
  if (record === undefined || !existsSync(record) || !isTestCoverageFile(record)) return [];
  try {
    return askCoverageFile(record, (view) => Array.from(view.testPath.all(), (path) => view.string(path)));
  } catch {
    return [];
  }
}

/** `HEAD`'s merge base with the mainline selected for this checkout, when one is. */
export async function mainlineFork(root: string): Promise<string | undefined> {
  const chosen = await selectMainline(root);
  return 'unconfigured' in chosen ? undefined : chosen.named?.base;
}

/** How many named tests a note lists before it counts the rest. */
const NAMED = 5;

/**
 * A widened reading, fallen to the imports' answer: it skips what they
 * left, says why the record could not answer, names the changed files that
 * select nothing, and the tests a later run takes.
 */
export function fellTo(selection: TestSelection, answer: FallbackAnswer): TestSelection {
  const { widened, ...rest } = selection;
  const total = answer.selected.length + answer.left.length;
  const named = answer.left.slice(0, NAMED).join(', ');
  const more = answer.left.length > NAMED ? `, and ${answer.left.length - NAMED} more` : '';
  const unheld = answer.unheld.slice(0, NAMED).join(', ');
  const beyond = answer.unheld.length > NAMED ? `, and ${answer.unheld.length - NAMED} more` : '';
  return {
    ...rest,
    skip: answer.left,
    // No evidence, no test: a file the seam discovers that no changed file reaches is not selected.
    only: answer.reached,
    fell: { rung: answer.rung, from: widened!, left: answer.left, selected: answer.selected },
    because: `${widened}, so imports chose: the test files that import the changed files, by the source index, ${answer.selected.length} of ${many(total, 'test file')}`,
    notes: [
      ...(answer.unchanged ? ['nothing changed, so no test file is selected; a run that asks for no selection runs every test file and makes the record'] : []),
      ...(answer.stale === undefined ? [] : [`${answer.stale}, so the imports are read as an earlier checkout left them`]),
      ...(answer.unheld.length === 0
        ? []
        : [
            `the source index does not hold ${many(answer.unheld.length, 'changed file')}, so ${answer.unheld.length === 1 ? 'it selects' : 'they select'} no test file; ` +
              `a file a test reads without importing it is named by a \`/// <depends>\` in the module that reads it: ${unheld}${beyond}`,
          ]),
      ...(answer.left.length === 0
        ? []
        : [
            `${many(answer.left.length, 'test file')} ${answer.left.length === 1 ? 'is' : 'are'} left, ` +
              `and ${answer.left.length === 1 ? 'keeps its' : 'each keeps its'} stand: ${named}${more}`,
          ]),
      ...selection.notes,
    ],
  };
}
