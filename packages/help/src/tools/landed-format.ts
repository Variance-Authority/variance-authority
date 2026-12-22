/**
 * `landed` as an agent reads it: the answer and its status first, one row per
 * thing, what every row shares said once above them, and the command to run
 * next last.
 */

// compass: variance-authority.report.agent-surface

import type { LandedRegion } from '@variance-authority/sense/branches';
import { plural, span } from './format.js';
import type { Landed } from './landed.js';

/** Rows of each list shown; the rest are counted. */
const SHOWN = 10;

/** One recorded region the window's change landed in, in the record's numbers. */
export interface RecordRegion {
  readonly file: string;
  /** The function or block, empty for the file's own top-level lines. */
  readonly name: string;
  readonly kind: string;
  readonly startLine: number;
  readonly endLine: number;
  /** The cases that called into it; none is the finding. */
  readonly cases: number;
  /** The first of those cases, each as `<name> (<file>)`; the rest are counted, and `covering` names them all. */
  readonly named?: readonly string[];
  /** Where no case is known to have called it, the record's word for why: `loaded`, `overwritten`, `unknown`. */
  readonly reach?: string;
}

/** What one record says of the window's change, or why it says nothing. */
export type LandedRecord =
  | { readonly suite?: string; readonly unavailable: string }
  | {
      readonly suite?: string;
      /** The commit the record was written at; absent when the record names none. */
      readonly at?: string;
      readonly reached: readonly RecordRegion[];
      readonly unreached: readonly RecordRegion[];
      /** Regions the record cannot say a case called or did not, each with its reach. */
      readonly unsure: readonly RecordRegion[];
      /** Changed files the record cannot say anything of: it holds no row of them. */
      readonly unknown: readonly string[];
      /** Commits of the window the record's commit does not hold, newest first. Ancestry alone: a run can record text before it is committed, so whether a case ran their lines is not said. Absent when git could not tell. */
      readonly after?: readonly string[];
    };

const short = (commit: string): string => commit.slice(0, 10);
const at = (region: Pick<LandedRegion, 'file' | 'start' | 'end'>): string => `${region.file}:${span(region)}`;
const more = (count: number, what: string): readonly string[] => (count > SHOWN ? [`  … ${plural(count - SHOWN, what)} more`] : []);

/** The area as it was asked. */
function areaSaid(read: Landed): string {
  const lines = read.area.lines;
  return lines === undefined ? read.area.paths.join(', ') : at({ file: lines.file, start: lines.start, end: lines.end });
}

/** `complete`, or `partial` with what the reading could not cover. */
function statusOf(read: Landed): readonly string[] {
  const gaps = [
    ...read.cuts.map((cut) => `${cut.file} was moved from ${cut.from} in ${short(cut.commit)}, and its history before that is not read`),
    ...(read.shallow ? ['this is a shallow clone, so the log holds only the commits it was fetched with'] : []),
    ...read.unpaired.map((one) => `a later commit rewrote lines beside ones ${short(one.commit)} wrote in ${one.file}, so which line it replaced is not known`),
    ...read.binary.map((one) => `git reads ${one.file} as binary, as ${short(one.commit)} wrote it or as this checkout holds it, so where the lines it wrote stand is not known`),
    ...read.unplaced.map((one) => `a later commit changed the lines around those ${short(one.commit)} removed from ${one.file}, so whether they were among the asked lines is not known, and ${short(one.commit)} is listed`),
    ...(read.unheld.length === 0 ? [] : [`this checkout does not hold ${read.unheld.map(short).join(', ')}, so the lines ${read.unheld.length === 1 ? 'it' : 'they'} wrote may be numbered wrongly here, or missed; check out the mainline to read them`]),
  ];
  return gaps.length === 0 ? ['complete'] : ['partial', ...gaps.map((gap) => `  ${gap}.`)];
}

function namesSaid(read: Landed): readonly string[] {
  if (read.names === undefined) return ['Exported names: not read, as no source index is published here; `variance index` publishes one.'];
  const unknown = read.namesUnknown.length === 0 ? [] : [`  which names ${read.namesUnknown.join(', ')} export${read.namesUnknown.length === 1 ? 's' : ''} at the changed lines is not known: the index kept no exports, or more declarations than one reading holds.`];
  if (read.names.length === 0) return [`Exported names changed: none.`, ...unknown];
  return [
    `Exported names changed, ${String(read.names.length)}:`,
    ...read.names.slice(0, SHOWN).map((one) => `  ${one.name} ${one.file}:${String(one.line)}`),
    ...more(read.names.length, 'name'),
    ...unknown,
  ];
}

function recordSaid(read: Landed, records: readonly LandedRecord[] | undefined): readonly string[] {
  if (records === undefined) return ['Record: not joined here; `variance ask landed` in the checkout joins the record `covering` reads.'];
  return records.flatMap((record) => {
    const whose = record.suite === undefined ? 'Record' : `Record of ${record.suite}`;
    if ('unavailable' in record) return [`${whose}: unavailable, ${record.unavailable}`];
    const region = (one: RecordRegion): string => `  ${at({ file: one.file, start: one.startLine, end: one.endLine })} ${one.name === '' ? `the ${one.kind}'s own lines` : one.name}`;
    const list = (title: string, rows: readonly RecordRegion[], row: (one: RecordRegion) => string): readonly string[] =>
      rows.length === 0 ? [] : [`${title}, ${String(rows.length)}:`, ...rows.slice(0, SHOWN).map(row), ...more(rows.length, 'region')];
    return [
      `${whose} ${record.at === undefined ? 'at a commit it does not name' : `at ${short(record.at)}`}, a projection: its cases ran that commit's lines, carried onto the lines the window's commits wrote.`,
      ...list('reached by a case', record.reached, (one) => casesSaid(region(one), one)),
      ...list('reached by no case', record.unreached, region),
      ...list('not known to be reached', record.unsure, (one) => `${region(one)}, ${one.reach ?? 'unknown'}`),
      ...(record.unknown.length === 0 ? [] : [`  the record holds no row of ${record.unknown.join(', ')}.`]),
      ...(record.at === undefined ? [] : afterSaid(read, record.after)),
    ];
  });
}

/** A reached region's row, then the cases it names, one a line, and how many more reached it. */
function casesSaid(row: string, one: RecordRegion): string {
  const named = one.named ?? [];
  if (named.length === 0) return `${row}, ${plural(one.cases, 'case')}`;
  const rest = one.cases - named.length;
  return [`${row}, ${plural(one.cases, 'case')}:`, ...named.map((name) => `    ${name}`), ...(rest > 0 ? [`    and ${String(rest)} more`] : [])].join('\n');
}

/** The window's regions written in commits the record's commit does not hold: what ancestry proves, and no more about what ran. */
function afterSaid(read: Landed, after: readonly string[] | undefined): readonly string[] {
  if (after === undefined) return ['  which of the window\'s commits the record\'s commit holds is not known: git could not read it here.'];
  if (after.length === 0) return [];
  const later = new Set(after);
  const regions = read.regions.filter(({ commits }) => commits.some((commit) => later.has(commit)));
  return [
    `  written in commits the record's commit does not hold, ${plural(regions.length, 'region')}:`,
    ...regions.slice(0, SHOWN).map((one) => `  ${at(one)} by ${one.commits.filter((commit) => later.has(commit)).map(short).join(', ')}`),
    ...more(regions.length, 'region'),
  ];
}

/** The answer, with the record's half when the caller joined one. */
export function formatLanded(read: Landed, records?: readonly LandedRecord[]): string {
  const subjects = new Map(read.commits.map(({ commit, subject }) => [commit, subject]));
  const twice = read.regions.filter(({ commits }) => commits.length > 1).sort((one, other) => other.commits.length - one.commits.length);
  const status = statusOf(read);
  const head = `${areaSaid(read)}: ${plural(read.commits.length, 'commit')} landed since ${read.after} on ${read.mainline} at ${short(read.tip)}, read by first parents; ${status[0]!}.`;
  if (read.commits.length === 0) {
    return [
      head,
      ...status.slice(1),
      ...recordSaid(read, records),
      'Open proposals on this area are `variance ask concurrent`\'s.',
      `Next: \`variance ask landed ${askedAgain(read)} --after 1m\` reads a month.`,
    ].join('\n');
  }
  const several = read.area.paths.length > 1 || read.area.paths.some((path) => !/\.[^/]+$/u.test(path));
  const next = twice[0] ?? read.regions[0];
  return [
    head,
    ...status.slice(1),
    'Lines are numbered as this checkout holds them; a line deleted since is not counted. A merge is one commit.',
    '',
    twice.length === 0 ? 'Changed more than once: no lines.' : `Changed more than once, ${plural(twice.length, 'region')}:`,
    ...twice.slice(0, SHOWN).map((one) => `  ${at(one)} by ${String(one.commits.length)}: ${one.commits.map(short).join(', ')}`),
    ...more(twice.length, 'region'),
    `Changed once: ${plural(read.regions.length - twice.length, 'region')}.`,
    '',
    'Commits, newest first:',
    ...read.commits.slice(0, SHOWN).map(({ commit, author, files }) => `  ${short(commit)} ${author}: ${subjects.get(commit) ?? ''}${several ? ` (${files.slice(0, 3).join(', ')}${files.length > 3 ? `, ${String(files.length - 3)} more` : ''})` : ''}`),
    ...more(read.commits.length, 'commit'),
    '',
    ...namesSaid(read),
    '',
    ...recordSaid(read, records),
    '',
    'Open proposals on this area are `variance ask concurrent`\'s.',
    next === undefined ? `Next: \`git log --first-parent ${read.mainline} -- ${read.area.paths.join(' ')}\`` : `Next: \`variance covering --file ${next.file} --line ${at(next).slice(next.file.length + 1)}\``,
  ].join('\n');
}

function askedAgain(read: Landed): string {
  return `--files ${read.area.lines === undefined ? read.area.paths.join(',') : at({ file: read.area.lines.file, start: read.area.lines.start, end: read.area.lines.end })}`;
}
