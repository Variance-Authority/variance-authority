/**
 * Which named tests covered this line.
 *
 * The inverse of [`reach`](./reach-command.ts). That one walks the import graph
 * forward from a diff and answers *what could this change touch*; this one
 * reads a recorded run backwards from one piece of source and answers *what
 * already went there*. One is structure and needs no history; this one is
 * evidence and exists only where a suite has been recorded.
 *
 * The reading is three library calls, and it was three library calls for a
 * while: whoever wanted it wrote a script around `coveringTests`. That is a
 * fine shape for a program and the wrong one for the two readers who ask this
 * question most — a person deciding whether a test still earns its place, and
 * an agent holding a line number it is about to change. Neither wants to author
 * a file to ask one question, and an agent that has to will ask a worse
 * question instead.
 *
 * Execution says where a test went, never why the trip was worth taking. So
 * this prints named tests and stops: nothing here says a test is redundant, and
 * a list of six is the beginning of the question *why do all of these need this
 * code*, not the answer to it.
 *
 * No depth is printed. `ExecutionCrossing.distance` is call-stack depth, which
 * ADR-0056 forecloses recording, so this project's collector writes zero into
 * it everywhere — a column of zeroes beside every witness advertised a reading
 * nothing here has ever produced. What a reader wanted from it is *how far
 * away is this test*, and that is import hops rather than stack frames:
 * `--at-distance 0-3` narrows the list to tests within three imports of the
 * file, and `--in-package` to tests that share its package. Both are measured
 * on demand, off the file graph, in [`covering-reach.ts`](./covering-reach.ts).
 */

import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { recordedCommit, type ProbeCutGap } from '@variance-authority/sense/coverage';
import type { ChangingCommit, CoveringChange, CoveringRegion } from '@variance-authority/sense/covering';
import type { CoveringTest, ExecutionTest, ExecutionIndex, RangeState } from '@variance-authority/sense/execution';
import type { HeldLines } from '@variance-authority/sense/change';
import { OperatorError } from '../exit.js';
import { answerGap, GapRefusal, type EvidenceGap } from './evidence-gap.js';
import { refusalGap } from './refusal-gap.js';
import type { FoundRecord, RecordSource } from './suite-base.js';
import { cutGap, probesGap, probesNote, type ProbesGap } from './probes-gap.js';
import { hopsToTests } from './covering-reach.js';
import { calledInto, coveringFiles, type CoveringFile } from './covering-files.js';
import { RecordOlder } from './covering-unloaded.js';
import { motionFor, type CoveringMotion } from './covering-motion.js';
import { scopeCases, type CoveringScope } from './covering-scope.js';
import { nothingChanged } from './covering-since.js';
import { listedIn, whereCases, whereOver, type CoveringWhere } from './covering-where.js';
import { heldText, placementFor, type recordOf, type CoveringRange } from './covering-frame.js';
import { foundToRead, missedSaid, recordAt } from './covering-read.js';
import { answersBeside, besideIndex } from './covering-beside.js';
import { ranOf, type CoveringRan, type RanQuestion } from './covering-ran.js';
import { runsOnce } from './record-runs.js';
import type { UnrunPart } from './covering-at.js';
import { lineStatus, overGoneText, type AskedLines } from './covering-lines.js';
import { ask, readIndex, type IndexReader } from './covering-ask.js';
import { graphOnce, type Graph } from './gap-selection.js';
import type { CoveringAt, CoveringQuestion, ParsedCovering } from '../covering-args.js';

/**
 * How the answer is written. `text` reads; `refs` names every case once, for an
 * agent that pays per token; `json` is for whatever asks next.
 */
export type CoveringFormat = 'text' | 'refs' | 'json';

/** A changed region, and the one state it is painted as. */
export interface StatedRegion extends CoveringRegion {
  readonly state?: RangeState;
  /** Under `--since` with `--cases`: `entered` when a chosen case ran it, `overwritten` when they ran only the text an edit replaced. */
  readonly stood?: 'entered' | 'overwritten';
}

/** A changed file, its regions stated. */
export interface StatedChange extends Omit<CoveringChange, 'regions'> {
  readonly regions: readonly StatedRegion[];
  /** Under `--cases`: the commits since the ref that changed the file, newest first; none when only the working tree did. */
  readonly commits?: readonly ChangingCommit[];
  /** Under `--cases`: how many of its changes the record cannot say the cases reached. Absent when none. */
  readonly unknown?: number;
}

/** A line, a run of lines, or a recorded function or the scope that holds some. */
export type CoveringTarget =
  | { readonly line: number }
  | { readonly lines: HeldLines }
  | { readonly function: string };

/** What was asked, and what the record said about it. */
export interface Covering {
  /** The file the question named, absent when it named a diff. */
  readonly file?: string;
  /** The ref a diff was taken against, present only under `--since`. */
  readonly since?: string;
  /** Present when the question named a diff: one entry per changed file, or under `--cases` per changed file the cases stood on. */
  readonly changed?: readonly StatedChange[];
  /**
   * Under `--since` with `--cases`, the changed files left out: `files` the record
   * says the cases did not reach, and `unknown` the record cannot say of.
   */
  readonly unreached?: { readonly files: number; readonly unknown: number };
  /** The line, run of lines or function the question named, in the text as it is now; absent when it named none. */
  readonly target?: CoveringTarget;
  /**
   * `file` when an edit to every line the answer read charges the module's own
   * region — a line only the module holds, or one that opens or closes a
   * function the module encloses: the record says the module was loaded and
   * nothing finer, so the cases are the ones that loaded the file.
   */
  readonly grain?: 'file';
  /**
   * Under a run of lines that also holds finer ones: the lines whose edit
   * charges the module's own region, for which the cases are the ones that
   * loaded the file. In the text as it is now.
   */
  readonly fileGrain?: readonly HeldLines[];
  /** Under a run of lines: the lines no recorded region holds, which no case can be said to have run. In the text as it is now. */
  readonly outside?: readonly HeldLines[];
  /**
   * In the asked file or lines: the lines written since the recording,
   * which no case has run: neither the text the record's lines are numbered in
   * holds them, nor any text a case that crossed the file ran over. In the text
   * as it is now; never a line of `overwritten` or `unknown`.
   */
  readonly written?: readonly HeldLines[];
  /**
   * In the asked file or lines: the lines the record has no place for
   * where whether a case ran them is not known, since the record cannot say
   * which text a case that crossed the file ran over, and the lines of a recorded
   * region whose place in the text is not known, with why. In the text as it is
   * now; never a line of `written` or `overwritten`.
   */
  readonly unknown?: { readonly lines: readonly HeldLines[]; readonly why: string };
  /**
   * In the asked file, lines or function: the lines of a text a case ran
   * over where a run over another text has landed since, so which case ran them
   * is not known. A line the record has no place for that a text a case ran over
   * holds is one; so is a line of a region a case is flagged on as having run it
   * over a text written over since, and that no named case called into. In the
   * text as it is now.
   */
  readonly overwritten?: readonly HeldLines[];
  /** Present when the question named a line or a function. */
  readonly tests?: readonly CoveringTest[];
  /** With `tests` or `ranges`: the cases gathered by test file, the most cases first, nearest first under `--hops`. */
  readonly files?: readonly CoveringFile[];
  /** Under `--hops`, when no distance could be measured: why. */
  readonly hopsGap?: string;
  /**
   * Present with `tests`, when it could be told: the cases that could have
   * reached the line or function and stopped before entering it. With no
   * `tests`, a non-empty list is a hole and an empty one is unwalked. Read,
   * like `state`, before `--where` narrows the cases: it is evidence for the
   * state, which is a claim about every case, not about the ones listed.
   */
  readonly stopped?: readonly ExecutionTest[];
  /** With `tests`: the one state the line or function is painted as, when it can be told, over the cases before `--where`. */
  readonly state?: RangeState;
  /**
   * With `--function` and a case that entered it: the outermost parts of it no
   * case ran, as the review reads them, over the cases before `--where`. Read
   * only under a `recorded` or `mapped` frame, since under `stale` no recorded
   * line is a place in the held text.
   */
  readonly unrun?: readonly UnrunPart[];
  /**
   * With `--function` under a `mapped` frame: an edit between the text the
   * line numbers are recorded in and the held one touched the function, or
   * removed it, so its recorded lines are carried, not kept. Absent under
   * `mapped` when no edit touched it; under `recorded` nothing was edited, and
   * under `stale` no recorded line is a place to tell. Which text each test
   * file ran over is `ran`'s to say.
   */
  readonly moved?: true;
  /** Present when the question named a file and nothing narrower. */
  readonly ranges?: readonly CoveringRange[];
  /**
   * Present instead of every other reading when the record holds no line of
   * the file and test files hold it as a precondition: those files, which a
   * change to it selects whole (`covering-unloaded.ts`).
   */
  readonly preconditionOf?: readonly string[];
  /** With `preconditionOf`: whether the run loaded the file uninstrumented, or no row holds it: the suite declares it (a native source no probe reaches), or a test file imported it as text (`?raw`). */
  readonly held?: 'loaded' | 'unrecorded';
  /** With `preconditionOf`: how many test files the reading holds, so that every one of them is said as that. */
  readonly among?: number;
  /**
   * Where the recorded line numbers stand in the held text, when the file
   * could be framed against the snapshot: `recorded` when the held text is the
   * one the lines are numbered in, `mapped` when it differs and that text was
   * found, so every range is carried to where it stands now, and `stale` when
   * it differs and that text was not found — then no range is given, because
   * none of them is a place in anything held, and `tests` names the cases that
   * ran code in the file. On an answer about the whole file, a line, a run of
   * lines or a function alike. Absent when nothing held a digest to check, no
   * text was held to check it against (`unheld`), or no line is recorded
   * (`preconditionOf`). The frame is numbering only: which text each test file
   * ran over is `ran`'s to say.
   */
  readonly frame?: 'recorded' | 'mapped' | 'stale';
  /** The asked file is not on disk and no `--text` was given, so nothing is framed, and any lines given are the record's. */
  readonly unheld?: true;
  /** Where the index was read, for a program to check an empty answer against; the text answers name no file. */
  readonly from: string;
  /** Present under `--cases`: the cases the answer was read from, which are not the suite. */
  readonly scope?: CoveringScope;
  /** Under `--where`: how many of the cases that covered it said it, and what could not be read. */
  readonly where?: CoveringWhere;
  /** Under `--against`, or `--cases last`: the regions whose cases moved since the base. */
  readonly motion?: CoveringMotion;
  /**
   * The commit the record stands at, present on every answer whose record
   * names a commit. A diff under `--since` is measured from it.
   */
  readonly at?: string;
  /**
   * Where and when the test files the answer names last ran, and whether they
   * ran over the asked text, which is how fresh and how actual it is
   * (`covering-ran.ts`). When it names none, the test files that entered the
   * asked file, else those of every case it was read from. Absent under
   * `--format refs`, and when there are none.
   */
  readonly ran?: CoveringRan;
  /**
   * What a narrowing did, when one was asked for.
   *
   * Present only under `--at-distance` or `--in-package`, and printed whichever
   * way the answer went: a short list and an empty one both read as *few tests
   * go here* unless the reader is told that most of them were filtered out.
   */
  readonly narrowed?: {
    readonly kept: number;
    readonly of: number;
    readonly notes: readonly string[];
  };
  /**
   * Present when the record was cut under probes this build does not place:
   * the answer is the record's, and this says what the difference leaves
   * open, for the asked file when one was asked (`probes-gap.ts`).
   */
  readonly probes?: ProbesGap & { readonly cut?: ProbeCutGap; readonly note: string };
  /** The one question the answer leaves open, and the run that closes it (`evidence-gap.ts`). Absent when nothing is open. */
  readonly gap?: EvidenceGap;
  /** Whose record answered. Absent for a suite not given to a share, which has only the one, and under `--execution`, which names its own. */
  readonly source?: RecordSource;
}

/**
 * Read the per-case execution index and ask it about one piece of source.
 *
 * The default path is where a recorded run writes the index, so the common
 * question needs no flag but `--file`. A missing file is refused rather than
 * answered empty: an empty list here reads as *no test covers this line*, which
 * is the sentence that gets a test deleted.
 *
 * @param graph The checkout's file graph, read at most once for the whole
 * invocation: a caller asking several suites hands every one the same.
 */
export function covering(request: CoveringQuestion, graph: Graph = graphOnce(request.root)): Promise<Covering> {
  return answered(request, graph);
}

/** {@link covering}'s answer, read from `beside`'s record instead when one is given. */
async function answered(request: CoveringQuestion, graph: Graph, beside?: Beside): Promise<Covering> {
  // Kept as asked: `request` names the record it read once one is found.
  const original = request;
  let scope: CoveringScope | undefined;
  let full: ExecutionIndex | undefined;
  let whole: ExecutionIndex | undefined;
  // The index the answer is read from, once `--cases`, `--where` and `--read` narrowed it.
  let asked: ExecutionIndex | undefined;
  let where: CoveringWhere | undefined;
  let reached: readonly ExecutionTest[] | undefined;
  // Another record answers the test files `beside` holds: the rest is this one's.
  const answers = beside === undefined ? undefined : answersBeside(beside.held, (file) => existsSync(join(request.root, file)));
  const reader: IndexReader = async (from, changed) => {
    const read = await readIndex(from, changed);
    const recorded = answers === undefined ? read.index : besideIndex(read.index, answers);
    whole = recorded;
    let index = recorded;
    if (request.cases !== undefined) {
      ({ index, scope } = await scopeCases((full = recorded), from, request.cases, request.root));
    }
    asked = index;
    const narrowed = beside !== undefined || request.cases !== undefined || request.where !== undefined || request.read !== undefined
      ? { narrowed: true as const } : {};
    if (request.where === undefined && request.read === undefined) return { index, files: read.files, recorded: recorded.tests, ...narrowed };
    const kept = whereCases(index, request.where ?? [], request.read ?? []);
    where = kept.where;
    asked = kept.index;
    return { index: kept.index, files: read.files, recorded: recorded.tests, before: index, ...narrowed };
  };
  let answer: Covering;
  let record: Awaited<ReturnType<typeof recordOf>>;
  // The asked text is read once, and framed at most once, for the answer and its freshness alike.
  let text: string | undefined;
  let placed: ReturnType<typeof placementFor> | undefined;
  let ranOther: ReadonlyMap<string, readonly string[]> | undefined;
  let lines: AskedLines | undefined;
  let entered: readonly ExecutionTest[] | undefined;
  let unfiltered: RanQuestion['unfiltered'];
  // No record has anything to say of a change with no lines, so none is fetched for it.
  if (request.since !== undefined && request.listed.lines.size === 0) throw nothingChanged(request.since);
  // `--execution` names its record, so nothing is asked of the share. Every other question reads the record every
  // base reader reads, and a handed text, an editor's repaint, reads it without waiting for the wire.
  const handed = request.since === undefined && (request.text !== undefined || request.held !== undefined);
  let found: FoundRecord | undefined;
  let from = request.execution;
  try {
    if (request.execution === undefined) found = beside?.found ?? await foundToRead(request, handed ? { fetch: 'never' } : {});
    ({ from, record } = await recordAt(request, found));
    if (found !== undefined) request = { ...request, record: found.at };
    text = request.since === undefined ? await heldText(request as CoveringAt) : undefined;
    const held = {
      text,
      placing: () => (placed ??= placementFor(request as CoveringAt, record?.snapshot, text)),
      ranOther: (other: ReadonlyMap<string, readonly string[]>) => {
        ranOther = other;
      },
      lines: (asked: AskedLines) => {
        lines = asked;
      },
      entered: (tests: readonly ExecutionTest[], all?: RanQuestion['unfiltered']) => {
        entered = tests;
        unfiltered = all;
      },
    };
    answer = await ask(request, reader, graph, { from, at: record?.at }, held, (tests) => {
      reached = tests;
    });
  } catch (error) {
    if (!(error instanceof OperatorError)) throw error;
    // The text read here is handed on, so a buffer on standard input is not read again empty.
    const again = text === undefined ? original : { ...original, held: text };
    const instead = beside === undefined && error.kind === 'unloaded' ? await askedBeside(again, graph, found?.beside, whole) : undefined;
    if (instead !== undefined) return instead;
    // The refusal is the answer: a gap that cannot be worked out leaves it standing, never replaces it.
    const older = error instanceof RecordOlder ? { commit: error.commit, record: error.from } : {};
    const gap = await refusalGap(error.kind, request, whole, { ...older, graph, found })
      .catch((failed: unknown) => {
        if (failed instanceof OperatorError) return undefined;
        throw failed;
      });
    // An answer that the record holds nothing of the file is still the record's, and still carries the gap;
    // a refusal of anything else, such as a `--where` the record never measured, is not about its probes.
    // The refusal is the answer; a record that cannot be found again only leaves it without a note.
    const probes = from === undefined || !RECORD_SHAPED.has(error.kind ?? '') ? undefined : await gapOf(request, from, undefined);
    // No record was held: what the mainline answered is why, and the only thing a reader can act on.
    const missed = missedSaid(found);
    if (probes === undefined && gap === undefined && missed === undefined) throw error;
    const said = [error.message, ...(probes === undefined ? [] : [probes.note]), ...(missed === undefined ? [] : [`${missed}.`])].join(' ');
    const kind = error.kind === undefined ? {} : { kind: error.kind };
    throw gap === undefined ? new OperatorError(said, { ...kind, cause: error }) : new GapRefusal(said, { ...kind, gap, cause: error });
  }
  // Counts are read among every case the question reached before `--where` and `--read` narrowed it.
  if (where !== undefined) {
    const listed = listedIn(answer);
    where = whereOver(where, listed, reached ?? listed);
  }
  const runs = runsOnce(answer.from, request.root);
  const motion = await motionFor(request, answer.from, scope, full);
  const hops = answer.tests !== undefined && request.since === undefined && request.hops === true ? await hopsToTests(request) : undefined;
  // A whole file ranks its test files as a line does, over every case that called into one of its ranges.
  const called = answer.tests ?? (answer.ranges === undefined ? undefined : calledInto(answer.ranges));
  const files = called === undefined || whole === undefined ? undefined : coveringFiles(called, whole, hops?.byFile);
  const probes = await gapOf(request, answer.from, whole);
  const at = record?.at;
  const framed = placed === undefined ? undefined : await placed;
  const placement = framed === undefined || 'unheld' in framed ? undefined : framed;
  // Whole-file ranges account for the record. The edit can also hold lines outside it.
  const unplaced = answer.ranges === undefined ? undefined : placement?.unplacedLines?.();
  const readLines = lines ?? (unplaced === undefined || unplaced.length === 0 ? undefined : { placed: [], unplaced, ...(answer.unknown === undefined ? {} : { unsure: answer.unknown }) });
  // Refs say no freshness, but whether a case ran over the text of a line the record has no place for is read off the same runs.
  const read = request.format === 'refs' && (readLines?.unplaced ?? []).length === 0
    ? {}
    : await ranOf(answer, {
      root: request.root,
      snapshot: record?.snapshot,
      at,
      runs,
      ...('listed' in request ? { base: request.listed.base } : {}),
      ...(text === undefined ? {} : { held: text }),
      // A text handed in is not the one on disk the source index names.
      ...(text !== undefined && handed ? { handed: true as const } : {}),
      ...(placement === undefined ? {} : { placement }),
      ...(asked === undefined ? {} : { index: asked }),
      ...(ranOther === undefined ? {} : { ranOther }),
      ...(readLines === undefined ? {} : { unplaced: readLines.unplaced }),
      ...(entered === undefined ? {} : { entered }),
      ...(unfiltered === undefined ? {} : { unfiltered }),
    });
  const ran = request.format === 'refs' ? undefined : read.ran;
  const ranOver = answer.file === undefined || !readLines?.unplaced.length ? read.ranOver : await overGoneText(request, answer.file, read.ranOver);
  const said: Covering = readLines === undefined ? answer : { ...answer, ...lineStatus(readLines, ranOver) };
  const source = { root: request.root, suite: request.suite, execution: request.execution, record: answer.from, graph };
  const gap = whole === undefined ? undefined : await answerGap({ ...said, ...(files === undefined ? {} : { files }) }, whole, source);
  return {
    ...said,
    ...(at === undefined ? {} : { at }),
    ...(ran === undefined ? {} : { ran }),
    ...(probes === undefined ? {} : { probes }),
    ...(files === undefined ? {} : { files }),
    ...(hops?.unread === undefined ? {} : { hopsGap: hops.unread }),
    ...(scope === undefined ? {} : { scope }),
    ...(where === undefined ? {} : { where }),
    ...(motion === undefined ? {} : { motion }),
    ...(gap === undefined ? {} : { gap }),
    ...(found?.source === undefined ? {} : { source: found.source }),
  };
}

/** The mainline record a question reads in place of a checkout's own, and the test files the own record answers. */
interface Beside {
  readonly found: FoundRecord;
  readonly held: ReadonlySet<string>;
}

/**
 * The answer of `beside`, the mainline record `suiteBase` reads beside a
 * checkout's own `own` that holds part of the suite, to a file the own one
 * never loaded. Absent when there is none and when it refuses the file too:
 * the own refusal stands.
 */
async function askedBeside(
  request: CoveringQuestion,
  graph: Graph,
  beside: FoundRecord | undefined,
  own: ExecutionIndex | undefined,
): Promise<Covering | undefined> {
  if (beside === undefined || own === undefined || request.since !== undefined) return undefined;
  const held = new Set(own.tests.map((test) => test.file));
  try {
    // Read bare: the runs this checkout made over uncommitted edits are of test files the own record holds, so none is laid over it.
    return await answered(request, graph, { found: beside, held });
  } catch (error) {
    if (error instanceof OperatorError) return undefined;
    throw error;
  }
}

/** The refusals that say what the record holds of the file, and so are answered from it with its gap beside them. */
const RECORD_SHAPED: ReadonlySet<string> = new Set(['older', 'unloaded']);

/**
 * The probes gap of the record `from`, with, for one asked file the record
 * holds, how its regions there stand against this build's cut.
 */
async function gapOf(request: ParsedCovering, from: string, index: ExecutionIndex | undefined): Promise<Covering['probes']> {
  const gap = await probesGap(from, request.root, request.suite);
  if (gap === undefined) return undefined;
  // `covering --file` is where a note sends a reader for one file's cut, so when it compared none it says why, not where to ask.
  const module = index?.modules.find((candidate) => candidate.file === request.file);
  const cut: ProbeCutGap | undefined = request.file === undefined
    ? undefined
    : module === undefined
      ? { file: request.file, unread: 'the record holds no region of it' }
      : await cutGap(request.root, await recordedCommit(from), module.file, module.blocks);
  return { ...gap, ...(cut === undefined ? {} : { cut }), note: probesNote(gap, cut, '--execution') };
}
