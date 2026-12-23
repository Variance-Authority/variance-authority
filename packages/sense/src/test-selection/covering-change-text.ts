import { heldText } from './case-said.js';
import { regionRecord, stateOf, type RangeState } from './range-state.js';
import type { CoveringChange } from './covering-change.js';
import type { CoveringTest, ExecutionTest } from './reverse.js';

/**
 * A changed region with the state its caller read, when the caller read one.
 *
 * The listed cases can be fewer than the ones that covered the region — the CLI
 * lists only the cases `--where` kept, and states the region over all of them —
 * so where a state is given, it is what the words say, not the list's length.
 */
export type StatedCoveringRegion = CoveringChange['regions'][number] & {
  readonly state?: RangeState;
  /** Read from chosen cases' side: `entered` when they ran it, `overwritten` when they ran only the text an edit replaced. */
  readonly stood?: 'entered' | 'overwritten';
};

/** A commit since the ref that changed a file, as git names it. */
export interface ChangingCommit {
  readonly commit: string;
  readonly subject: string;
}

/**
 * A changed file whose regions may carry the state their caller read, and,
 * when the question was asked from the cases' side, the commits since the ref
 * that changed it: none when the change is in the working tree alone.
 */
export type StatedCoveringChange = Omit<CoveringChange, 'regions'> & {
  readonly regions: readonly StatedCoveringRegion[];
  readonly commits?: readonly ChangingCommit[];
  /** Read from chosen cases' side: how many of the file's changes the record cannot say they reached. */
  readonly unknown?: number;
};

/**
 * The review reading, in words, which the CLI prints under
 * `variance covering --since`.
 *
 * It lives beside {@link coveringChange} rather than in its caller, because
 * the words are about the shape rather than about the transport — the same
 * reason `@variance-authority/distill` ships `formatDistillation` next to
 * `distill`. Text is the output format here and there is no other: an agent
 * reads the prose, and a program that wants the data calls `coveringChange` and
 * has the value already.
 */

/**
 * Where the reading came from, said once at the top when the caller knows.
 *
 * A caller handed an index rather than a file cannot honestly name a path or a
 * ref. So every field is optional, and an absent `since` or `from` prints
 * nothing, rather than the caller passing a placeholder that reads like an
 * answer. A record read from a path names the
 * commit it stands at or none, and the heading says which.
 */
export interface CoveringChangeHeading {
  /** The ref the diff was taken against. */
  readonly since?: string;
  /** Where the record was read. Its presence prints the provenance line; the path itself is the JSON answer's `from`, not the text's. */
  readonly from?: string;
  /** The commit the record stands at. The diff is measured from it. Absent beside `from` when the record names none. */
  readonly at?: string;
  /**
   * Present when the answer was read from chosen cases and keeps only the
   * changed files they stood on: of the files it left out, `files` the record
   * says they did not reach and `unknown` it cannot say of.
   */
  readonly unreached?: Unreached;
}

/**
 * The counts first, then the regions that produced them.
 *
 * The header is the part a reviewer acts on, so it leads. Two numbers matter
 * and neither is a percentage: regions the change touched that no case covered
 * by a route it chose, and regions one case alone covered. The first is a hole
 * in the evidence; the second is evidence resting on a single point, which is
 * the reading a line count cannot express at all.
 *
 * A case that was only inside a region while its module evaluated is counted
 * apart. It was present, it did not go there, and folding the two together
 * would make every module-scope constant look as watched as the function under
 * it.
 */
export function formatCoveringChange(
  changed: readonly StatedCoveringChange[],
  heading: CoveringChangeHeading = {},
): string {
  const witness = (test: CoveringTest | ExecutionTest): readonly string[] => [`    ${describe(test)}${heldText(test)}`];
  const regions = changed.flatMap((file) => file.regions);
  const unlisted = regions.filter((region) => region.tests.length === 0 && !covered(region.state));
  // A region a case ran in another text is neither covered here nor known not to be.
  const loaded = unlisted.filter(ranLoading);
  const blind = unlisted.filter((region) => region.overwritten === undefined && !ranLoading(region));
  const elsewhere = unlisted.length - blind.length - loaded.length;
  const holes = blind.filter((region) => (region.stopped?.length ?? 0) > 0);
  const alone = regions.filter((region) =>
    region.state === undefined ? region.tests.length === 1 && region.overwritten === undefined : region.state === 'alone');
  const silent = changed.filter((file) => !file.recorded && file.cases.length === 0);

  const since = heading.since === undefined ? '' : ` since ${heading.since}`;
  if (heading.unreached !== undefined && changed.length === 0) return [noneStood(heading.unreached, since), ...source(heading)].join('\n');
  const lines = heading.unreached !== undefined ? [stoodText(changed, heading.unreached, since), ...source(heading)] : [
    `${count(changed.length, 'changed file')}${
      heading.since === undefined ? '' : ` since ${heading.since}`
    }, ${count(regions.length, 'changed region')}: ${blind.length} nothing covered${
      holes.length === 0 ? '' : ` (${holes.length} of them ${holes.length === 1 ? 'a hole' : 'holes'})`
    }, ${elsewhere === 0 ? '' : `${elsewhere} covered only in another text, `}${loaded.length === 0 ? '' : `${loaded.length} run only while the module loaded, `}${alone.length} covered by one case.`,
    ...source(heading),
  ];

  for (const file of changed) {
    lines.push('', file.file);
    if (file.commits !== undefined) lines.push(...commitLines(file.commits, since));
    if (file.cases.length > 0) {
      lines.push(
        `  a test file — ${count(file.cases.length, 'named case')} declared here, which is ` +
          'what changed rather than what was covered:',
      );
      for (const test of file.cases) for (const line of witness(test)) lines.push(line);
    }
    if (!file.recorded) {
      if (file.cases.length === 0) {
        lines.push(
          file.absentAt === undefined
            ? '  no row — the recorded run never loaded this file, which is not the same as nobody covering it'
            : `  no row — ${absentText(file.absentAt)}`,
        );
      }
      continue;
    }
    if (file.regions.length === 0) {
      lines.push('  in the index, and the change landed on no recorded region of it');
      continue;
    }
    for (const region of file.regions) {
      lines.push(`  ${extent(region)} — ${region.stood === 'overwritten' ? 'overwritten, not entered: ' : ''}${claim(region)}${ranLoading(region) ? '' : carried(region.passengers)}`);
      // One push per line: a region every case of a hub entered names more of them than a call takes as arguments.
      for (const test of region.tests) for (const line of witness(test)) lines.push(line);
      if (ranLoading(region)) for (const test of region.passengers ?? []) for (const line of witness(test)) lines.push(line);
      for (const test of region.stopped ?? []) lines.push(`    stopped first: ${describe(test)}`);
    }
    if (file.unknown !== undefined) lines.push(unknownHere(file.unknown));
  }

  if (heading.unreached !== undefined) {
    if (heading.unreached.files + heading.unreached.unknown > 0) lines.push('', unreachedText(heading.unreached, since));
  } else if (silent.length > 0) {
    lines.push(
      '',
      `${silent.length} changed path${silent.length === 1 ? ' has' : 's have'} no row here at all. ` +
        'The reading above is about the rest of the diff.',
    );
  }
  return lines.join('\n');
}

/**
 * The summary of an answer read from chosen cases: what it lists and nothing
 * else, so it never counts a region it does not show nor shows one it reads
 * as none, and a region the cases ran only in the text an edit replaced is
 * counted apart from the ones they entered. A changed test file that declares the cases is listed with no
 * region, and said as that.
 */
export function stoodText(changed: readonly StatedCoveringChange[], unreached: Unreached, since: string): string {
  const regions = changed.flatMap((file) => file.regions);
  const overwritten = regions.filter((region) => region.stood === 'overwritten').length;
  const entered = regions.length - overwritten;
  const declaring = changed.filter((file) => file.cases.length > 0).length;
  const parts = [
    ...(entered === 0 ? [] : [count(entered, 'changed region')]),
    ...(overwritten === 0 ? [] : [`${entered === 0 ? count(overwritten, 'changed region') : overwritten} they ran only in the text an edit replaced`]),
    ...(declaring === 0 ? [] : [declaring === 1 ? 'the test file that declares them' : `the ${declaring} test files that declare them`]),
  ];
  const total = changed.length + unreached.files + unreached.unknown;
  return `The cases stood on ${changed.length} of ${total} files changed${since}: ${parts.join(', and ')}.`;
}

/** The changed files an answer read from chosen cases left out: measured as not reached, and those the record cannot say of. */
export interface Unreached {
  readonly files: number;
  readonly unknown: number;
}

/**
 * The one line of an answer that lists no change. It says no change the record
 * saw explains the red only when the record measured every changed file; a
 * file it cannot say of may be the one the cases stood on.
 */
export function noneStood(unreached: Unreached, since: string): string {
  if (unreached.unknown === 0) return `The cases stood on none of the ${count(unreached.files, 'file')} changed${since}, so no change the record saw explains them.`;
  if (unreached.files === 0) return `The record cannot say whether the cases reached any of the ${count(unreached.unknown, 'file')} changed${since}.`;
  return `The cases stood on none of the ${count(unreached.files, 'recorded file')} changed${since}, and the record cannot say whether they reached ${unreached.unknown} more.`;
}

/** The line counting the changed files left out beside a listed one, `since` spelled ` since <ref>` or empty. */
export function unreachedText(unreached: Unreached, since: string): string {
  const { files, unknown } = unreached;
  if (files === 0) return `The record cannot say whether the cases reached the ${count(unknown, 'other file')} changed${since}.`;
  const measured = `${count(files, 'other file')} changed${since} ${files === 1 ? 'was' : 'were'} not reached by the cases`;
  return unknown === 0 ? `${measured}.` : `${measured}, and the record cannot say whether they reached ${unknown} more.`;
}

/** The line under a listed file counting the changes in it the record cannot say the cases reached. */
export function unknownHere(changes: number): string {
  return `  and ${count(changes, 'more change')} here the record cannot say whether the cases reached`;
}

/** The commits since the ref that changed a file, newest first, or that none did and the change is in the working tree. */
export function commitLines(commits: readonly ChangingCommit[], since: string): readonly string[] {
  if (commits.length === 0) return [`  changed in the working tree, in no commit${since}`];
  return commits.map((change) => `  changed by ${change.commit.slice(0, 12)} ${change.subject}`);
}

/**
 * The provenance line, printed only where there is provenance to print.
 *
 * A reader looking at an empty answer needs to know which record it read, and at
 * which commit, before believing it. The file it is kept in is the JSON answer's
 * `from`, which a program reads; the text names the commit. Under MCP the host
 * holds the index and the answer is nobody's to give, so the line is absent
 * rather than guessed.
 */
function source(heading: CoveringChangeHeading): readonly string[] {
  if (heading.from === undefined) return [];
  return [heading.at === undefined ? 'Read from a record that names no commit.' : `Read from the record, recorded at ${heading.at}.`];
}

function count(of: number, noun: string): string {
  return `${of} ${noun}${of === 1 ? '' : 's'}`;
}

function extent(region: CoveringChange['regions'][number]): string {
  return `${region.startLine}-${region.endLine} ${region.kind}${
    region.name === '' ? '' : ` ${region.name}`
  }`;
}

/**
 * What the witnesses amount to, with the cases that stopped before arriving.
 *
 * A stopped case recorded where it went and nothing past that, so a region it
 * could have reached and did not is a hole, not a region nobody walked, and a
 * single witness beside it is not known to be alone.
 */
function claim(region: StatedCoveringRegion): string {
  const tests = region.tests.length;
  const stopped = region.stopped?.length ?? 0;
  const also = stopped === 0 ? '' : `, and ${count(stopped, 'case')} that could have reached it stopped first`;
  if (region.overwritten !== undefined) {
    // A case ran it in another text: no case entering here is no measured absence, and one entering is not alone.
    if (tests === 0 && !covered(region.state)) return `${lostText({ other: false, it: 'it' })}${also}`;
    return `${tests === 0 ? 'covered by cases not listed here' : count(tests, 'case')}${also}; it is also ${lostText({ other: true, it: 'it' })}`;
  }
  if (tests === 0 && covered(region.state)) {
    return `covered only by ${region.state === 'alone' ? 'a case' : 'cases'} not listed here${also}`;
  }
  if (ranLoading(region)) return `run only while the module loaded, ${loadersText(region.passengers)}${also}`;
  if (tests === 1 && stopped === 0 && region.state === 'walked') return '1 case listed, and cases not listed here also covered it';
  if (tests === 0) {
    if (stopped > 0) return `a hole: no case covered this region, and ${count(stopped, 'case')} that could have reached it stopped first`;
    return region.stopped === undefined
      ? 'no case covered this region'
      : 'no case covered this region, and every case that could have reached it finished';
  }
  if (tests === 1) return stopped === 0 ? '1 case, and it is the only witness' : `1 case${also}`;
  return `${tests} cases${also}`;
}

/**
 * How a place is said that a case ran over in a text, where a run over another
 * text has landed since, so the record lost which case ran it: no case is known
 * to have run it, nor known not to. `which` ends it with that, said of the
 * place as `it` or `them`, and of a case `other` than the ones named beside it.
 *
 * It holds whatever frame the record's lines are in: a run that numbers them in
 * the asked text again does not bring back a crossing the record lost.
 */
export function lostText(which?: { readonly other: boolean; readonly it: 'it' | 'them' }): string {
  const lost = 'in a text a case ran over, but a run over another text has landed there since';
  return which === undefined ? lost : `${lost}, so which ${which.other ? 'other ' : ''}case ran ${which.it} is not known`;
}

/** Cases ran the region only while its module loaded, whether or not any is named: a case ran it, as `covering --line` says. */
function ranLoading(region: StatedCoveringRegion): boolean {
  return (region.state ?? stateOf(regionRecord(region))) === 'loaded';
}

/** Who loaded a region that ran only then: absent when nobody could name them, and none when the listing left them out. */
function loadersText(passengers: StatedCoveringRegion['passengers']): string {
  if (passengers === undefined) return 'and no file graph this reading held names who loaded it';
  return passengers.length === 0 ? 'by cases not listed here' : `by ${count(passengers.length, 'case')}`;
}

/** A state that says a case went there, whether or not it is listed. */
function covered(state: RangeState | undefined): boolean {
  return state === 'walked' || state === 'alone';
}

/**
 * The cases present while the module evaluated, or why they are not counted.
 *
 * A region that ran during load and was read without the file graph has
 * loaders nobody named. Printing nothing there would make it read like a
 * region no case was ever inside.
 */
function carried(passengers: CoveringChange['regions'][number]['passengers']): string {
  if (passengers === undefined) {
    return ' (also ran while the module evaluated; no file graph this reading held names who loaded it)';
  }
  return passengers.length === 0 ? '' : ` (+${passengers.length} carried in while the module evaluated)`;
}

/**
 * One witness.
 *
 * No depth is printed. `ExecutionCrossing.distance` is call-stack depth, which
 * this project's collector writes zero into everywhere, so a depth beside every
 * name advertised a reading nothing here has ever produced. Import distance is
 * the question a reader actually had, and the CLI measures it on demand behind
 * `--at-distance`.
 */
function describe(test: CoveringTest | ExecutionTest): string {
  // The id is the file and the name unless a project spelled it otherwise, so it is printed only then.
  return `${test.file} > ${test.name}${test.id === `${test.file} > ${test.name}` ? '' : ` [${test.id}]`}`;
}

/** Why a changed path has no row, when the commit the record was made at held no file by it, and what to ask instead. */
export function absentText(commit: string): string {
  return `${commit.slice(0, 12)}, the commit the record was made at, held no file by this name. ` +
    'A file added or renamed since is new to the record: ask `variance covering --file` with the name that commit held, or record this commit';
}
