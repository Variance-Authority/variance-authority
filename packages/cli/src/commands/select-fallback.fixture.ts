/**
 * What the imports answer, for each test and each part of a change the record
 * does not.
 *
 * Every part is asked of the best evidence there is for it, and by itself: the
 * record for a test it holds, the imports for a test it does not and for every
 * test when there is no record or git cannot write the diff from it, and the
 * lockfiles for a moved package, whose importers count as changed whole. What
 * none of them answers, such as a file the index does not hold or an install
 * that cannot be compared, selects nothing, is named, and takes nothing from
 * the other parts' answers. A test runs only for a reason, on a laptop and in
 * CI alike, and the source index is built where none is kept. A change to what
 * the suite declares in `before` still runs the whole suite, because that is
 * declared, not a doubt. When no diff can be read from any base there is
 * nothing to select by, and the command refuses. The tests left are skipped and
 * named, and a skipped file keeps its stand; the run on the mainline that asks
 * for no selection is where a test only it reaches fails (ADR-0106).
 */

import { existsSync } from 'node:fs';
import { isCI } from 'ci-info';
import { askCoverageFile, isTestCoverageFile } from '@variance-authority/sense/coverage';
import { changedLines } from '@variance-authority/sense/change';
import { affectedBy, idOf, nodesOfKind, RUNTIME_EDGES, trailOf, type Relations, type Traversal } from '@variance-authority/core/relate';
import { codeUnitOrder } from '@variance-authority/core/segment';
import { chooseByImports, preconditionDistance, unrecordedByImports, type ExecutionNarrowing, type SelectionCause, type TestDistance } from '@variance-authority/sense/narrowing';
import { OperatorError } from '../exit.js';
import { diffPoint, diffSince, topLevel } from './since.js';
import { selectMainline } from './mainline-selected.js';
import { installDiff, installDiffOfPatch, withoutManifests, type InstallDiff } from './installed.js';
import { beyondOf, compared, installReached } from './select-beyond.js';
import { unreachedInstall, unreachedSays, type Group, type GroupAnswer } from './select-groups.fixture.js';
import { restingOf, suiteIgnore, type Resting } from './select-before.js';
import { handedChange } from './select-handed.js';

const isHanded = ({ change, diff }: SuiteRequest): boolean => change !== undefined || diff !== undefined;
import { indexUpToCheckout, relationsFor } from './source-graph.js';
import type { SuiteRequest } from './select-suite.js';
import type { TestSelection } from './select.js';

/** What the change reaches by imports, which `fellTo` chooses the test files from, and what is said of its install. */
export interface FallbackAnswer extends Omit<Parameters<typeof chooseByImports>[0], 'from'> {
  readonly says?: readonly string[];
}

/** A diff, and the commit it was read from; a patch handed in names none. */
interface ReadChange {
  readonly diff: string;
  readonly base?: string;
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
  /** What is said of those left. */
  readonly note?: string;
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
  const held = [...narrowing.whole, ...narrowing.entered, ...(narrowing.incomplete ?? [])];
  const { traversal } = affectedBy(relations, changed, { through: RUNTIME_EDGES });
  const files = nodesOfKind(relations, 'file');
  const nameOf = (id: number): string => relations.names[id]!;
  const { reached, left, note } = unrecordedByImports(files.map(nameOf), held, files.filter((id) => traversal.mask[id] === 1).map(nameOf));
  const found = trailsOf(relations, traversal, reached);
  return {
    narrowing: found.length === 0 ? narrowing : {
      ...narrowing,
      incomplete: [...(narrowing.incomplete ?? []), ...reached].sort(codeUnitOrder),
      because: [...(narrowing.because ?? []), ...found.map(causeOf)],
    },
    distances: found.map(distanceOf),
    reached,
    left,
    ...(note === undefined ? {} : { note }),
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

/** Those of `tests` the walk reached: changed themselves, or importing a changed file. */
function trailsOf(relations: Relations, traversal: Traversal, tests: readonly string[]): readonly ReachedTest[] {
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
  const { traversal } = affectedBy(relations, changed, { through: RUNTIME_EDGES });
  const found = trailsOf(relations, traversal, [...new Set([...tests, ...narrowing.entered, ...narrowing.whole])]);
  return {
    ...answer,
    narrowing: { ...narrowing, entered: found.map(({ test }) => test), because: found.map(causeOf) },
    distances: found.map(distanceOf),
  };
}

/**
 * `groups`, with the change from the mainline's merge base, or `since`, as the
 * changed files of each group git could not write a diff for, else the change
 * from the journal's commit, the nearest one it can write.
 */
export async function withFallbackChange(groups: readonly Group[], root: string, since: string | undefined): Promise<readonly Group[]> {
  if (groups.every((group) => group.diff !== undefined)) return groups;
  const read = await changeSince(root, since);
  const found = read === undefined ? { changed: groups[0]!.changed } : { changed: [...changedLines(read.diff).keys()], base: read.base };
  return groups.map((group) => (group.diff === undefined ? { ...group, ...found } : group));
}

/** What the selection already read when it declined: the changed files, and the graph once it was built. */
export interface Held {
  readonly changed: readonly string[];
  readonly relations?: Relations;
}

/**
 * The imports' answer for a reading declined for the reason `declined`, or the changed files the suite rests on, which run the whole suite, with the change they were read from. A change not yet read is the
 * patch handed in, or the diff from `--since`, else from `HEAD`'s merge base
 * with the mainline, so committed work counts, else, outside CI, from `HEAD`:
 * CI's change is committed, so there `HEAD` would read as no change. A `--since`
 * that cannot be read is refused, never read from another base, and so is a
 * change no base gives. The test files the `record` holds count whatever their
 * names say.
 */
export async function fallbackAnswer(
  request: SuiteRequest,
  declined: string,
  held?: Held,
  record?: string,
): Promise<FallbackAnswer | (Required<Pick<Resting, 'whole'>> & { readonly changed: readonly string[] })> {
  const root = (await topLevel(request.root)) ?? request.root;
  const read: ReadChange | undefined = held !== undefined ? undefined : isHanded(request) ? { diff: await handedChange(request) } : await changeSince(root, request.since);
  const changed = held?.changed ?? (read === undefined ? undefined : [...changedLines(read.diff).keys()]);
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
  // Two lockfiles and the graph say what a moved package reaches, so no record is needed for it.
  const install = read === undefined ? undefined : await installOf(root, read, changed);
  const uncompared = unreachedInstall(install, stale);
  const beyond = beyondOf(relations, install);
  const moved = [...changed, ...beyond.files];
  // A reading that declined before it looked at what the suite rests on has not said, so it is asked here.
  const { whole } = await restingOf(root, request.suite, moved, await suiteIgnore(root, request.suite));
  if (whole !== undefined) return { whole, changed };
  const { files, missing } = affectedBy(relations, moved, { through: RUNTIME_EDGES });
  const unheld = [...withoutManifests(missing, uncompared === undefined ? compared(install)?.manifests ?? [] : []), ...beyond.unplaced];
  const from = read?.base === undefined ? 'before the patch' : `at ${/^[0-9a-f]{40}$/u.test(read.base) ? read.base.slice(0, 12) : read.base}`;
  const says = [
    ...(uncompared === undefined ? [] : [unreachedSays(uncompared)]),
    ...installReached(new Map([[undefined, install]]), new Map([[undefined, beyond]]), () => from)?.says ?? [],
  ];
  return {
    files: nodesOfKind(relations, 'file').map((id) => relations.names[id]!),
    ...recordedTests(record),
    reached: [...new Set(files)].sort(codeUnitOrder),
    unheld: [...new Set(unheld)].sort(codeUnitOrder),
    unchanged: changed.length === 0,
    ...(stale === undefined ? {} : { stale }),
    ...(says.length === 0 ? {} : { says }),
  };
}

/** What the change moved in the install, read from the patch or from the commit the change was. */
async function installOf(root: string, { diff, base }: ReadChange, changed: readonly string[]): Promise<InstallDiff | undefined> {
  return base === undefined ? await installDiffOfPatch(diff, root) : await installDiff(await diffPoint(base, [], root), changed, root);
}

/** The diff from `since`, or, unasked, from the mainline fork, else, outside CI, `HEAD`; a `since` it cannot read is refused. */
async function changeSince(root: string, since: string | undefined): Promise<Required<ReadChange> | undefined> {
  if (since === undefined) {
    const fork = await mainlineFork(root);
    for (const base of [...(fork === undefined ? [] : [fork]), ...(isCI ? [] : ['HEAD'])]) {
      const diff = await diffSince(base, [], undefined, { cwd: root });
      if (diff !== undefined) return { diff, base };
    }
    return undefined;
  }
  const diff = await diffSince(since, [], undefined, { cwd: root });
  if (diff === undefined) {
    throw new OperatorError(
      `\`--since ${since}\` could not read what changed. Reading it from another base would select for a change you did not ask about, so it refuses instead. Check that the ref exists, and in a shallow clone fetch it.`,
    );
  }
  return { diff, base: since };
}

/** The test files `record` holds, and those it holds only in part, or none when it is no record or holds no coverage. */
function recordedTests(record: string | undefined): Pick<FallbackAnswer, 'tests' | 'partial'> {
  const none = { tests: [], partial: [] };
  if (record === undefined || !existsSync(record) || !isTestCoverageFile(record)) return none;
  try {
    return askCoverageFile(record, (view) => {
      const tests = Array.from(view.testPath.all(), (path) => view.string(path));
      return { tests, partial: tests.filter((_, test) => view.testComplete.at(test) !== 1) };
    });
  } catch {
    return none;
  }
}

/** `HEAD`'s merge base with the mainline selected for this checkout, when one is. */
export async function mainlineFork(root: string): Promise<string | undefined> {
  const chosen = await selectMainline(root);
  return 'unconfigured' in chosen ? undefined : chosen.named?.base;
}

/** A widened reading, fallen to the imports' answer: it skips what they left, and says why the record could not answer. */
export function fellTo(selection: TestSelection, answer: FallbackAnswer): TestSelection {
  const { widened, ...rest } = selection;
  const { says = [], ...reach } = answer;
  const { selected, left, because, notes } = chooseByImports({ ...reach, from: widened! });
  return {
    ...rest,
    skip: left,
    // No evidence, no test: a file the seam discovers that no changed file reaches is not selected.
    only: [...new Set([...answer.reached, ...answer.partial])].sort(codeUnitOrder),
    fell: { rung: 'importers', from: widened!, left, selected },
    because,
    notes: [...says, ...notes, ...selection.notes],
  };
}
