// compass: variance-authority.reach.crossings
/**
 * `variance coverage --packages`: the coverage of each package over its own
 * regions, parted by how well its own tests contain it.
 *
 * A package at full coverage can be run entirely by the tests of whatever
 * imports it, and nothing in its own coverage says so. One row per package
 * parts its regions four ways that add up: its own tests ran them from within
 * one import hop, its own tests ran them only from further, only its consumers'
 * tests ran them, or nothing did; then each kind of suite's own tests. The tree
 * under it walks a package down to the files only other packages' tests reach,
 * largest first, so the place a test belongs is the first line read. A list
 * after it names the files that hold what nothing ran, so a share left by one
 * loaded file, such as generated glue, reads as that file.
 */

import { codeUnitOrder } from '@variance-authority/core/segment';
import { NEAR_HOPS, SUITE_KINDS, type EarnedCount, type EarnedCoverage, type OwnedFile, type SuiteKind } from '@variance-authority/sense/test-selection';
import { grouped, ratio, table } from './coverage-summary.js';
import type { Coverage } from './coverage.js';

/** How many children of one directory the tree names before it counts the rest. */
const NAMED_CHILDREN = 5;
/** How many packages the tree walks before it counts the rest. */
const NAMED_PACKAGES = 5;
/** How many other packages a row names before it counts the rest. */
const NAMED_TESTERS = 3;

type Entries = NonNullable<Coverage['entries']>;

/** A package, a directory or a file, with the regions its tree counts under it. */
interface Node {
  name: string;
  regions: number;
  readonly by: Map<string, number>;
  readonly children: Map<string, Node>;
}

/** One row per package, the tree of what only other packages' tests ran, then the files nothing ran. */
export function ownershipLines(entries: Entries, ownership: readonly OwnedFile[], banded = false): readonly string[] {
  const report = packageReport(entries, ownership, banded);
  if (report === undefined) return [];
  const { packages, shown, header, cells, before, idle } = report;
  const lines = [
    `coverage of each package, over its own regions: what its own tests ran within one import hop and further, what only its consumers' tests ran, ${banded ? 'what no test in the band ran' : 'what nothing ran'}, and each kind of suite's own tests; \`own\` is a share of every source file in the package's folder, generated code, helpers and files no suite loaded among them`,
    ...table([['', ...header, 'by'], ...shown.map((row) => [`  ${row.from}`, ...cells(row), testers(row.by)])]),
  ];
  if (before > 0) lines.push(`  ${beforeSentence(before)}`);
  if (idle.length > 0) lines.push(`  no test ran: ${idle.join(', ')}`);
  const { rows, more } = trees(packages, ownership);
  if (rows.length > 0) {
    lines.push("run only by other packages' tests", ...table(rows));
    if (more > 0) lines.push(`  and ${grouped(more)} more packages; --format json lists every file`);
  }
  const unrun = unrunFiles(entries, packages, ownership);
  if (unrun.rows.length > 0) lines.push(unrunTitle(banded), ...table(unrun.rows));
  if (unrun.more > 0) lines.push(`  and ${grouped(unrun.more)} more packages in this list; --format json lists every file`);
  return lines;
}

/**
 * Every package counted, the rows the table shows, its columns, what ran before
 * reach and every package no test ran, by name; absent when no package was counted.
 */
function packageReport(entries: Entries, ownership: readonly OwnedFile[], banded: boolean) {
  const packages = counted(entries, ownership);
  if (packages.length === 0) return undefined;
  const ran = packages.filter((row) => row.run > 0);
  return { packages, shown: withAll(ran, packages), ...columns(ownership, banded), before: beforeReach(packages), idle: packages.filter((row) => row.run === 0).map((row) => row.from).sort(codeUnitOrder) };
}

/** The same table for a pull request, the tree behind a disclosure of its own. */
export function ownershipMarkdown(entries: Entries, ownership: readonly OwnedFile[], banded = false): readonly string[] {
  const report = packageReport(entries, ownership, banded);
  if (report === undefined) return [];
  const lines = [
    '',
    `<details><summary>📦 Coverage of each of ${grouped(report.packages.length)} packages</summary>`,
    '',
    'Every share is over the package\'s own regions. A region is its own tests\' when a test in its package ran it, whoever else did, and within one hop when the nearest of them imports its file; consumers only is what only other packages\' tests ran. The kinds count its own tests alone. `own` is a share of every source file in the package\'s folder, generated code, helpers and files no suite loaded among them.',
    '',
    `| Package | ${report.header.join(' | ')} | By |`,
    `|---|${report.header.map(() => '--:').join('|')}|---|`,
    ...report.shown.map((row) =>
      `| \`${row.from}\` | ${report.cells(row).join(' | ')} | ${testers(row.by, (name) => `\`${name}\``)} |`),
  ];
  if (report.before > 0) lines.push('', `${beforeSentence(report.before)[0]!.toUpperCase()}${beforeSentence(report.before).slice(1)}.`);
  if (report.idle.length > 0) lines.push('', `No test ran: ${report.idle.map((name) => `\`${name}\``).join(', ')}.`);
  const { rows, more } = trees(report.packages, ownership);
  if (rows.length > 0) {
    lines.push('', '```', "run only by other packages' tests", ...table(rows));
    if (more > 0) lines.push(`  and ${grouped(more)} more packages`);
    lines.push('```');
  }
  const unrun = unrunFiles(entries, report.packages, ownership);
  if (unrun.rows.length > 0) {
    lines.push('', '```', unrunTitle(banded), ...table(unrun.rows));
    if (unrun.more > 0) lines.push(`  and ${grouped(unrun.more)} more packages in this list`);
    lines.push('```');
  }
  lines.push('', '</details>');
  return lines;
}

/**
 * Each suite in and out, and every suite joined when there are several. The
 * two are separate coverages of the same regions, so each has its own share.
 */
export function earnedLines(earned: EarnedCoverage | undefined): readonly string[] {
  if (earned === undefined || earned.total.regions === 0) return [];
  const row = (name: string, count: EarnedCount) => [
    `  ${name}`, grouped(count.regions), grouped(count.in), ratio(count.in, count.regions),
    grouped(count.out), ratio(count.out, count.regions), grouped(count.accidental), ratio(count.accidental, count.regions),
  ];
  const lines = [
    "in: its own package's tests within one import hop ran it · out: any other test did · accidental: out, never in",
    ...table([
      ['', 'regions', 'in', '', 'out', '', 'accidental', ''],
      ...earned.suites.map((suite) => row(suite.name ?? 'the record', suite)),
      ...(earned.suites.length > 1 ? [row('any suite', earned.total)] : []),
    ]),
  ];
  if (earned.total.unmeasured > 0) lines.push(`  ${unmeasuredSentence(earned.total.unmeasured)}`);
  return lines;
}

/** The header of the in and out table in a pull request comment. */
export const EARNED_HEADER = [
  "| Suite | Regions | In: its own package's tests, within one import hop | Out: any other test | Accidental: out, never in |",
  '|---|--:|--:|--:|--:|',
] as const;

/** One row per suite of the in and out table, and every suite joined when there are several. */
export function earnedRows(earned: EarnedCoverage | undefined): readonly string[] {
  if (earned === undefined || earned.total.regions === 0) return [];
  const row = (label: string, count: EarnedCount) =>
    `| ${label} | ${grouped(count.regions)} | ${ratio(count.in, count.regions)} | ${ratio(count.out, count.regions)} | ${grouped(count.accidental)} (${ratio(count.accidental, count.regions)}) |`;
  const name = (suite: string) => `\`${suite.replaceAll('|', '\\|')}\``;
  return [...earned.suites.map((suite) => row(name(suite.name ?? 'the record'), suite)), ...(earned.suites.length > 1 ? [row('Any suite', earned.total)] : [])];
}

/** What in and out mean, under the table in a pull request comment. */
export const EARNED_NOTE =
  'In and out are two coverages of the same regions, and both can reach 100%. They rest on an assumption: the farther a test is from the code it ran, the less it is about that code. ' +
  'Whether a test that ran a region checks it is a question for mutation testing.';

/** The regions only tests no walk placed ran. */
function unmeasuredSentence(regions: number): string {
  return `${grouped(regions)} accidental region${regions === 1 ? '' : 's'} ran only under tests at no measured distance`;
}

/** In and out for `coverage --format markdown`, behind its own disclosure. */
export function earnedMarkdown(earned: EarnedCoverage | undefined): readonly string[] {
  const rows = earnedRows(earned);
  if (rows.length === 0) return [];
  return [
    '', '<details><summary>🧭 Coverage in and out: by each package\'s own near tests, and by every other</summary>', '',
    ...EARNED_HEADER, ...rows,
    ...(earned!.total.unmeasured > 0 ? ['', `${unmeasuredSentence(earned!.total.unmeasured)}.`] : []),
    '', EARNED_NOTE, '', '</details>',
  ];
}

interface PackageRow {
  readonly from: string;
  /** The package's own count: its regions, a file no suite loaded among them, and what ran, as the `own` table counts them. */
  readonly regions: number;
  readonly ran: number;
  /** Of `ran`, the regions that ran before reach: in the coverage, and in no part. */
  readonly before: number;
  /** Regions some case called into. */
  readonly run: number;
  readonly own: number;
  readonly others: number;
  readonly by: Map<string, number>;
  /** Per kind of suite, the regions its own tests of that kind ran. */
  readonly kinds: Map<SuiteKind, number>;
  /** The regions the nearest of its own tests that ran them stood within one hop of. */
  readonly near: number;
}

/** Each package the reading listed, summed over the files it owns. */
function counted(entries: Entries, ownership: readonly OwnedFile[]): readonly PackageRow[] {
  if (ownership.length === 0) return [];
  return entries.flatMap((entry) => {
    if ('missed' in entry) return [];
    const files = ownership.filter((file) => file.owner === entry.from);
    return [summed(entry.from, { regions: entry.own.regions, ran: entry.own.ran, before: entry.own.before?.regions ?? 0 }, files.map((file) => ({
      ...file, near: file.near ?? 0,
    })))];
  });
}

/** The rows shown, and when there are several, every package listed added together under `all`, the ones no test ran among them. */
function withAll(rows: readonly PackageRow[], every: readonly PackageRow[]): readonly PackageRow[] {
  if (every.length < 2) return rows;
  const sum = (field: 'regions' | 'ran' | 'before') => every.reduce((total, row) => total + row[field], 0);
  return [...rows, summed('all', { regions: sum('regions'), ran: sum('ran'), before: sum('before') }, every.map((row) => ({ ...row, by: Object.fromEntries(row.by), kinds: Object.fromEntries(row.kinds) })))];
}

/** What one file, or one package, adds to a row. */
type Part = Pick<OwnedFile, 'run' | 'own' | 'others' | 'by' | 'kinds'> & { readonly near: number };

/** A row over the given own count, its parts added up. */
function summed(from: string, { regions, ran, before }: { readonly regions: number; readonly ran: number; readonly before: number }, parts: readonly Part[]): PackageRow {
  const row = { from, regions, ran, before, run: 0, own: 0, others: 0, by: new Map<string, number>(), kinds: new Map<SuiteKind, number>(), near: 0 };
  for (const part of parts) {
    row.run += part.run;
    row.own += part.own;
    row.others += part.others;
    row.near += part.near;
    add(row.by, part.by);
    add(row.kinds, part.kinds ?? {});
  }
  return row;
}

/** The regions run before reach in the given rows: in the coverage, and in no part. */
function beforeReach(rows: readonly PackageRow[]): number {
  return rows.reduce((sum, row) => sum + row.before, 0);
}

function beforeSentence(regions: number): string {
  return `${grouped(regions)} region${regions === 1 ? '' : 's'} ran before reach: in coverage, in no part`;
}

/**
 * The parts of the coverage, which with what ran at load add up to the package's
 * regions, then one column per kind of suite; each a share of the package's
 * regions. Its own tests are one part when no walk measured a distance. Under a
 * band, the last part is what no test in the band ran, whatever ran outside it.
 */
function columns(ownership: readonly OwnedFile[], banded: boolean): { header: readonly string[]; cells: (row: PackageRow) => readonly string[] } {
  const kinds = SUITE_KINDS.filter((kind) => ownership.some((file) => file.kinds?.[kind] !== undefined));
  const walked = ownership.some((file) => file.near !== undefined);
  return {
    header: ['regions', 'coverage', ...(walked ? [`own ≤${NEAR_HOPS} hop`, 'own further'] : ['own']), 'consumers only', banded ? 'not in band' : 'nothing', ...kinds],
    cells: (row) => [
      grouped(row.regions), ratio(row.ran, row.regions),
      ...(walked ? [ratio(row.near, row.regions), ratio(row.own - row.near, row.regions)] : [ratio(row.own, row.regions)]),
      ratio(row.others, row.regions), ratio(row.regions - row.ran, row.regions),
      ...kinds.map((kind) => ratio(row.kinds.get(kind) ?? 0, row.regions)),
    ],
  };
}

/** The rows of the packages with the most regions only others' tests ran, each walked down to its files. */
function trees(packages: readonly PackageRow[], ownership: readonly OwnedFile[]): { rows: readonly (readonly string[])[]; more: number } {
  const roots = packages.filter((row) => row.others > 0).map((row) => tree(row.from, ownership, ONLY_OTHERS)).sort(larger);
  const rows: (readonly string[])[] = [];
  for (const root of roots.slice(0, NAMED_PACKAGES)) walk(root, 1, rows);
  return { rows, more: Math.max(0, roots.length - NAMED_PACKAGES) };
}

/** The title of the list of files that hold what nothing ran, or under a band what no test in it ran. */
function unrunTitle(banded: boolean): string {
  return `${banded ? 'what no test in the band ran' : 'what nothing ran'}, by file`;
}

/** Which regions of a file a tree counts, which other packages' tests ran them, and whether its path nests by directory. */
interface Counting {
  readonly regions: (file: OwnedFile) => number;
  readonly by: (file: OwnedFile) => Readonly<Record<string, number>>;
  readonly nested: boolean;
}

/** What only other packages' tests ran, nested by directory, with who ran it. */
const ONLY_OTHERS: Counting = { regions: (file) => file.others, by: (file) => file.by, nested: true };
/** What no case called into, one row per file: the path already says its directory. */
const NOTHING_RAN: Counting = { regions: (file) => file.regions - file.run, by: () => ({}), nested: false };

/** A file's path under its package's folder; the root package keeps the whole path. */
function inPackage(from: string, file: string): string {
  return from === '.' ? file : file.slice(from.length + 1);
}

/**
 * The packages some test ran with the most of the `nothing` column, each with
 * its figure and the files that hold the most regions no case called into,
 * largest first, then what files no suite loaded hold. They add up to the
 * package's figure.
 */
function unrunFiles(entries: Entries, packages: readonly PackageRow[], ownership: readonly OwnedFile[]): { rows: readonly (readonly string[])[]; more: number } {
  const unloaded = new Map(entries.flatMap((entry) => ('missed' in entry ? [] : [[entry.from, entry.own.unloaded.regions] as const])));
  const roots = packages.filter((row) => row.run > 0 && row.regions > row.ran)
    .sort((left, right) => right.regions - right.ran - (left.regions - left.ran) || codeUnitOrder(left.from, right.from));
  const rows: (readonly string[])[] = [];
  for (const row of roots.slice(0, NAMED_PACKAGES)) {
    rows.push([`  ${row.from}/`, grouped(row.regions - row.ran)]);
    children(tree(row.from, ownership, NOTHING_RAN), 1, rows);
    const notLoaded = unloaded.get(row.from) ?? 0;
    if (notLoaded > 0) rows.push(['    in files no suite loaded', grouped(notLoaded)]);
  }
  return { rows, more: Math.max(0, roots.length - NAMED_PACKAGES) };
}

/** The package's files that hold the regions `counting` counts, nested by directory when it nests. */
function tree(from: string, ownership: readonly OwnedFile[], counting: Counting): Node {
  const root = node(`${from}/`);
  for (const file of ownership) {
    const regions = counting.regions(file);
    if (file.owner !== from || regions === 0) continue;
    const path = inPackage(from, file.file);
    const parts = counting.nested ? path.split('/') : [path];
    let at = root;
    add(at.by, counting.by(file));
    at.regions += regions;
    parts.forEach((part, depth) => {
      const name = depth === parts.length - 1 ? part : `${part}/`;
      let child = at.children.get(name);
      if (child === undefined) at.children.set(name, (child = node(name)));
      child.regions += regions;
      add(child.by, counting.by(file));
      at = child;
    });
  }
  return root;
}

/** Print `at` and its largest children, a directory holding one directory folded into it. */
function walk(at: Node, depth: number, rows: (readonly string[])[]): void {
  while (at.children.size === 1) {
    const [only] = at.children.values();
    if (!only!.name.endsWith('/')) break;
    at = { ...only!, name: `${at.name}${only!.name}` };
  }
  rows.push([`${'  '.repeat(depth)}${at.name}`, grouped(at.regions), testers(at.by)]);
  children(at, depth, rows);
}

/** Print the largest children of `at`, one level under it, and count the rest. */
function children(at: Node, depth: number, rows: (readonly string[])[]): void {
  const sorted = [...at.children.values()].sort(larger);
  for (const child of sorted.slice(0, NAMED_CHILDREN)) walk(child, depth + 1, rows);
  if (sorted.length > NAMED_CHILDREN) {
    const rest = sorted.slice(NAMED_CHILDREN);
    rows.push([`${'  '.repeat(depth + 1)}and ${grouped(rest.length)} more`, grouped(rest.reduce((sum, child) => sum + child.regions, 0)), '']);
  }
}

/** The packages whose tests ran the regions, most regions first. */
function testers(by: ReadonlyMap<string, number>, name: (owner: string) => string = (owner) => owner): string {
  const named = [...by].sort(([a, left], [b, right]) => right - left || codeUnitOrder(a, b));
  const said = named.slice(0, NAMED_TESTERS).map(([owner, regions]) => `${name(owner)} ${grouped(regions)}`);
  if (named.length > NAMED_TESTERS) said.push(`and ${grouped(named.length - NAMED_TESTERS)} more`);
  return said.join(' · ');
}

function node(name: string): Node {
  return { name, regions: 0, by: new Map(), children: new Map() };
}

function add<Key extends string>(into: Map<Key, number>, counts: Readonly<Partial<Record<Key, number>>>): void {
  for (const [key, regions] of Object.entries(counts) as [Key, number][]) into.set(key, (into.get(key) ?? 0) + regions);
}

function larger(left: Node, right: Node): number {
  return right.regions - left.regions || codeUnitOrder(left.name, right.name);
}
