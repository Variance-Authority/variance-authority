// compass: variance-authority.reach
/**
 * `variance grow` as text or JSON. The text lists unguarded regions first,
 * ranked, then the observability holes with the move that would expose each,
 * then the regions to read with their own tests, and ends on one line
 * of counts, so the same record always prints the same bytes. A neighbour an
 * own test runs is one compact line, with no test named; the JSON keeps every
 * row whole.
 */

import { codeUnitOrder } from '@variance-authority/core/segment';
import { plural } from '@variance-authority/help/tools';
import {
  GROW_KINDS,
  growCounts,
  type GrowArea,
  type GrowCounts,
  type GrowReading,
  type GrowRegion,
  type Unobserved,
} from '@variance-authority/sense/grow-area';
import { OperatorError } from '../exit.js';
import { addedSince, testFile, unloadedFile } from './covering-unloaded.js';
import type { Grow, ScopedGrow } from './grow.js';
import type { GrowRecord } from './grow-readings.js';
import { formatScope } from './grow-scope-text.js';
import { leftOutText } from './left-out.js';
import { areaValuesText, valuesText } from './grow-values-text.js';

/** Say the answer as asked. */
export function formatGrow(answer: Grow | ScopedGrow, format: 'text' | 'json', limit: number): string {
  if ('scope' in answer) return formatScope(answer, format);
  if (format === 'json') return `${JSON.stringify({ ...answer, counts: growCounts(answer) }, undefined, 2)}\n`;
  return `${growText(answer, limit).join('\n')}\n`;
}

function growText(answer: Grow, limit: number): readonly string[] {
  const lines = [`Read the record${answer.read.length === 1 ? '' : 's'} of ${answer.read.join(', ')}. Lines are as recorded.`];
  const known = answer.unguarded.filter((region) => region.kind !== 'unknown' && region.move !== 'expose');
  const holes = answer.unguarded.filter((region) => region.kind !== 'unknown' && region.move === 'expose');
  const unknown = answer.unguarded.filter((region) => region.kind === 'unknown' && region.reach !== 'left-out');
  const leftOut = answer.unguarded.filter((region) => region.kind === 'unknown' && region.reach === 'left-out');
  if (known.length === 0) {
    const unsaid = unknown.length + leftOut.length;
    if (unsaid > 0) lines.push('', `unguarded: ${unsaid} unknown, listed below.`);
    else if (growCounts(answer).regions > holes.length) lines.push('', 'unguarded: none');
  }
  else {
    lines.push(
      '',
      'Unguarded: no test in the region\'s own package runs it.',
      'red: write a test that fails before the change. pin: write a test that passes now and keeps what the region does.',
    );
    for (const region of known) lines.push(...row(region));
  }
  if (holes.length > 0) {
    lines.push('', 'Observability holes: no test can see what the region does. Expose it first, and a test can.');
    for (const region of holes) lines.push(...row(region));
  }
  if (unknown.length > 0 || answer.unplaced.length > 0 || answer.unsettled.length > 0) {
    lines.push('', 'Unknown: the record cannot say whether any test runs it. A run recorded over this text would.');
    const hint = unreadHint(unknown);
    if (hint !== undefined) lines.push(hint);
    for (const region of unknown) lines.push(...row(region));
    for (const { file, lines: ranges } of answer.unplaced) {
      const said = ranges.map((range) => (range.start === range.end ? `${range.start}` : `${range.start}–${range.end}`)).join(', ');
      lines.push(`  ${file}: changed since the record; no region of the record holds line${ranges.length === 1 && ranges[0]!.start === ranges[0]!.end ? '' : 's'} ${said}`);
    }
    for (const { suite, ...one } of answer.unsettled) {
      lines.push(`  ${suite}: a case ran ${place(one)} ${one.region}${one.name === '' ? '' : ` ${one.name}`} as recorded; the diff does not say which region it is now`);
    }
  }
  if (leftOut.length > 0) {
    lines.push('', 'Left out: a comment keeps code of it out of every recording, so a case that runs it may not be named here.');
    for (const region of leftOut) lines.push(...row(region));
  }
  // A neighbour an own test runs licenses no move: one line says it is there, the JSON keeps its tests.
  const toRead = answer.toRead.filter((region) => region.role !== 'neighbour');
  const neighbours = answer.toRead.filter((region) => region.role === 'neighbour');
  const cited = new Set(toRead.flatMap((region) => region.tests ?? []));
  if (toRead.length > 0) {
    lines.push(
      '',
      'To read: a test in the region\'s own package runs it.',
      'The record shows that the test ran the region, not that it checks what the region does. Read the test to decide.',
    );
    for (const region of toRead) {
      const refs = region.tests ?? [];
      const more = (region.own ?? 0) - refs.length;
      lines.push(
        `  ${where(region)}${branchesOf(region)}, ${plural(region.own ?? 0, 'own case')}${foreignOf(region)}: ${refs.join(' ')}` +
          (more > 0 ? ` and ${more} more; --limit widens it` : ''),
      );
    }
  }
  if (neighbours.length > 0) {
    lines.push('', 'Neighbours with own tests:');
    for (const region of neighbours) {
      lines.push(`  ${place(region)} ${region.region}${region.name === '' ? '' : ` ${region.name}`}, ${region.own ?? 0} own, ${plural(region.foreign.files, 'foreign file')}`);
    }
  }
  const tests = answer.tests.filter((test) => cited.has(test.ref));
  if (tests.length > 0) {
    lines.push('', 'Tests:');
    for (const test of tests) lines.push(`  ${test.ref} ${test.file}${test.line === undefined ? '' : `:${test.line}`} ${test.name}`, `    ${test.story}`);
  }
  if (answer.values !== undefined && answer.values.length > 0) {
    lines.push('', ...(answer.every === true ? areaValuesText(answer.values, limit) : valuesText(answer.values)));
  }
  if (answer.unrecorded.length > 0) {
    // Bounded by the files asked, so every one is named.
    lines.push('', `${plural(answer.unrecorded.length, 'asked file')} no record holds: ${answer.unrecorded.join(', ')}`);
  }
  if (answer.testFiles.length > 0) {
    const named = answer.testFiles.map(({ file, cases }) => `${file} (${plural(cases, 'case')})`);
    lines.push('', `${plural(answer.testFiles.length, 'asked test file')}, whose cases the record holds and not its lines: ${named.join(', ')}`);
  }
  if (answer.uninstrumented.length > 0) {
    lines.push('', `${plural(answer.uninstrumented.length, 'asked file')} the run loaded but did not instrument: ${answer.uninstrumented.join(', ')}`);
  }
  for (const { file, ...left } of answer.leftOut ?? []) lines.push('', ...leftOutText(file, left));
  for (const { file, reason } of answer.effectsUnread) {
    lines.push('', `Effects not read: ${file}: ${reason}, so a row of it may be an observability hole offered as a test.`);
  }
  for (const refused of answer.refused) lines.push('', `Not read: ${refused.suite}: ${refused.reason}`);
  lines.push('', countLine(growCounts(answer)));
  return lines;
}

/**
 * The `--suite` to ask with, when rows are unknown because a suite measured no line
 * of them: it had no record here, loaded the file without instrumenting it, or was
 * recorded before the file. Asking with the suite the test is written in reads that
 * suite alone, so none of these leaves its rows unknown, unless that suite is the
 * unmeasured one: then it is run first. It never guesses the suite.
 */
function unreadHint(unknown: readonly GrowRegion[]): string | undefined {
  const unread = unknown.filter((region) => region.unread !== undefined);
  if (unread.length === 0) return undefined;
  const suites = [...new Set(unread.flatMap((region) => region.unread?.suites ?? []))].sort(codeUnitOrder);
  return `No line of ${unread.length} of them was read from ${suites.join(', ')}: ask again with --suite <the suite the test is written in>, which reads that suite alone, to place each. If that suite is one named here, run it first so its record measures the file.`;
}

/** The line `grow` ends on: how many regions, how many of each kind, and how many of them are observability holes. */
export function countLine(counts: GrowCounts): string {
  const named = GROW_KINDS.filter((kind) => counts[kind] > 0).map((kind) => `${kind === 'to-read' ? 'to read' : kind} ${counts[kind]}`);
  if (counts.holes > 0) named.push(`observability holes ${counts.holes}`);
  return `regions ${counts.regions}${named.length === 0 ? '' : `: ${named.join(', ')}`}`;
}

/** What an observability hole does that no test sees. */
const DOES: Readonly<Record<Unobserved['effect'], string>> = {
  'module-state': 'writes module state and returns nothing',
  clock: 'reads the clock directly',
  random: 'reads a random source directly',
  fetch: 'calls `fetch` directly',
};

/** What an effect's argument stands in for, when the move is to take it as one. */
const SOURCE: Readonly<Record<Unobserved['effect'], string>> = {
  'module-state': 'the module state',
  clock: 'the clock',
  random: 'the random source',
  fetch: '`fetch`',
};

/** The move that would let a test see one effect of an observability hole, by the `expose` the area names. */
export function exposing(one: Unobserved): string {
  return one.expose === 'return' ? 'return the value it writes' : `take ${SOURCE[one.effect]} as a function argument`;
}

/** An unguarded region: its id, place and kind, what the record says of it, and for a hole, what would expose each effect. */
function row(region: GrowRegion): readonly string[] {
  const named = `${region.kind} ${region.region}${region.name === '' ? '' : ` ${region.name}`}`;
  return [
    `  ${region.id} ${place(region)} ${named}${standing(region)}${region.move === undefined || region.move === 'none' ? '' : `, ${region.move}`}`,
    `    ${said(region)}`,
    ...(region.unobserved ?? []).map((one) => `    ${DOES[one.effect]}: ${exposing(one)}`),
  ];
}

function foreignOf(region: GrowRegion): string {
  return region.foreign.files === 0 ? '' : `, ${plural(region.foreign.files, 'test file')} of other packages`;
}

function where(region: GrowRegion): string {
  const name = region.region === 'function' ? region.name : region.name === '' ? `(${region.region})` : `${region.name} (${region.region})`;
  return `${place(region)} ${name}${standing(region)}`;
}

export function place(region: Pick<GrowRegion, 'file' | 'startLine' | 'endLine'>): string {
  return `${region.file}:${region.startLine === region.endLine ? `${region.startLine}` : `${region.startLine}-${region.endLine}`}`;
}

function standing(region: GrowRegion): string {
  return `, package ${region.package}, ${region.role}`;
}

function branchesOf(region: GrowRegion): string {
  return region.branches === 0 ? '' : `, ${plural(region.branches, 'part')} inside`;
}

/** What the record says of an unguarded region, in words. */
function said(region: GrowRegion): string {
  const { unread, unsettled, ...rest } = region;
  const kind = unread?.kind ?? unsettled?.kind;
  if (kind !== undefined) {
    const read = said({ ...rest, kind }).replace(/(; \d+ parts? inside)?$/u, ' in the records read$1');
    return `${read}${unsettled === undefined ? '' : `; a case of ${unsettled.suites.join(', ')} ran a region that may be it`}${
      unread === undefined ? '' : `; no line of it was read from ${unread.suites.join(', ')}, whose cases may run it`}`;
  }
  const branches = region.branches === 0 ? '' : `; ${plural(region.branches, 'part')} inside`;
  switch (region.kind) {
    case 'foreign-only':
      return `run only by ${plural(region.foreign.cases, 'case')} in ${plural(region.foreign.files, 'test file')} of other packages${branches}`;
    case 'loaded-only':
      return `run only while its module loaded, never called by a case${branches}`;
    case 'unknown':
      return region.reach === 'left-out' ? `no own case is recorded in it${branches}` : `the record says ${String(region.reach)}${branches}`;
    default:
      return `no case runs it${region.reach === 'hole' ? '; a case that could have reached it stopped before it' : ''}${branches}`;
  }
}

/**
 * Why the area licenses no answer, when it licenses none: no record read holds
 * any asked file, every file a record holds is uninstrumented or a test file,
 * or a `--function` names nothing recorded. Undefined when the area answers.
 */
export function growRefusal(
  said: GrowArea,
  area: readonly string[],
  readings: readonly GrowReading[],
  records: readonly GrowRecord[],
): OperatorError | undefined {
  if (said.unrecorded.length === area.length) return unheld(said.unrecorded[0]!, records[0]!);
  if (said.unrecorded.length + said.uninstrumented.length + said.testFiles.length === area.length) {
    return said.uninstrumented.length > 0 ? uninstrumented(said.uninstrumented[0]!) : testFile(said.testFiles[0]!.file, said.testFiles[0]!.cases);
  }
  return said.unnamed.length > 0 ? unnamedScopes(said.unnamed, readings, area) : undefined;
}

/** Every asked file a record holds was loaded uninstrumented: no region of the area is measured. */
function uninstrumented(file: string): OperatorError {
  return new OperatorError(
    `\`${file}\` is not instrumented: the run loaded it, and no line of it is recorded, so no region of it can be said.`,
  );
}

/** No record read holds any asked file: refuse as `covering` does, by whether the record predates the file. */
function unheld(file: string, record: GrowRecord): OperatorError {
  const absentAt = record.changed?.find((change) => change.file === file)?.absentAt;
  return absentAt === undefined ? unloadedFile(file, record.from) : addedSince(file, record.from, absentAt);
}

/** A `--function` no recorded function or scope of the area answers to, named with the functions it has. */
function unnamedScopes(unnamed: readonly string[], readings: readonly GrowReading[], area: readonly string[]): OperatorError {
  const names = new Set(readings.flatMap((reading) => reading.changes.flatMap((change) => change.regions))
    .filter((region) => region.kind === 'function').map((region) => region.name));
  return new OperatorError(
    `${unnamed.map((name) => `\`${name}\``).join(', ')} is not a recorded function or scope of \`${area.join('`, `')}\`. ` +
      `It has ${names.size === 0 ? 'none' : [...names].sort(codeUnitOrder).join(', ')}. Ask with --file alone to see every region.`,
  );
}
