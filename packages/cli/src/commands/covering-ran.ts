// compass: variance-authority.reach
/**
 * Where and when the test files a `covering` answer names last ran, and
 * whether they ran over the asked text: how fresh and how actual the answer is.
 * The runs record beside the snapshot says where each test file last ran, when
 * that run landed, and which texts it ran over off its commit (`testPlaces`).
 * Locality is by digest at the question's grain: the file, or the asked line or
 * function across the two texts. Nothing here walks history or counts commits.
 */

import { codeUnitOrder } from '@variance-authority/core/segment';
import { assumedOf, testPlaces } from '@variance-authority/sense/suites';
import {
  coveringTestsInFile,
  functionsUnder,
  overwrittenIn,
  regionsUnder,
  type ExecutionIndex,
  type ExecutionTest,
} from '@variance-authority/sense/execution';
import { placeRegions, ranOver, readsTheSnapshot, type Placement } from '@variance-authority/sense/change';
import { sourceCut } from '@variance-authority/sense/coverage';
import type { RunsRead } from './record-runs.js';
import { evidenceOf, kindsAt, type Evidence, type Region } from './covering-ran-evidence.js';
import { standsOf, unitsOf, verdictOf, type Bases, type Judged, type Unit } from './covering-ran-stands.js';
import { listedIn } from './covering-where.js';
import type { CoveringTarget } from './covering.js';
import { heldAsPrecondition, type HeldAsPrecondition } from './held-as-precondition.js';
import { heldTexts, namesOf, textNames, type Names } from './covering-ran-names.js';
import type { RowsCut } from './record-rows-text.js';

/** When the runs a stand's test files last ran in landed, and how many there were when the record says. */
export interface Landed {
  readonly first: string;
  readonly latest: string;
  readonly runs?: number;
}

/** Some of the test files an answer names: where they last ran, when, and over which text. */
export interface RanStand {
  /** The commit they last ran at, or the one read instead with `assumed`; absent for a run outside a checkout. */
  readonly commit?: string;
  /** The runs record does not say where they ran, and `commit` is the fallback. */
  readonly assumed?: true;
  /** In code-unit order. */
  readonly tests: readonly string[];
  /**
   * The names of the cases of its one test file this stand holds, when that
   * file's named cases last ran in different runs, so it is said part by part.
   */
  readonly cases?: readonly string[];
  /** Absent when the record holds no time for them. */
  readonly landed?: Landed;
  /**
   * The later runs that ran them only in part and may have run what they are
   * read for, earliest first, each with when it landed when the record holds
   * it: every one when no case of them is named, since each wrote some of their
   * lines, else those that do not say which cases they laid. Absent when none did.
   */
  readonly partly?: readonly { readonly commit?: string; readonly landed?: Landed }[];
  /**
   * Under `--since`, the changed files on disk they are judged on, in the
   * diff's order, when that is not every one: the files their cases are named
   * for, that they entered, or that they hold as a precondition. A run's texts
   * name only the files it read, so a file their runs never loaded says
   * nothing of the text they ran over, and is not judged. Absent when they are
   * judged on every asked file, and with no verdict when on none.
   */
  readonly files?: readonly string[];
  /**
   * `held` when they ran over the asked text of every file they are judged
   * on, `other` when they ran over another text of the files in `other`, or
   * over none of those in `absent`, which did not exist where they ran, and,
   * under `--since`, `base` when neither and they ran over the diff's base
   * text of the files in `base`. Absent when no text was held to compare, or
   * when none is so of any file and `unknown` says why.
   */
  readonly text?: 'held' | 'base' | 'other';
  /** Under `--since`: the changed files they ran over the text of the diff's base of, which is not another text. */
  readonly base?: readonly string[];
  readonly other?: readonly string[];
  readonly absent?: readonly string[];
  /** When not every file they are judged on holds the text they ran over: those that do. */
  readonly held?: readonly string[];
  /** Why whether they ran over the asked text of each file they are judged on not in `held`, `other` or `absent` is not known. */
  readonly unknown?: string;
  /**
   * With `other` and an asked line or function: whether it is the same in
   * both texts, `gone` when no block of the function is in the asked text, or
   * why that is not known.
   */
  readonly region?: 'same' | 'changed' | 'gone' | { readonly unknown: string };
}

/**
 * Where the test files an answer names last ran, one stand per place and
 * verdict, oldest first, with `assumed` saying, in the runs record's words,
 * where it could not place some of them. Or, with `unread`, why that is not
 * known. `named` is absent when the answer names the test files; `entered`
 * when it names none and these are the ones that entered the asked file
 * elsewhere, `read` when none did either and these are every test file of the
 * cases the answer was read from.
 */
export type CoveringRan = (
  | {
    readonly stands: readonly RanStand[];
    readonly assumed?: string;
    /**
     * Under `--since`, the changed files not on disk, so no text of them is
     * held and none is compared; a question about one file says it in the
     * answer's own `unheld`.
     */
    readonly unheld?: readonly string[];
  }
  | { readonly tests: readonly string[]; readonly unread: string }
) & { readonly named?: 'entered' | 'read' };

/**
 * What an answer names that ran: the cases it lists, the cases that stopped
 * before the line, function or changed region, and the test files that hold
 * the file as a precondition.
 */
export interface RanNamed {
  readonly file?: string;
  readonly target?: CoveringTarget;
  readonly tests?: readonly ExecutionTest[];
  readonly ranges?: readonly { readonly tests: readonly ExecutionTest[] }[];
  readonly changed?: readonly {
    readonly file: string;
    readonly regions: readonly { readonly tests: readonly ExecutionTest[]; readonly stopped?: readonly ExecutionTest[] }[];
    readonly cases: readonly ExecutionTest[];
  }[];
  readonly stopped?: readonly ExecutionTest[];
  readonly preconditionOf?: readonly string[];
}

/**
 * What one reading of the runs says of an answer: where and when the test
 * files it names last ran, and, when it asked lines the record has no place
 * for, whether a case that crossed the file ran over a text holding each;
 * absent when no case crossed it.
 */
export interface RanRead {
  readonly ran?: CoveringRan;
  readonly ranOver?: (held: number) => HoldsLine;
}

/** Whether a case ran over a text holding a line, or why that is not known. */
export type HoldsLine = boolean | { readonly unknown: string };

/** What the reading of an answer's freshness is handed. */
export interface RanQuestion {
  readonly root: string;
  /** The snapshot the index was read beside, absent for one handed in by path, which is no record of a commit. */
  readonly snapshot: string | undefined;
  /** The commit the snapshot names, absent for one of a run outside a checkout. */
  readonly at: string | undefined;
  /** Under `--since`, the commit the diff starts from: a run over a changed file's text there ran over the base, not another text. */
  readonly base?: string;
  readonly runs: RunsRead;
  /** The asked file's text, from `--text` or disk, under a question about one file; absent when none is held. */
  readonly held?: string;
  /** `held` was handed in, not read from disk, so the source index does not name it and it is named by its own git blob. */
  readonly handed?: true;
  /** How the asked file's recorded lines are placed in `held`, for a line or a function. */
  readonly placement?: Placement;
  /**
   * The index the answer was read from, once `--cases`, `--where` and
   * `--read` narrowed it: the test files an answer naming none is dated by,
   * and the asked function's blocks.
   */
  readonly index?: ExecutionIndex;
  /** Under a precondition answer: the test files holding the file that ran another text of it. */
  readonly ranOther?: ReadonlyMap<string, readonly string[]>;
  /** In the held text: the asked lines the record has no place for. */
  readonly unplaced?: readonly number[];
  /**
   * The cases that entered the asked file, as the answer's own fold of the
   * whole file read them and `--where` kept them, when it folded it; else
   * they are folded from `index` once, when first needed.
   */
  readonly entered?: readonly ExecutionTest[];
  /** The scoped file's crossings before filters that affect which cases are listed. */
  readonly unfiltered?: { readonly index: ExecutionIndex; readonly tests: readonly ExecutionTest[] };
}

/**
 * The test files an answer names, or, when it names none, the ones it is dated
 * by instead, with the cases of each it names or is dated by: a case is dated
 * by the run that last ran it. `entered` gives the cases that entered the
 * asked file, and is asked only when the answer names none.
 */
export function namedTestFiles(answer: RanNamed, index: ExecutionIndex | undefined, entered: () => readonly ExecutionTest[]): {
  readonly tests: readonly string[];
  readonly named?: 'entered' | 'read';
  readonly cases: ReadonlyMap<string, readonly ExecutionTest[]>;
} {
  const stopped = [...(answer.stopped ?? []), ...(answer.changed ?? []).flatMap((file) => file.regions.flatMap((region) => region.stopped ?? []))];
  const holding = answer.preconditionOf ?? [];
  const listed = [...listedIn(answer), ...stopped, ...(index?.tests ?? []).filter((test) => holding.includes(test.file))];
  const named = [...new Set(listed.map((test) => test.file).concat(holding))].sort(codeUnitOrder);
  if (named.length > 0 || index === undefined) return { tests: named, cases: casesOf(listed) };
  const into = answer.file === undefined ? [] : entered();
  if (into.length > 0) return { ...filesOf(into), named: 'entered' };
  const read = [...new Set(index.tests.map((test) => test.file))].sort(codeUnitOrder);
  return read.length === 0 ? { tests: [], cases: new Map() } : { tests: read, named: 'read', cases: casesOf(index.tests) };
}

/** The test files of `tests`, in code-unit order, with each one's cases. */
function filesOf(tests: readonly ExecutionTest[]): { readonly tests: readonly string[]; readonly cases: ReadonlyMap<string, readonly ExecutionTest[]> } {
  return { tests: [...new Set(tests.map((test) => test.file))].sort(codeUnitOrder), cases: casesOf(tests) };
}

/** The cases that entered the asked file: the ones the answer's own fold handed up, else folded from the index when first asked for. */
function enteredOnce(answer: RanNamed, question: RanQuestion): () => readonly ExecutionTest[] {
  let entered = question.entered;
  const { index } = question;
  return () => (entered ??= answer.file === undefined || index === undefined ? [] : coveringTestsInFile(index, answer.file).flatMap((range) => range.tests));
}

/** Each case once, by its test file. */
function casesOf(tests: readonly ExecutionTest[]): ReadonlyMap<string, readonly ExecutionTest[]> {
  const cases = new Map<string, Map<string, ExecutionTest>>();
  for (const test of tests) cases.set(test.file, (cases.get(test.file) ?? new Map<string, ExecutionTest>()).set(test.id, test));
  return new Map([...cases].map(([file, byId]) => [file, [...byId.values()]]));
}

/**
 * Where, when and over which text the test files `answer` names last ran;
 * absent when it names none. It does every read: the runs record, once and
 * shared with the motion reading, the held texts, and the evidence of which
 * text each run ran over (`covering-ran-evidence.ts`). Each named case is read
 * from the run that last ran it, so a test file a later run ran in part is
 * said part by part; `covering-fresh-text.ts` says it. The same evidence
 * says which unplaced lines a case ran over the text of (`textsHolding`).
 */
export async function ranOf(answer: RanNamed, question: RanQuestion): Promise<RanRead> {
  const entered = enteredOnce(answer, question);
  const { tests, named, cases } = namedTestFiles(answer, question.index, entered);
  // Place crossings together with the named cases, even when a filter leaves none to list.
  const writing = writersOf(answer, question, entered);
  if (tests.length === 0 && (writing?.tests.length ?? 0) === 0) return {};
  const as = named === undefined ? {} : { named };
  const { snapshot, at } = question;
  const unread = (why: string): RanRead => ({
    ...(tests.length === 0 ? {} : { ran: { tests, unread: why, ...as } }),
    ...(writing === undefined || writing.tests.length === 0 ? {} : { ranOver: () => ({ unknown: why }) }),
  });
  if (snapshot === undefined) return unread('the record names no commit');
  const read = await question.runs();
  if (read.unread !== undefined) return unread(read.unread.message);
  const placing = writing === undefined ? tests : [...new Set([...tests, ...writing.tests])].sort(codeUnitOrder);
  const { places } = testPlaces({ commit: at, runs: read.runs, tests: placing });
  const assumed = assumedOf({ commit: at, runs: read.runs, tests }, places);
  const asked = answer.changed?.map((change) => change.file) ?? (answer.file === undefined ? [] : [answer.file]);
  const held = await heldTexts(question, answer, asked);
  const unheld = answer.changed === undefined ? [] : asked.filter((file) => !held.has(file));
  const units = tests.flatMap((test) => unitsOf(places.get(test)!, test, cases.get(test)));
  const precondition = answer.preconditionOf !== undefined;
  // A precondition has no recorded line, and a file off disk no text, so neither has a region to compare.
  const region = precondition || held.size === 0 ? undefined : regionOf(answer, question);
  // Under `--since` a test file that read a changed file only as a precondition is judged on it as one.
  const holding = answer.changed === undefined || held.size === 0 ? undefined : heldAsPrecondition(snapshot, [...held.keys()], held);
  const readers = readersOf(answer, { tests, named, index: question.index, holding });
  const { names, rows, cuts } = held.size === 0 ? { names: new Map(), rows: new Map(), cuts: new Map() } : await namesOf(question, snapshot, held);
  const judged = (test: string): Judged => new Map([...held].flatMap(([file, text]) => {
    const as = readers.get(test)?.get(file);
    return as === undefined ? [] : [[file, { text, names: names.get(file)!, precondition: as === 'precondition' }] as const];
  }));
  const writers = writing === undefined ? [] : writing.tests.flatMap((test) => unitsOf(places.get(test)!, test, writing.cases.get(test)));
  const byName = new Map([...names].flatMap(([file, one]) => ('unknown' in one ? [] : [[file, one] as const])));
  const { base } = question;
  const evidence = held.size === 0
    ? undefined
    : await evidenceOf([...units, ...writers].flatMap((unit) => unit.runs), byName, {
      root: question.root,
      snapshot,
      repository: read.repository,
      last: at === undefined ? read.runs?.latest : undefined,
      readKept: region !== undefined || writers.length > 0,
      placement: question.placement,
      ranOther: question.ranOther ?? holding?.ranOther,
      ...(base === undefined ? {} : { at: [base] }),
      rows,
      texts: new Map([...held].filter(([file]) => byName.has(file))),
    });
  const bases = evidence === undefined || base === undefined ? undefined : basesAt(evidence, base, cuts, held, holding === undefined ? undefined : snapshot);
  const stands = standsOf(units, (unit) => (evidence === undefined ? {} : verdictOf(unit, judged(unit.test), held.size, evidence, region, bases)));
  // Oldest first, by when their runs first landed; a stand the record holds no time for comes first.
  stands.sort((one, other) => codeUnitOrder(one.landed?.first ?? '', other.landed?.first ?? ''));
  const ran = { stands, ...(assumed === undefined ? {} : { assumed }), ...(unheld.length === 0 ? {} : { unheld }), ...as };
  const fileText = answer.file === undefined ? undefined : held.get(answer.file);
  const ranOver = evidence === undefined || fileText === undefined || writers.length === 0
    ? undefined
    : textsHolding(writers, answer.file!, fileText, names.get(answer.file!)!, evidence);
  return { ...(tests.length === 0 ? {} : { ran }), ...(ranOver === undefined ? {} : { ranOver }) };
}

/**
 * The diff's base, as the reading asks `ranOver` of it: each asked file it
 * holds by the names the held text is told by ({@link textNames}), and, where
 * a test file holds a changed file as a precondition of the record at
 * `snapshot`, the test files whose row records another text than the base's,
 * read as `heldAsPrecondition` reads them against the held text. A file whose
 * base text was not read is the held text there.
 */
function basesAt(evidence: Evidence, base: string, cuts: ReadonlyMap<string, RowsCut>, held: ReadonlyMap<string, string>, snapshot: string | undefined): Bases {
  const atBase = evidence.committed.get(base);
  const names = new Map([...(evidence.blobs.get(base) ?? [])].map(([file, blob]) => [file, textNames(blob, cuts.get(file), atBase?.get(file))] as const));
  const texts = new Map([...held].map(([file, text]) => [file, atBase?.get(file) ?? text] as const));
  return { names, evidence: { ...evidence, ranOther: snapshot === undefined ? evidence.ranOther : heldAsPrecondition(snapshot, [...held.keys()], texts)?.ranOther } };
}

/**
 * The test files of every case that crossed the asked file, with those cases,
 * when the question asked lines the record has no place for: whether one of
 * them ran a text holding a line says whether the line is new to every case.
 * A case flagged there as having run another text is one: that text may be
 * the one held now. Absent otherwise.
 */
function writersOf(
  answer: RanNamed,
  question: RanQuestion,
  entered: () => readonly ExecutionTest[],
): ReturnType<typeof filesOf> | undefined {
  const index = question.unfiltered?.index ?? question.index;
  if ((question.unplaced ?? []).length === 0 || answer.file === undefined) return undefined;
  const blocks = index?.modules.find((module) => module.file === answer.file)?.blocks ?? [];
  return filesOf([...(question.unfiltered?.tests ?? entered()), ...((index === undefined ? undefined : overwrittenIn(index, blocks)) ?? [])]);
}

/**
 * Whether a case that crossed `file` ran a text holding a line of the held
 * `text`: the held text itself, or another known one where the line is placed
 * unedited; else why that is not known, when a case ran a text the record
 * cannot say or does not keep. The snapshot's own text holds no line the
 * record has no place for, and neither does a text the run's commit lacked.
 */
function textsHolding(writers: readonly Unit[], file: string, text: string, names: Names, evidence: Evidence): (held: number) => HoldsLine {
  if ('unknown' in names) return () => ({ unknown: names.unknown });
  const overs = writers.flatMap((unit) => unit.runs.map((run) => ({ run, over: ranOver(run, unit.test, file, names, evidence, false) })));
  if (overs.some(({ over }) => over === 'held')) return () => true;
  const others = new Map<string, string>();
  const why = new Set<string>();
  for (const { run, over } of overs) {
    if (over === 'held' || over === 'absent') continue;
    if ('unknown' in over) why.add(over.unknown);
    else if (over.text !== undefined && over.name !== undefined) others.set(over.name, over.text);
    else if (!readsTheSnapshot(run, evidence.last)) why.add(`a case that crossed ${file} ran over a text of it the record does not keep`);
  }
  const places = [...others].map(([name, other]) => evidence.across({ name: names.blob, text }, { name, text: other }));
  const unknown = why.size === 0 ? false : { unknown: [...why].join('; ') };
  return (line) => places.some((place) => place({ startLine: line, endLine: line })?.moved === false) || unknown;
}

/**
 * The asked files each test file read, by test file, and how: the files its
 * cases are named for or that it entered, else the ones it holds as a
 * precondition. A question about one file is of the file for every test file
 * it names or that entered it; a test file an answer was only read from read
 * none of them.
 */
function readersOf(answer: RanNamed, of: {
  readonly tests: readonly string[];
  readonly named: 'entered' | 'read' | undefined;
  readonly index: ExecutionIndex | undefined;
  readonly holding: HeldAsPrecondition | undefined;
}): ReadonlyMap<string, ReadonlyMap<string, 'entered' | 'precondition'>> {
  const readers = new Map<string, Map<string, 'entered' | 'precondition'>>();
  const add = (test: string, file: string, as: 'entered' | 'precondition') => {
    const files = readers.get(test) ?? new Map<string, 'entered' | 'precondition'>();
    if (files.get(file) !== 'entered') files.set(file, as);
    readers.set(test, files);
  };
  if (answer.changed === undefined) {
    if (answer.file === undefined || of.named === 'read') return readers;
    for (const test of of.tests) add(test, answer.file, answer.preconditionOf === undefined ? 'entered' : 'precondition');
    return readers;
  }
  for (const change of answer.changed) {
    const named = [...change.regions.flatMap((region) => [...region.tests, ...(region.stopped ?? [])]), ...change.cases];
    const entered = of.index === undefined ? [] : coveringTestsInFile(of.index, change.file).flatMap((range) => range.tests);
    for (const test of [...named, ...entered]) add(test.file, change.file, 'entered');
    for (const test of of.holding?.of.get(change.file) ?? []) add(test, change.file, 'precondition');
  }
  return readers;
}

function regionOf(answer: RanNamed, question: RanQuestion): Region {
  const target = answer.target;
  if (target === undefined) return undefined;
  const placement = question.placement;
  if ('line' in target || 'lines' in target) {
    const lines = 'line' in target ? { startLine: target.line, endLine: target.line } : target.lines;
    return { held: kindsAt(answer.file!, lines, question.index, placement).map((kind) => ({ ...lines, kind })) };
  }
  if (placement === undefined) return { unknown: `the record does not say which text of ${answer.file!} its lines are numbered in` };
  if (placement.frame === 'stale') return { unknown: `the record's lines of ${answer.file!} are not placed in its text as it is now` };
  // `covering` answers a function only of a module the record holds a block of it in.
  const module = question.index!.modules.find((candidate) => candidate.file === answer.file)!;
  const placed = placeRegions(module, placement);
  const held = functionsUnder(module.blocks, target.function).flatMap((block) => {
    const lines = placed.get(block)?.lines;
    return lines === undefined ? [] : [{ ...lines, kind: block.kind }];
  });
  // Several of one name are in the text and which is the recorded one is not known, so it is not said to be gone.
  const cut = held.length > 0 || placement.held === undefined ? undefined : sourceCut(placement.held, answer.file!, 'presence');
  if (cut !== undefined && regionsUnder(cut.rows, target.function).some(({ kind, source }) => source && kind === 'function')) {
    return { unknown: `the record does not say which ${target.function} of ${answer.file!} as it is now is the recorded one` };
  }
  return { held };
}
