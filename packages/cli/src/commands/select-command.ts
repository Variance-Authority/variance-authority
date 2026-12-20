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
 * that cannot be compared declines to narrow.
 */

import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type { CommitRuns, ExecutionNarrowing, Stand, StandQuestion, StandReading } from '@variance-authority/sense/test-selection';
import { OperatorError } from '../exit.js';
import { handReading, handedReading, queueAnswer, queueIdentity } from './select-hand.js';
import { installDiffs, installDiffOfPatch, ranOn, withoutManifests, type InstallDiff } from './installed.js';
import { beyondOf, compared, installReached } from './select-beyond.js';
import { budgetedSuite } from './select-budget.js';
import { explainedOutput } from './select-explain.js';
import { journeyAgainst, recordAgainst, recordPerStand } from './resources.js';
import { commitPoint, diffPoint, diffSince, diffToTree, gitIn, topLevel } from './since.js';
import { everyTest, groupsOf, hitNote, suiteHit, unreadHits, type Group } from './select-groups.js';
import { many } from './prose-counts.js';
import { restingOf } from './select-before.js';
import { withCases } from './select-cases.js';
import { handedChange, isHanded, journeyReading } from './select-journey.js';
import type { Leg } from './select-leg.js';
import { localAnswer, type Held } from './select-local.js';
import { leftToMainline, markdownOnly, readByNoTest, type MarkdownOnly } from './select-markdown.js';
import { suiteOf, type SuiteReading, type SuiteRequest } from './select-suite.js';
import { selectionOf } from './select-tested-state.js';
import { testedDecision } from './select-tested.js';
import { probesGap, probesNote } from './probes-gap.js';
import { fetchable } from './execution-input.js';
import { indexUpToCheckout, relationsFor } from './source-graph.js';
import { recordHeld } from './mainline-selected.js';
import { recordedOrMainline, type FoundRecord } from './suite-base.js';
import { oneRecord } from '../args.js';
import { namedSuite, ownRecord } from './suite-record.js';
import { headOf } from '../share-lines.js';
import {
  formatSelection,
  withEdits,
  selectionNotes,
  type SelectFormat,
  type SelectGround,
  type SelectInput,
} from './select.js';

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
  /** `--local`: a reading that cannot narrow falls to the changed files' importers, never to every test file. */
  readonly local?: boolean;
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
  const selection = await import('@variance-authority/sense/test-selection');
  // A snapshot handed in by path — the JVM agent's `coverage.va` — is read the
  // way this checkout's own is. Anything else `--execution` names is a journey
  // file.
  // Under `--local`, a reading that cannot narrow falls to the changed files' importers; a moved `before` runs all.
  // The waves of one shard read one record, so each runs only what it placed in them.
  const leg = request.atDistance !== undefined && request.beneath === true
    ? { ...request.atDistance, partition: true as const, ...(request.placeAtDistance === undefined ? {} : { placing: request.placeAtDistance }) }
    : request.atDistance;
  if (request.reading !== undefined) {
    const held = await handedReading(request.reading);
    if ('queue' in held) return await queueAnswer(request.reading, request, held);
    const { input, read } = held;
    // A leg is cut by distance, and a reading made without `--at-distance` measured none: every file would land unplaced.
    if (leg !== undefined && input.ground.kind === 'read' && input.ground.distances === undefined) {
      throw new OperatorError(`the reading this shard was handed, ${request.reading}, was made without \`--at-distance\`, so it cannot cut a leg by distance: hand one \`variance shards --since … --at-distance 0- --hand\` wrote`);
    }
    if (request.ranAt !== undefined) {
      throw new OperatorError(`the reading this shard was handed, ${request.reading}, lacks the planner's merge queue decision`);
    }
    const reading = suiteOf(input, leg, request.local);
    return read === undefined ? reading : { ...reading, read };
  }
  const fall = async (input: SelectInput, held?: Held, record?: string) => {
    const reading = suiteOf(input, leg, request.local);
    if (request.local !== true || reading.declined === undefined || input.ground.kind === 'before') return { input, reading };
    const answer = await localAnswer(request, input.ground, reading.declined, held, record);
    const resolved: SelectInput = 'whole' in answer
      ? withEdits({ ...input, ground: { kind: 'before', whole: answer.whole.says, rests: answer.whole.rests } }, answer.changed)
      : { ...input, fell: answer };
    return { input: resolved, reading: suiteOf(resolved, leg, request.local) };
  };
  if (
    request.execution !== undefined &&
    !((await recordHeld(request.execution)) && selection.isTestCoverageFile(request.execution))
  ) {
    return await journeyReading({ ...request, execution: request.execution }, async (input, held) => (await fall(input, held)).reading);
  }
  // A snapshot named by path is the record, and so is the one `--suite` names.
  oneRecord(request.suite, request.execution, '--execution');
  const named = request.record ?? request.execution;
  const found: FoundRecord = named === undefined ? await recordedOrMainline(request) : { at: named, held: true };
  const queue = request.hand === undefined || request.ranAt === undefined
    ? undefined : await queueIdentity(request.hand, request, named === undefined ? found.suite ?? null : undefined);
  const { at, source } = found;
  // The record the selection reads, which a shard's record names; a skip list alone does not say which.
  const read = found.held ? selection.recordDigestAt(at) : undefined;
  const said = async (input: SelectInput, relations?: Held['relations']): Promise<SuiteReading> => {
    const sourced = source === undefined ? input : { ...input, source };
    const held = input.edited === undefined ? undefined : { changed: input.edited, ...(relations === undefined ? {} : { relations }) };
    const resolved = await fall(sourced, held, at);
    const ordinary = read === undefined ? resolved.reading : { ...resolved.reading, read };
    const { root, since, ranAt, suite, noGit } = request;
    const decision = ranAt === undefined || since === undefined ? undefined
      : await testedDecision({ root, since, ranAt, suite, noGit }, ordinary, selectSuite);
    const answer = decision === undefined ? ordinary : selectionOf(decision, ordinary);
    if (request.hand !== undefined) {
      const evidence = read === undefined ? {} : { read };
      const { reading, whole } = answer;
      await handReading(request.hand, queue === undefined ? { input: resolved.input, ...evidence } : {
        queue: { identity: queue, reading, whole: [...whole] },
        ...evidence,
      });
    }
    return answer;
  };

  // Asked of the file before anything is decoded, because *no recording here*
  // is the ordinary state of a repository and must not arrive as a failure to
  // produce a diff — which is what an operator would see if the commit were
  // looked for first and the answer were "pass --since". So is a record whose
  // run instrumented nothing, read off its header: it measured nothing either.
  if (!found.held) return said({ at, ground: { kind: 'no-journal' } });
  if (selection.withoutCoverage(at)) return said({ at, ground: { kind: 'no-coverage' } });

  // The position, and nothing else decoded to reach it. A snapshot of this
  // repository holds hundreds of thousands of regions and this asks it for
  // forty characters. A file that cannot be read at all answers `undefined`
  // here and throws by name a moment later, where the message belongs.
  const commit = await selection.recordedCommit(at);
  const from = commit ?? request.since;
  const handed = isHanded(request);
  if (from === undefined && !handed) {
    // `recordedCommit` answers `undefined` for two different files: one that
    // names no commit, and one this build cannot read at all. Those are an
    // operator's two different afternoons, and the reader is what tells them
    // apart — asked here for the empty diff, so an unreadable snapshot is
    // refused by name instead of being reported as a missing coordinate.
    await journeyAgainst(request.root, '', undefined, at);
    throw new OperatorError(
      `the execution journal at ${at} names no commit, so there is no coordinate to measure a ` +
        'diff from. Pass `--since <ref>` to name one; a selection measured from a guess would skip ' +
        'test files for lines nobody changed.',
    );
  }

  // The journal's own commit wins whenever it has one, `--since` or not: its
  // line ranges are coordinates in that commit's text and nothing else's, and a
  // diff read from anywhere further back lands its hunks on regions belonging
  // to other tests. `--since` names the base only when the journal cannot. A
  // patch handed in with `--diff` is the change as given.
  const base = from ?? 'HEAD';
  // A partial run leaves the tests it skipped on the text they last ran; each
  // group is charged from where it ran to one tree (`select-groups.ts`). A
  // patch handed in is the whole change, read for every test alike.
  // The stands, the diff, the installs and the import graph are named from the top
  // of the checkout `cwd` is in, as git spells it, which is how the journal names files.
  const top = await topLevel(request.root);
  const here = top ?? request.root;
  const own = at === (await ownRecord(request.root, request.suite));
  const whose = own ? '' : " It is another checkout's record, read here because this checkout holds none of its own.";
  const stood = commit === undefined || top === undefined ? undefined : await standsOf(at, top, handed, async () => `${whose}${await fetchable(request.root, request.suite)}`);
  const reading = stood === undefined || 'unread' in stood ? undefined : stood.reading;
  // A record cut under other probes is selected from as it holds it, and the first note says what that leaves open.
  const gap = await probesGap(at, request.root, request.suite);
  const standing = [
    // A note in this list is a clause the reader ends, so the sentence's own period goes.
    ...(gap === undefined ? [] : [probesNote(gap, undefined, '--execution').replace(/\.$/, '')]),
    ...(stood === undefined ? [] : 'unread' in stood ? [stood.unread] : handed ? handedNotes(stood.reading, commit!) : standingNotes(stood.reading, commit!)),
  ];
  const stands = handed || stood === undefined || 'unread' in stood ? [] : stood.stands;
  const recorded = { at, ...(commit === undefined ? {} : { commit }), ...(standing.length === 0 ? {} : { standing }) };
  if (!handed && reading?.widened !== undefined) {
    return said({ ...recorded, ground: { kind: 'no-diff', from: reading.from! } });
  }
  // One tree for every group's diff, so no file moves between two of them; none written is no diff.
  // Its store lives until every diff is read, and no longer: nothing after them reads the tree.
  const snapshot = handed || commit === undefined ? undefined : selection.snapshotTree(here);
  if (snapshot !== undefined && 'unwritten' in snapshot) return said({ ...recorded, ground: { kind: 'no-diff', from: commit!.slice(0, 12), unwritten: snapshot.unwritten } });
  const changes = await (async (): Promise<{ readonly diff: string; readonly groups: readonly Group[]; readonly markdown?: MarkdownOnly | undefined } | undefined> => {
    try {
      const diff = handed
        ? await handedChange(request)
        : snapshot === undefined
          ? await diffSince(request.since ?? base, [], undefined, { cwd: here, unified: 0 })
          : await diffToTree(commit!, snapshot.tree, { cwd: here, unified: 0, env: snapshot.env });
      if (diff === undefined) return undefined;
      const groups = handed ? [{ diff, changed: [...selection.changedLines(diff).keys()] }] : await groupsOf(stands, diff, snapshot, here);
      return { diff, groups, ...(snapshot === undefined ? {} : { markdown: await markdownOnly(here, commit!, snapshot, groups[0]!.changed) }) };
    } finally {
      snapshot?.close();
    }
  })();
  if (changes === undefined) return said({ ...recorded, ground: { kind: 'no-diff', from: base } });
  const { diff, groups } = changes;

  // Each group's install is read from the commit it last ran at, through the
  // install its runs kept, keyed by that commit (`undefined` for the journal's).
  // A comparison that could not be made runs that group whole; a kept text this
  // checkout cannot read is read whole, with one note per commit.
  const installs = new Map<string | undefined, InstallDiff | undefined>();
  const unkept = new Set<string>();
  const ranOver = new Set<string | undefined>();
  if (handed) installs.set(undefined, await installDiffOfPatch(diff, here));
  else {
    const read = groups.filter((group) => group.diff !== undefined);
    const asked = await Promise.all(read.map(async ({ stand, changed }) => {
      const from = stand?.commit ?? commit;
      const point = commit === undefined ? await diffPoint(base, [], here) : await commitPoint(from!, [], here);
      const installed = stand === undefined ? reading?.installed : stand.installed;
      const ran = point === undefined || installed === undefined ? point : ranOn(point, installed, selection.keptTexts(request.root));
      const missing = ran !== undefined && 'missing' in ran;
      const at = from?.slice(0, 12);
      const note = missing
        ? `the suite ran over a ${ran.missing} that ${at} does not hold, and that text is not kept here, so the install is compared from ${at}`
        : undefined;
      if (!missing && ran !== point) ranOver.add(stand?.commit);
      // A manifest the run kept is compared whether or not the tree still
      // differs from the commit there: one undone since moved for these tests.
      const kept = missing || ran === point ? [] : Object.keys(installed!);
      return { point: missing ? point : ran, changed: [...new Set([...changed, ...kept])], note };
    }));
    for (const { note } of asked) if (note !== undefined) unkept.add(note);
    const answers = await installDiffs(asked, here);
    read.forEach(({ stand }, index) => installs.set(stand?.commit, answers[index]));
  }
  const beforeGraph = unreadHits(groups, installs);
  // Only every group running whole runs the suite, before the graph is scanned for an answer nobody will read.
  const unreadBeforeGraph = suiteHit(groups, beforeGraph);
  const uncompared = (whole: string) => said(withEdits({ ...recorded, ground: { kind: 'no-install', whole } }, [...new Set(groups.flatMap((group) => group.changed))]));
  if (unreadBeforeGraph?.kind === 'install' && changes.markdown === undefined) return uncompared(unreadBeforeGraph.whole);

  const stale = request.relations === undefined ? await indexUpToCheckout(here, undefined, !request.noGit) : undefined;
  const hits = stale === undefined ? beforeGraph : unreadHits(groups, installs, stale);
  const unread = stale === undefined ? unreadBeforeGraph : suiteHit(groups, hits);
  if (stale !== undefined && unread?.kind === 'install') return uncompared(unread.whole);
  const relations = request.relations ?? await relationsFor(here, ['.'], [], [], request.noGit);
  // An index short of the checkout may lack the edge that reaches the Markdown.
  const markdown = changes.markdown !== undefined && stale === undefined && await readByNoTest(here, request.root, at, relations, changes.markdown.own) ? changes.markdown : undefined;
  if (unread?.kind === 'install' && markdown === undefined) return uncompared(unread.whole);
  // Only groups with applicable evidence can trace an install to exact files.
  const beyond = new Map(groups.filter((group) => !hits.has(group)).map(({ stand }) =>
    [stand?.commit, beyondOf(relations, installs.get(stand?.commit))] as const));
  const beyondFiles = (group: Group) => beyond.get(group.stand?.commit)?.files ?? [];
  // What the suite rests on before reach, moved by a group's own diff or install, runs that group whole.
  const { declared } = await namedSuite(here, request.suite);
  const suite = declared?.name;
  const what = (group: Group) =>
    group.stand !== undefined ? `the diff from ${group.stand.commit.slice(0, 12)}` : stands.length === 0 ? 'this diff' : `the diff from the journal's commit ${commit!.slice(0, 12)}`;
  const rests = await Promise.all(groups.map(async (group) =>
    hits.has(group) ? {} : await restingOf(here, suite, [...group.changed, ...beyondFiles(group)], declared?.ignore, what(group)),
  ));
  groups.forEach((group, index) => {
    const whole = rests[index]!.whole;
    if (whole !== undefined) hits.set(group, { kind: 'before', says: whole.says, rests: whole.rests });
  });
  const resting = [...new Set(rests.flatMap((one) => one.resting ?? []))];
  const moved = [...new Set(groups.flatMap((group) => [...group.changed, ...beyondFiles(group)]))];
  // What the install changed whole is named whichever way the answer goes: a test it entered was entered by no line.
  const install = installReached(installs, beyond, (stand) =>
    handed ? 'before the patch' : `${ranOver.has(stand) ? 'the install recorded ' : ''}at ${(stand ?? commit)?.slice(0, 12) ?? base}`,
  );
  const whole = suiteHit(groups, hits);
  const hitNotes = whole !== undefined || markdown !== undefined ? [] : groups.flatMap((group) => {
    const hit = hits.get(group);
    return hit === undefined ? [] : [hitNote(group, hit, commit)];
  });
  const notes = [...(recorded.standing ?? []), ...unkept, ...hitNotes];
  const rested = { ...recorded, ...(notes.length === 0 ? {} : { standing: notes }), ...(resting.length === 0 ? {} : { resting }), ...(install === undefined ? {} : { install }) };
  if (whole?.kind === 'before' && markdown === undefined) {
    return said(withEdits({ ...rested, ground: { kind: 'before', whole: whole.says, rests: whole.rests } }, moved));
  }
  // Each group is charged the install that moved since it ran. A placed test is
  // charged one change, from its stand to the tree, in the journal's lines
  // (`standChange`); the files a whole stand reads leave the hunk diff.
  const options = { relations, at, checkout: request.root, unmeasured: selection.unmeasuredOf(declared), ignore: declared?.ignore, precision: declared?.precision, distances: request.atDistance !== undefined };
  // The tree's diff is `-U0`, so it is also the line map from the journal's commit that a stand's change is read in.
  // What the install moved is charged whole and leaves the hunks (`withWholeFiles`), so no export reading narrows it.
  const standChange = (group: Group, installed: readonly string[]) =>
    selection.withWholeFiles(selection.standChange(diff, group.diff!, group.stand!.changed), installed);
  const ask = async (question: StandQuestion) => {
    const group = groups.find((one) => one.stand?.commit === question.at)!;
    const hit = hits.get(group);
    if (hit !== undefined && group.stand !== undefined) return everyTest(group.stand.tests, hit);
    const files = beyondFiles(group);
    const answer = question.read === 'stand'
      ? await recordAgainst(here, standChange(group, files), options)
      : await recordAgainst(
          here,
          selection.withWholeFiles(selection.changeOfDiff(diff), [...question.whole, ...files]),
          handed ? { ...options, undone: false } : options,
        );
    return hit === undefined || answer === undefined ? answer : everyTest([], hit, answer);
  };
  const charged = stands.length === 0 ? await ask({ read: 'tree', at: undefined, whole: [] }) : await recordPerStand(stands, ask);
  const mainline = markdown === undefined || charged === undefined ? undefined : leftToMainline(charged.narrowing, markdown);
  const narrowing: ExecutionNarrowing | undefined = mainline === undefined ? charged?.narrowing : { ...charged!.narrowing, entered: [], because: [] };
  // The lockfile and the manifests beside it are unread by the journal and
  // answered by the comparisons above, which have already said what moved.
  const manifests = [...installs.values()].flatMap((installed) => compared(installed)?.manifests ?? []);
  const unplaced = [...beyond.values()].flatMap((one) => one.unplaced);
  // A leg past 0 hops also runs the nearer tests the run landed at HEAD left
  // standing (`inLeg`); read for any leg, so `explain` can price them.
  // FIXME: a run landed at HEAD stands in for the earlier leg's, so a commit
  // made between the legs leaves the far leg cut by hops alone, and the near
  // tests its wider reading finds run in neither leg.
  const later = mainline === undefined && request.atDistance !== undefined && stands.length > 0 && commit === (await headOf(here));
  const unrunAtHead = later ? stands.flatMap((stand) => stand.tests).sort() : [];
  const ground: SelectGround =
    narrowing === undefined
      ? { kind: 'no-journal' }
      : {
          kind: 'read',
          ...(request.atDistance === undefined || charged?.distances === undefined ? {} : { distances: mainline === undefined ? charged.distances : [] }),
          ...(mainline === undefined ? {} : { mainline }),
          ...(unrunAtHead.length === 0 ? {} : { unrunAtHead }),
          ...(request.atDistance === undefined || stale === undefined ? {} : { stale }),
          narrowing: selection.withEveryReading({
            ...narrowing,
            unread: [...new Set([...withoutManifests(narrowing.unread, manifests), ...unplaced])].sort(),
          }),
        };

  const answer = await said(withEdits({ ...rested, ground }, moved, groups[0]!.changed), relations);
  // FIXME: a stand's tests were read against their own diff, and the case cut
  // reads the journal's alone, so a selection with stands runs its files whole.
  if (request.grain !== 'case' || ground.kind !== 'read' || stands.length > 0) return answer;
  return await withCases(answer, at, ground.narrowing, selection.changedLines(diff));
}

/**
 * Where each test in the journal at `at` last ran, as the runs recorded beside
 * it say, with the files changed since each stand named from the top of
 * `repository`, as the journal names them. `undefined` for a journal
 * that names no commit. A runs record that cannot be read is refused, with the reader's sentence
 * naming the file, then `whose` saying whose record it is and where another can be fetched: every test would otherwise be read from a guess, and a guess
 * can skip a test that should run. Under `--diff` the record feeds only a note,
 * so the note says it could not be read and nothing is refused.
 */
async function standsOf(
  at: string,
  repository: string,
  handed: boolean,
  whose: () => Promise<string>,
): Promise<{ readonly reading: StandReading; readonly stands: readonly Stand[] } | { readonly unread: string } | undefined> {
  const selection = await import('@variance-authority/sense/test-selection');
  let runs: CommitRuns | undefined;
  try {
    runs = await selection.readCommitRuns(at);
  } catch (error) {
    const why = error instanceof Error ? error.message : String(error);
    if (handed) {
      return { unread: `${why}, so whether a test file last ran before the journal's commit is not said; a patch handed in with \`--diff\` is read as the whole change either way` };
    }
    // Whose record it is, and where the mainline's can be fetched, are what the reader can act on; a run often is not.
    throw new OperatorError(
      `${why}. It says where each test in the journal last ran, and a selection that guessed would skip ` +
        `tests that should run.${await whose()}`,
      { cause: error },
    );
  }
  const reading = selection.standsAt(at, runs, gitIn(repository), (test) => existsSync(join(repository, test)));
  return reading === undefined ? undefined : { reading, stands: reading.stands };
}

/** What the journal says about where its tests last ran, as notes after the verdict. */
function standingNotes(reading: StandReading, commit: string): readonly string[] {
  const notes = reading.stands.map(
    (stand) =>
      `${many(stand.tests.length, 'test file')} last ran at ${stand.commit.slice(0, 12)}, before the journal's commit ` +
      `${commit.slice(0, 12)}, so ${stand.tests.length === 1 ? 'it is' : 'they are'} ` +
      `charged what changed from ${stand.commit.slice(0, 12)} to the tree, read in the journal's lines`,
  );
  if (reading.widened !== undefined) notes.push(reading.widened);
  if (reading.assumed !== undefined) notes.push(reading.assumed);
  const gone = reading.gone ?? [];
  const [is, it, more] = gone.length === 1 ? ['is', 'it', ''] : ['are', 'them', gone.length > 5 ? `, and ${gone.length - 5} more` : ''];
  if (gone.length > 0) notes.push(`${many(gone.length, 'test file')} the runs record places before the journal's commit ${commit.slice(0, 12)} ${is} not on disk, so no stand is read for ${it}: ${gone.slice(0, 5).join(', ')}${more}`);
  return notes;
}

/**
 * What a patch handed in leaves unread: the tests that last ran before the
 * journal's commit are read against the patch alone, not against what changed
 * before it.
 */
function handedNotes(reading: StandReading, commit: string): readonly string[] {
  const count = reading.stands.reduce((sum, stand) => sum + stand.tests.length, 0);
  if (count === 0 && reading.widened === undefined) return [];
  const which = count === 0 ? 'some test files' : many(count, 'test file');
  const at = commit.slice(0, 12);
  return [
    `${which} last ran before the journal's commit ${at}, and a patch handed in with \`--diff\` is read as the ` +
      `whole change, so what changed before ${at} is not read for ${count === 1 ? 'it' : 'them'}. Leave out ` +
      '`--diff` to read the working tree against where each test last ran',
  ];
}
