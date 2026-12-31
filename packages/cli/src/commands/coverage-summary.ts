// compass: variance-authority.reach.crossings
import { percentOf } from '@variance-authority/report/map';
import type { RunOver, SuiteChange, SuiteCount } from '@variance-authority/sense/coverage-count';
import { code } from './comment-text.js';
import type { CoverageSource } from './coverage-source.js';
import type { Coverage, CoverageSuite } from './coverage.js';
import { listed, many } from './prose-counts.js';

/** One part of a suite's change: its regions, whether it adds to the count or takes from it, and what it says. */
interface Part {
  readonly sign: 1 | -1 | 0;
  readonly count: number;
  readonly said: string;
  /** Whether the edit left unsaid which region it is, so none is known to have started or stopped running. */
  readonly unplaced: boolean;
}

/**
 * The parts of a suite's change in regions run, each signed by what it does to
 * the count, so they add up to the count's own change. Fewer cases is unsigned:
 * those regions still run. The one reading the text, the sum and the split share.
 */
function parts(change: SuiteChange): readonly Part[] {
  const regions = (count: number, word: string) => `${grouped(count)} ${word}${count === 1 ? '' : 's'}`;
  const arrived = change.arrived.files.length;
  return [
    { sign: 1, count: change.gained, said: 'newly run', shown: change.gained > 0 },
    { sign: -1, count: change.lost, said: 'no longer run', shown: change.lost > 0 },
    { sign: -1, count: change.hidden, said: 'no longer run after a case stopped', shown: change.hidden > 0 },
    { sign: -1, count: change.unmeasured, said: 'unmeasured: a case of theirs has not run since code in that file changed', shown: change.unmeasured > 0 },
    { sign: 1, count: change.unknownBefore, said: 'run now, and not known to have run before: a case had not run since code in that file changed', shown: change.unknownBefore > 0 },
    { sign: 0, count: change.thinned, said: 'run by fewer cases', shown: change.thinned > 0 },
    { sign: 1, count: change.written.run, said: `run in ${regions(change.written.regions, 'added region')}`, shown: change.written.regions > 0 },
    { sign: -1, count: change.deleted.run, said: `had run in ${regions(change.deleted.regions, 'removed region')}`, shown: change.deleted.regions > 0 },
    { sign: 1, count: change.arrived.run, said: `run in ${grouped(arrived)} newly loaded file${arrived === 1 ? '' : 's'}`, shown: arrived > 0 },
    { sign: -1, count: change.departed.run, said: `had run in ${files(change.departed.files.length)} no longer loaded`, shown: change.departed.files.length > 0 },
    { sign: -1, count: change.unplaced.base.run, said: `had run in ${regions(change.unplaced.base.regions, 'region')} the edit left unplaced`, shown: change.unplaced.base.regions > 0, unplaced: true },
    { sign: 1, count: change.unplaced.now.run, said: `run in ${regions(change.unplaced.now.regions, 'region')} ${change.unplaced.base.regions === 1 ? 'it' : 'they'} may be now`, shown: change.unplaced.now.regions > 0, unplaced: true },
  ].filter((part) => part.shown).map(({ sign, count, said, unplaced }) => ({ sign: sign as Part['sign'], count, said, unplaced: unplaced === true }));
}

/** The parts of `change` as text, each signed by what it does to the count. */
export function coverageParts(change: SuiteChange): readonly string[] {
  const said = parts(change).map(({ sign, count, said }) => `${sign > 0 ? '+' : sign < 0 ? '−' : ''}${grouped(count)} ${said}`);
  return said.length === 0 ? ['no region newly run, no longer run, added or removed'] : said;
}

/** What the signed parts of `change` add to: the change in regions run they account for. */
export function coverageSum(change: SuiteChange): number {
  return parts(change).reduce((sum, { sign, count }) => sum + sign * count, 0);
}

/** The regions `change` started running and stopped running: its positive parts, and its negative ones. One an edit left unplaced is neither. */
export function startedStopped(change: SuiteChange): { readonly started: number; readonly stopped: number } {
  let started = 0;
  let stopped = 0;
  for (const { sign, count, unplaced } of parts(change)) {
    if (unplaced) continue;
    if (sign > 0) started += count;
    else if (sign < 0) stopped += count;
  }
  return { started, stopped };
}

/** `+2`, `−3`, `0`. */
export function signed(value: number): string {
  return value > 0 ? `+${grouped(value)}` : value < 0 ? `−${grouped(-value)}` : '0';
}

/** `2 regions an edit left unplaced`, or nothing when it placed every one. */
export function unplacedRegions(change: SuiteChange): string | undefined {
  const { regions } = change.unplaced.base;
  return regions === 0 ? undefined : `${grouped(regions)} region${regions === 1 ? '' : 's'} an edit left unplaced`;
}

function executionChange(change: SuiteChange): string {
  const said: string[] = [];
  const regions = (count: number) => `${grouped(count)} region${count === 1 ? '' : 's'}`;
  if (change.lost > 0) said.push(`${regions(change.lost)} no longer run`);
  if (change.hidden > 0) said.push(`${regions(change.hidden)} no longer run after a case stopped`);
  if (change.unmeasured > 0) said.push(`${regions(change.unmeasured)} unmeasured since their code changed`);
  if (change.unknownBefore > 0) said.push(`${regions(change.unknownBefore)} run now, not known to have run before`);
  if (change.gained > 0) said.push(`${regions(change.gained)} newly run`);
  if (change.thinned > 0) said.push(`${regions(change.thinned)} run by fewer cases`);
  const unplaced = unplacedRegions(change);
  if (unplaced !== undefined) said.push(unplaced);
  if (change.written.regions > 0 || change.deleted.regions > 0 || change.arrived.files.length > 0 || change.departed.files.length > 0) {
    said.push('Code changed; see coverage details');
  }
  return said.length === 0 ? 'No change in recorded case execution' : said.join(' · ');
}

/** A suite the answer names, with its count and its base's when it has a record; an unrecorded suite has neither. */
export interface PairedSuite {
  readonly suite: CoverageSuite;
  readonly now?: SuiteCount;
  readonly was?: SuiteCount;
}

/** Each suite in declaration order with its counts, which hold only the recorded suites, in the same order. */
export function paired(answer: Coverage): readonly PairedSuite[] {
  let counted = 0;
  return answer.suites.map((suite) => {
    if (suite.from === undefined) return { suite };
    const at = counted;
    counted += 1;
    const was = answer.base?.suites[at];
    return { suite, now: answer.count.suites[at]!, ...(was === undefined ? {} : { was }) };
  });
}

/** The summary table's head: its figure is what ran over this text where the count parts what ran by text. */
export function coverageHead(answer: Coverage): readonly string[] {
  return [`| Suite | ${answer.count.over === undefined ? 'Regions executed by cases' : 'Regions run over this text'} | Compared with baseline |`, '|---|--:|---|'];
}

/** One row per suite; an absent record or baseline never becomes a zero. */
export function coverageRows(answer: Coverage, percentages: boolean): readonly string[] {
  return paired(answer).map(({ suite, now, was }) => {
    const name = code(suite.suite ?? 'the record').replaceAll('|', '\\|');
    if (now === undefined) return percentages ? `| ${name} | Unrecorded | Not compared |` : `| ${name} | Unrecorded |`;
    const change = suite.base === undefined
      ? 'No baseline available; change cannot be compared'
      : executionChange(suite.base.change);
    // Parted, the figure is what ran over this text, and the comparison is of what ran over any.
    const ran = now.over === undefined ? '' : `${ratio(now.run, answer.count.regions)} ran in any text${was === undefined ? '' : ', '}`;
    const comparison = percentages && was !== undefined
      ? `${ran}${ratio(was.run, answer.base!.regions)} previously; ${change}`
      : percentages && ran !== '' ? `${ran}; ${change}` : change;
    return percentages
      ? `| ${name} | ${ratio(leading(now), answer.count.regions)} | ${comparison} |`
      : `| ${name} | ${change} |`;
  });
}

/** What `--at-distance` narrowed the counts to, as a clause after the heading, and the test files it could not place. */
export function banded(answer: Coverage): string {
  const { atDistance } = answer;
  if (atDistance === undefined) return '';
  const { from, to, unplaced, unmeasured } = atDistance;
  const hops = to === undefined ? `${from} or more` : from === to ? `${from}` : `${from}-${to}`;
  const left = unplaced.length === 0 ? '' : `; ${grouped(unplaced.length)} test file${unplaced.length === 1 ? '' : 's'} not on the import graph left out`;
  const outside = unmeasured === 0 ? '' : `; ${grouped(unmeasured)} region${unmeasured === 1 ? '' : 's'} run from no measured distance, in no band`;
  return `, counted where the nearest test that ran the code is ${hops} import hop${hops === '1' ? '' : 's'} away${left}${outside}`;
}

/** The regions a count leads with: what ran over this text where the count parts it by text, else what ran. */
export function leading(count: { readonly run: number; readonly over?: RunOver }): number {
  return count.over?.this ?? count.run;
}

export function ratio(run: number, regions: number): string {
  return regions === 0 ? '—' : `${percentOf(run, regions).toFixed(1)}%`;
}

export function grouped(value: number): string {
  return String(value).replace(/\B(?=(\d{3})+(?!\d))/gu, ',');
}

/** `1 file`, `1,234 files`. */
export function files(count: number): string {
  return `${grouped(count)} file${count === 1 ? '' : 's'}`;
}

/** Which files the source counts, as `--from` chose them. */
export function sourceWhere(source: CoverageSource): string {
  if (source.seeds === 'entrypoints') {
    return source.from === undefined ? 'reached from the declared entry points' : `reached from the entry points of ${source.from}`;
  }
  return source.seeds === 'directory' ? `reached from every file under ${source.from}, which declares no entry points` : 'in the source index';
}

/** `2 files did not parse, …`: why the regions of unloaded files are short of what they hold. */
export function unparsed(count: number): string {
  return `${files(count)} did not parse, so no regions are counted for them`;
}

/** A commit as the answers name it: its first eight characters. */
export function short(commit: string): string {
  return commit.slice(0, 8);
}

/** Columns padded to the widest cell, with no trailing space. */
export function table(rows: readonly (readonly string[])[]): readonly string[] {
  const widths: number[] = [];
  for (const row of rows) row.forEach((cell, at) => (widths[at] = Math.max(widths[at] ?? 0, cell.length)));
  return rows.map((row) => row.map((cell, at) => cell.padEnd(widths[at]!)).join('  ').trimEnd());
}

/** How many rows a list has, and in how many files: `95 in 67 files`. */
export function inFiles(rows: readonly { readonly file: string }[]): string {
  return `${grouped(rows.length)} in ${many(new Set(rows.map((row) => row.file)).size, 'file', grouped)}`;
}

/** The line under a list that names the first `named` of `rows`. */
export function moreInJson(rows: readonly unknown[], named: number): string {
  return `${grouped(rows.length - named)} more: \`--format json\``;
}

/** The files that were not read, each with why, and `what` of theirs is therefore not known; no line when every file was read. */
export function notRead(unread: readonly { readonly file: string; readonly why: string }[], what: string): readonly string[] {
  if (unread.length === 0) return [];
  return [`not read, so ${what} is not known: ${listed(unread.map(({ file, why }) => `${file} (${why})`))}${unread.length > 3 ? ': `--format json`' : ''}`];
}

/** A name is the source's own text, which may hold a backtick or a bar. */
export function cell(text: string): string {
  return code(text).replaceAll('|', '\\|');
}
