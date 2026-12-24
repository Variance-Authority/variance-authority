// compass: variance-authority/runtime/attention
/**
 * Where to look, disclosed a level at a time: first the changed functions
 * holding code no case ran, and apart the ones holding code no case is known to
 * have run, by name; then, folded, each location; and for the
 * rest one row a function, with the cases that entered it, the cases that ran
 * a line the change wrote, and the test files they are in. Only the record
 * knows any of it — a reader of the diff, person or agent, cannot — so every
 * row is a name and a location a tool reading the comment can resolve. Case
 * titles are the JSON's: a comment has a length limit and a review does not.
 */

import { append } from '@variance-authority/core/append';
import { heardSplit, valued } from '@variance-authority/sense/case-said';
import { outermostOf } from '@variance-authority/sense/execution';
import { OperatorError } from '../exit.js';
import type { Review, ReviewCase, ReviewFile, ReviewRegion } from './review.js';
import { notKnown } from './review-words.js';

/** Functions named in the first line before the rest are counted. */
const CALLOUT = 5;
/** Files one sentence names before it counts the rest. */
export const FILES = 12;
/** Functions given a row before the rest are counted. */
const ROWS = 100;
/** Test files named on a row before the rest are counted. */
const TEST_FILES = 3;

const UNCOVERED = new Set(['hole', 'unwalked', 'unknown']);

export function uncovered(region: Pick<ReviewRegion, 'reach'>): boolean {
  return UNCOVERED.has(region.reach);
}

/** Whether no case is known to have run the region: one ran it in a text an edit wrote over. */
export function overwritten(region: Pick<ReviewRegion, 'reach'>): boolean {
  return region.reach === 'overwritten';
}

/** Whether the record names no case that ran the region: none did, or which one did is not known. */
export function unproven(region: Pick<ReviewRegion, 'reach'>): boolean {
  return uncovered(region) || overwritten(region);
}

/** `region`, and beside it the part of it whose lines could not be placed: no case is known to have run that one. */
export function withUnplacedPart(region: ReviewRegion): readonly ReviewRegion[] {
  if (region.partUnplaced !== true) return [region];
  return [region, { ...region, reach: 'overwritten', cases: 0, changedLineCases: 0, tests: [], called: [] }];
}

/** The regions a reader counts, `outermostOf` the file's. The JSON keeps every region. */
export function outermost(file: ReviewFile): readonly ReviewRegion[] {
  return outermostOf(file.regions ?? []);
}

/** What every sentence calls a module's own code, the region any import runs. */
export const TOP_LEVEL = 'the top level';

/** The function a region sits in: a branch or a closure is its enclosing function's, and a module's own code is its top level. */
export function functionOf(region: Pick<ReviewRegion, 'kind' | 'name'>): string {
  return region.kind === 'module' || region.name === '' ? TOP_LEVEL : region.name.split('/')[0]!;
}

/** What a region is, where a sentence names the region itself rather than the function it sits in: its kind and name, or the top level. */
export function regionKind(region: Pick<ReviewRegion, 'kind' | 'name'>): string {
  if (region.kind === 'module') return TOP_LEVEL;
  return region.name === '' ? region.kind : `${region.kind} ${region.name}`;
}

/**
 * The changed functions, and of them the ones holding code no case ran, by
 * name: the first thing a reader is told, before any location. Then the rest
 * holding code no case is known to have run, each function once, under the worse.
 */
export function uncoveredFunctions(review: Review): { readonly total: number; readonly names: readonly string[]; readonly overwritten: readonly string[] } {
  const all = new Set<string>();
  const names = new Set<string>();
  const lost = new Set<string>();
  for (const [file, region] of located(review)) {
    const key = `${file}\0${functionOf(region)}`;
    if (uncovered(region)) names.add(key);
    if (overwritten(region)) lost.add(key);
    all.add(key);
  }
  const named = (keys: Iterable<string>) => [...keys].map((key) => key.split('\0')[1]!);
  return { total: all.size, names: named(names), overwritten: named([...lost].filter((key) => !names.has(key))) };
}

/** What `--fail-on-uncovered` found: whether the check goes red, and what the log says about it. */
export interface UncoveredVerdict {
  readonly failed: boolean;
  readonly said: readonly string[];
}

/** A count of changed functions as every sentence opens: `1 of 2 changed functions has`. */
export function countOf(count: number, total: number): string {
  return `${count} of ${total} changed function${total === 1 ? '' : 's'} ${count === 1 ? 'has' : 'have'}`;
}

/** A second count, after `first` functions a sentence before it named. */
export function countAfter(first: number, count: number, total: number): string {
  return first === 0 ? countOf(count, total) : `${count} more ${count === 1 ? 'has' : 'have'}`;
}

/** Neither a module the record holds a row for nor a test file it holds cases of. */
function outsideRecord(review: Pick<Review, 'files'>): readonly ReviewFile[] {
  return review.files.filter((file) => file.recorded === false && file.cases === undefined && file.holdsCases !== true);
}

/** Code: what the module reader claims, and what the source index reads in any language. */
function isSource(file: ReviewFile): boolean {
  return file.verdict !== undefined || file.unread !== undefined || file.indexed === true;
}

/** The changed files the record holds nothing of, source or not: a file the change created is named whatever it holds. */
export function unrecordedFiles(review: Pick<Review, 'files'>): readonly string[] {
  return outsideRecord(review).filter((file) => isSource(file) || file.created === true).map((file) => file.file);
}

/** The changed source files the record holds nothing of, in any language a reader here reads: no function in them can be named. */
export function unrecordedSources(review: Pick<Review, 'files'>): readonly string[] {
  return outsideRecord(review).filter(isSource).map((file) => file.file);
}

const RUN_FIRST = 'Run the tests under the recorder before the review.';

/** Whether a run of this change is shown: the runs of a suite the review read name the commit under review and the tree holds nothing on top of it. A file that ran as the tree holds it shows none: an earlier push may have left that row. */
function ranHere({ runs, ranCommits, head }: Pick<Review, 'runs' | 'ranCommits' | 'head'>): boolean {
  if (head === undefined || head.dirty === true) return false;
  return runs?.commit === head.commit || ranCommits?.includes(head.commit) === true;
}

/** The changed files the record holds that no suite the review read ran as the tree holds them: a change that added or deleted code meets no row, so a row is no test of it. */
function staleFiles(review: Pick<Review, 'files'>): readonly ReviewFile[] {
  return review.files.filter((file) => file.ran !== true && file.recorded === true);
}

/** Whether the review's regions say what this change did: the named suite ran it, or, file by file, the suites it read did. */
export function ranThisChange(review: Pick<Review, 'record' | 'files'>): boolean {
  return review.record === 'ran' || (review.files.some((file) => file.ran === true) && staleFiles(review).length === 0);
}

/** Refuses a review that holds no run of this change, file by file across the suites it read. */
function refuseWithoutRun(review: Review): void {
  const stale = staleFiles(review);
  if (stale.length > 0) {
    throw new OperatorError(`--fail-on-uncovered reads a run of this change, and the record does not hold this change in ${namedList(stale.map((file) => file.file))}, so which changed functions ran is not known. ${RUN_FIRST}`);
  }
  const outside = unrecordedSources(review);
  if (outside.length > 0 && !ranHere(review)) {
    throw new OperatorError(`--fail-on-uncovered reads a run of this change, and nothing shows a run of this change, so whether one loaded ${namedList(outside)} is not known. ${RUN_FIRST}`);
  }
}

/**
 * The count the review prints, read as an exit: code in `hole`, `unwalked` and
 * `unknown` regions. A record from before the change says neither way, so a
 * file no suite ran as the tree holds it is refused, and so is source outside
 * the record when nothing shows a run. A changed file a run of this change did
 * not load has no answer, which is not the same as no case running it: a build
 * script is one, and a required check red on those would be turned off. It is
 * named, never counted, and so is code no case is known to have run.
 */
export function uncoveredVerdict(review: Review): UncoveredVerdict {
  refuseWithoutRun(review);
  const { total, names, overwritten } = uncoveredFunctions(review);
  return {
    failed: names.length > 0,
    said: [
      ...(names.length === 0 ? [] : [`${countOf(names.length, total)} code no case ran: ${namedList(names)}.`]),
      ...(overwritten.length === 0 ? [] : [`${countAfter(names.length, overwritten.length, total)} code ${notKnown(true)}: ${namedList(overwritten)}.`]),
      ...leftOutOfCount(review),
    ],
  };
}

/** A sentence for each changed source file the count says nothing of, the same on the log and in the comment. */
export function leftOutOfCount(review: Pick<Review, 'files'>): readonly string[] {
  return unrecordedSources(review).map((file) => `\`${file}\` changed and no run loaded it, so the count says nothing of it.`);
}

/** Which changed files hold recorded lines with no place in the tree, a sentence for each reason; undefined when none does. */
export function unplacedNote({ unplaced = [] }: Pick<Review, 'unplaced'>): string | undefined {
  const byReason = new Map<string, string[]>();
  for (const { file, reason } of unplaced) append(byReason, reason, file);
  if (byReason.size === 0) return undefined;
  return [...byReason].map(([reason, files]) =>
    `${namedList(files, FILES)}${files.length > FILES ? ' (`--format json` lists every file)' : ''}: ${reason}.`).join(' ');
}

/** The names as a sentence's part: the first few, and the rest counted. */
export function namedList(names: readonly string[], most: number = CALLOUT): string {
  const said = names.slice(0, most).map((name) => (name === TOP_LEVEL ? name : `\`${name}\``));
  return names.length > most ? `${said.join(', ')} and ${names.length - most} more` : said.join(', ');
}

/** Every location no case ran, then every one no case is known to have run, each folded under how many there are. */
export function uncoveredMarkdown(review: Review, mark: (region: ReviewRegion) => string): readonly string[] {
  const ran = ranThisChange(review);
  return [
    ...placesMarkdown(review, located(review).filter(([, region]) => uncovered(region)), ran ? 'no case ran' : 'no case in the record', mark),
    ...placesMarkdown(review, located(review).filter(([, region]) => overwritten(region)), notKnown(ran), mark),
  ];
}

/** The locations one answer holds, folded under how many places and functions they are, or nothing when there are none. */
function placesMarkdown(review: Review, rows: ReturnType<typeof located>, why: string, mark: (region: ReviewRegion) => string): readonly string[] {
  if (rows.length === 0) return [];
  const functions = new Set(rows.map(([file, region]) => `${file}\0${functionOf(region)}`)).size;
  return [
    '',
    `<details><summary>${mark(rows[0]![1])} Where ${why}: ${rows.length} place${rows.length === 1 ? '' : 's'} in ${functions} function${functions === 1 ? '' : 's'}</summary>`,
    '',
    ...rows.map(([file, region]) => `- ${where(review, file, region)} (${editLabel(file, region)})`),
    '',
    '</details>',
  ];
}

/**
 * Each changed function a case ran, one row each: the cases that entered it,
 * the ones that ran a changed line in it, and their test files. Before the
 * change has run, the same cases are the ones it might move.
 */
export function functionsMarkdown(review: Review, mark: (region: ReviewRegion) => string): readonly string[] {
  const rows = located(review).filter(([, region]) => region.kind === 'function' && !unproven(region));
  if (rows.length === 0) return [];
  const cases = new Set(rows.flatMap(([, region]) => region.called.map((test) => test.id))).size;
  const tests = new Set(rows.flatMap(([, region]) => region.tests)).size;
  const counted = cases === 0 ? '' : ` — ${cases} case${cases === 1 ? '' : 's'} in ${tests} test file${tests === 1 ? '' : 's'}`;
  const lines = ['', `<details><summary>🧪 ${ranThisChange(review) ? 'What ran' : 'What the record ran for'} ${rows.length} changed function${
    rows.length === 1 ? '' : 's'
  }${counted}</summary>`, '', ...unheardMarkdown(rows.flatMap(([, region]) => region.called))];
  lines.push('| | Function | Edit | Where | Cases entered | Ran a changed line | Test files |', '|---|---|---|---|--:|--:|---|');
  for (const [file, region] of rows.slice(0, ROWS)) {
    const named = region.tests.slice(0, TEST_FILES).map((test) => `\`${test}\``).join(', ');
    const more = region.tests.length > TEST_FILES ? ` and ${region.tests.length - TEST_FILES} more` : '';
    lines.push(`| ${mark(region)} | \`${region.name}\` | ${editLabel(file, region)} | ${place(review, file, region)} | ${region.cases}${spanned(region.called)}${readsMarkdown(region.called)} | ${
      region.changedLineCases
    } | ${named}${more} |`);
  }
  if (rows.length > ROWS) lines.push('', `${rows.length - ROWS} more function${rows.length - ROWS === 1 ? ' is' : 's are'} in the review's JSON.`);
  return [
    ...lines,
    '',
    'A case entered a function when it called into it, and ran a changed line when it entered the function and `variance covering --line` names it for a changed line in it. Case titles are in the review\'s JSON.',
    '',
    '</details>',
  ];
}

/** What kind of edit wrote a region, as a reader says it. */
function editLabel(file: string, region: ReviewRegion): string {
  if (region.edit !== 'moved') return region.edit;
  return region.movedFrom === undefined || region.movedFrom === file ? 'moved within the file' : `moved from \`${region.movedFrom}\``;
}

/**
 * How many of the cases the record did not listen to for preconditions. A case
 * that said nothing prints bare, and so does one nobody listened to, so the
 * second is counted here rather than read as the first — the way `covering
 * --where` answers it.
 */
function unheardMarkdown(called: readonly ReviewCase[]): readonly string[] {
  const heard = new Map(called.map((one) => [one.id, one.preconditions !== undefined]));
  const unheard = [...heard.values()].filter((said) => !said).length;
  if (unheard === 0) return [];
  if (unheard === heard.size) return ["The record holds no case's preconditions, so the state these cases ran under is unmeasured.", ''];
  return [`${unheard} of ${heard.size} case${heard.size === 1 ? '' : 's'} ${unheard === 1 ? 'was' : 'were'} recorded without preconditions, so the state ${
    unheard === 1 ? 'it' : 'they'
  } ran under is unmeasured.`, ''];
}

/** How the cases that entered a region split by what the code read, after its count. */
function readsMarkdown(called: readonly ReviewCase[]): string {
  const split = heardSplit(called);
  return split === '' ? '' : `; ${escape(split).replaceAll('|', '\\|')}`;
}

/**
 * Every value of a name the cases said, where they said more than one: the
 * conditions the function ran under, which a reader would otherwise ask
 * `covering --where` for. A name said at one value does not split the cases,
 * so it is left to the case lines.
 */
function spanned(called: readonly ReviewCase[]): string {
  const byName = new Map<string, Map<string, NonNullable<ReviewCase['preconditions']>[number]>>();
  for (const held of called.flatMap((one) => one.preconditions ?? [])) {
    // A value is keyed by how it prints: `true` and `'true'` print apart (`flag`, `flag=true`), and a record as its JSON.
    byName.set(held.name, (byName.get(held.name) ?? new Map()).set(valued(held), held));
  }
  const said = [...byName]
    .filter(([, values]) => values.size > 1)
    .sort(([left], [right]) => order(left, right))
    .flatMap(([, values]) => [...values].sort(([left], [right]) => order(left, right)).map(([, held]) => escape(valued(held)).replaceAll('|', '\\|')));
  return said.length === 0 ? '' : `; ran under ${said.join(', ')}`;
}

/**
 * Case titles as the tree their file declares: a level for each `describe` a
 * case sits in, under a list item the caller wrote for the file.
 */
export function caseTree(titled: readonly { readonly path: readonly string[]; readonly mark?: string }[]): readonly string[] {
  const out: string[] = [];
  let open: readonly string[] = [];
  for (const { path, mark } of titled) {
    let shared = 0;
    while (shared < open.length && shared < path.length - 1 && open[shared] === path[shared]) shared += 1;
    for (let depth = shared; depth < path.length - 1; depth += 1) out.push(`${'  '.repeat(depth + 1)}- ${path[depth]}`);
    out.push(`${'  '.repeat(path.length)}- ${mark === undefined ? '' : `${mark} `}${path[path.length - 1]}`);
    open = path.slice(0, -1);
  }
  return out;
}

/**
 * The regions no case is known to have run, then every other changed function
 * by its own answer — not the outermost, which is the module's top level
 * whenever that ran. A part that could not be placed is its own region's, so
 * it stands though that region reads as part of the one around it. By file and
 * line: the order a reviewer works in.
 */
export function located(review: Pick<Review, 'files'>): readonly (readonly [string, ReviewRegion])[] {
  return review.files
    .flatMap((file) => [
      ...outermost(file).filter(unproven),
      ...(file.regions ?? []).filter((region) => region.partUnplaced === true).flatMap(withUnplacedPart).filter(unproven),
      ...(file.regions ?? []).filter((region) => region.kind === 'function' && !region.name.includes('/') && !unproven(region)),
    ].map((region) => [file.file, region] as const))
    .sort(([leftFile, left], [rightFile, right]) => order(leftFile, rightFile) || left.startLine - right.startLine);
}

function lines(region: ReviewRegion): string {
  return region.startLine === region.endLine ? `${region.startLine}` : `${region.startLine}-${region.endLine}`;
}

/** `path:line` or `path:start-end`, and what is there: a branch or loop is named by the function holding it. */
function where(review: Review, file: string, region: ReviewRegion): string {
  const name = region.kind === 'module' || region.name === '' ? regionKind(region) : region.kind === 'function' ? `function \`${region.name}\`` : `${region.kind} in \`${region.name}\``;
  return `${place(review, file, region)} ${name}`;
}

/** `path:line` or `path:start-end`, linked to the commit the review read when the host shows it. */
function place(review: Review, file: string, region: ReviewRegion): string {
  const at = `\`${file}:${lines(region)}\``;
  const blob = review.head?.blob;
  if (blob === undefined) return at;
  const anchor = region.startLine === region.endLine ? `L${region.startLine}` : `L${region.startLine}-L${region.endLine}`;
  return `[${at}](${blob}/${file.split('/').map(encodeURIComponent).join('/')}#${anchor})`;
}

function escape(value: string): string {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}

function order(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}
