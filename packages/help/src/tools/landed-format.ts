/**
 * `landed` as an agent reads it: the answer and its status first, one row per
 * thing, what every row shares said once above them, and the command to run
 * next last.
 */

// compass: variance-authority.report.agent-surface

import type { LandedRegion } from '@variance-authority/sense';
import { plural } from './format.js';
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
      /** Changed files the record cannot say anything of: it holds no row of them. */
      readonly unknown: readonly string[];
      /** Commits of the window the record's commit does not hold, newest first: no case of it ran their lines. */
      readonly after: readonly string[];
    };

const short = (commit: string): string => commit.slice(0, 10);
const at = ({ file, start, end }: Pick<LandedRegion, 'file' | 'start' | 'end'>): string => `${file}:${String(start)}${end === start ? '' : `-${String(end)}`}`;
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
  ];
  return gaps.length === 0 ? ['complete'] : ['partial', ...gaps.map((gap) => `  ${gap}.`)];
}

function namesSaid(read: Landed): readonly string[] {
  if (read.names === undefined) return ['Exported names: not read, as no source index is published here; `variance index` publishes one.'];
  const unknown = read.namesUnknown.length === 0 ? [] : [`  the index kept no exports of ${read.namesUnknown.join(', ')}, so its names are not known.`];
  if (read.names.length === 0) return [`Exported names changed: none.`, ...unknown];
  return [
    `Exported names changed, ${String(read.names.length)}:`,
    ...read.names.slice(0, SHOWN).map((one) => `  ${one.name} ${one.file}:${String(one.line)}`),
    ...more(read.names.length, 'name'),
    ...unknown,
  ];
}

function recordSaid(records: readonly LandedRecord[] | undefined): readonly string[] {
  if (records === undefined) return ['Record: not joined here; `variance ask landed` in the checkout joins the record `covering` reads.'];
  return records.flatMap((record) => {
    const whose = record.suite === undefined ? 'Record' : `Record of ${record.suite}`;
    if ('unavailable' in record) return [`${whose}: unavailable, ${record.unavailable}`];
    const region = (one: RecordRegion): string => `  ${one.file}:${String(one.startLine)}-${String(one.endLine)} ${one.name === '' ? `the ${one.kind}'s own lines` : one.name}`;
    return [
      `${whose} ${record.at === undefined ? 'at a commit it does not name' : `at ${short(record.at)}`}, a projection: its cases ran that commit's lines, carried onto the change since the window began.`,
      ...(record.reached.length === 0 ? [] : [`reached by a case, ${String(record.reached.length)}:`, ...record.reached.slice(0, SHOWN).map((one) => `${region(one)}, ${plural(one.cases, 'case')}`), ...more(record.reached.length, 'region')]),
      ...(record.unreached.length === 0 ? [] : [`reached by no case, ${String(record.unreached.length)}:`, ...record.unreached.slice(0, SHOWN).map(region), ...more(record.unreached.length, 'region')]),
      ...(record.unknown.length === 0 ? [] : [`  the record holds no row of ${record.unknown.join(', ')}.`]),
      ...(record.after.length === 0 ? [] : [`  ${plural(record.after.length, 'commit')} landed after the record, so no case ran their lines: ${record.after.map(short).join(', ')}.`]),
    ];
  });
}

/** The answer, with the record's half when the caller joined one. */
export function formatLanded(read: Landed, records?: readonly LandedRecord[]): string {
  const subjects = new Map(read.commits.map(({ commit, subject }) => [commit, subject]));
  const twice = read.regions.filter(({ commits }) => commits.length > 1).sort((one, other) => other.commits.length - one.commits.length);
  const status = statusOf(read);
  const head = `${areaSaid(read)}: ${plural(read.commits.length, 'commit')} landed since ${read.after} on ${read.mainline} at ${short(read.tip)}, read by first parents; ${status[0]!}.`;
  if (read.commits.length === 0) {
    return [head, ...status.slice(1), `Next: \`variance ask landed ${askedAgain(read)} --after 1m\` reads a month.`].join('\n');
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
    ...recordSaid(records),
    '',
    'Open proposals on this area are `variance ask concurrent`\'s.',
    next === undefined ? `Next: \`git log --first-parent ${read.mainline} -- ${read.area.paths.join(' ')}\`` : `Next: \`variance covering --file ${next.file} --line ${String(next.start)}${next.end === next.start ? '' : `-${String(next.end)}`}\``,
  ].join('\n');
}

function askedAgain(read: Landed): string {
  return `--files ${read.area.lines === undefined ? read.area.paths.join(',') : at({ file: read.area.lines.file, start: read.area.lines.start, end: read.area.lines.end })}`;
}
