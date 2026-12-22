/**
 * The answer to `variance covering` with every case named once.
 *
 * The text answer prints a case under each range it walked, and a module whose
 * cases all walk its top level prints the whole list under every range. That
 * is how a person scans a file; an agent pays for each repetition in tokens.
 * So this numbers the cases once, in a table at the end, and every range names
 * its cases by those numbers, runs collapsed: `1-11` for eleven cases, `3*`
 * for a case that was inside only while the module evaluated.
 */

import { type CoveringTest, type ExecutionTest, type Unentered, reachOf } from '@variance-authority/sense/execution';
import { runsText, targetText } from './covering-at.js';
import type { CoveringRange } from './covering-frame.js';
import { motionText } from './covering-motion-text.js';
import { regionKind } from './review-scope.js';
import { hopsText, narrowedText, probesText, scopeText } from './covering-text.js';
import { staleFile, staleLines } from './covering-stale.js';
import type { Covering, StatedRegion } from './covering.js';
import {
  absentText,
  commitLines,
  noneStood,
  stoodText,
  unknownHere,
  unreachedText,
} from '@variance-authority/sense/covering';
import { heldText } from '@variance-authority/sense/case-said';
import { whereText } from './covering-where.js';

type Case = Pick<ExecutionTest, 'id' | 'file' | 'name' | 'said'>;

/** Say the answer with every case numbered once. */
export function formatCoveringRefs(answer: Covering): string {
  const table = new Table(everyCase(answer));
  const body = staleFile(answer) ? staleBody(answer, table) : bodyOf(answer, table);
  // Numbered before the table is read, which is when it knows every case it holds.
  const motion = motionText(answer.motion, (tests) => table.refs(tests));
  return `${[
    ...probesText(answer),
    ...scopeText(answer),
    ...whereText(answer),
    ...body,
    ...narrowedText(answer),
    ...hopsText(answer),
    ...table.lines(),
    ...motion,
  ].join('\n')}\n`;
}

/** What the record cannot place, then the cases that ran code in the file. */
function staleBody(answer: Covering, table: Table): readonly string[] {
  const { gone, header } = staleLines(answer);
  const tests = answer.tests ?? [];
  if (header === undefined) return [gone];
  return [gone, tests.length === 0 ? header : `${header}: ${table.refs(tests)}`];
}

function bodyOf(answer: Covering, table: Table): readonly string[] {
  if (answer.changed !== undefined) {
    const since = answer.since === undefined ? '' : ` since ${answer.since}`;
    const record = `read from ${answer.at === undefined ? 'a record that names no commit' : `the record, recorded at ${answer.at.slice(0, 12)}`}`;
    const unreached = answer.unreached;
    if (unreached !== undefined && answer.changed.length === 0) return [noneStood(unreached, since), record];
    const lines = unreached === undefined
      ? [`${answer.changed.length} changed file${answer.changed.length === 1 ? '' : 's'}${since}, ${record}`]
      : [stoodText(answer.changed, unreached, since), record];
    for (const file of answer.changed) {
      lines.push(file.file);
      if (file.commits !== undefined) lines.push(...commitLines(file.commits, since));
      if (file.cases.length > 0) lines.push(`  declares ${table.refs(file.cases)}`);
      if (!file.recorded) {
        if (file.cases.length === 0) lines.push(file.absentAt === undefined ? '  no row: the recorded run never loaded it' : `  no row: ${absentText(file.absentAt)}`);
        continue;
      }
      if (file.regions.length === 0) lines.push('  no recorded region changed');
      for (const region of file.regions) lines.push(`  ${regionLine(region, table)}`);
      if (file.unknown !== undefined) lines.push(unknownHere(file.unknown));
    }
    if (unreached !== undefined && unreached.files + unreached.unknown > 0) lines.push(unreachedText(unreached, since));
    return lines;
  }
  if (answer.preconditionOf !== undefined) {
    const every = answer.held === 'declared' && answer.preconditionOf.length > 0 && answer.preconditionOf.length === answer.among;
    const of = answer.preconditionOf.length === 0
      ? 'no test file of these cases'
      : every ? `every test file (${answer.among})` : answer.preconditionOf.join(', ');
    return [`${answer.file} ${answer.held === 'declared' ? 'declared ' : ''}precondition of: ${of}; no recorded line`];
  }
  if (answer.ranges !== undefined) {
    return [
      `${answer.file} — ${answer.ranges.length} recorded range${answer.ranges.length === 1 ? '' : 's'}${
        answer.frame === 'mapped' ? ', placed in the text as it is now' : ''
      }`,
      ...answer.ranges.map((range) => rangeLine(range, table)),
    ];
  }
  const where = targetText(answer.target ?? { function: '' });
  return [`${answer.file} ${where}${answer.grain === 'file' ? ' at file grain' : ''}${
    answer.state === undefined ? '' : ` ${answer.state}`
  }${answer.moved === true ? ' edited' : ''}: ${witnesses(answer.tests ?? [], answer.stopped, table, answer.overwritten !== undefined)}${
    answer.fileGrain === undefined ? '' : `; file grain at ${runsText(answer.fileGrain)}`
  }${answer.outside === undefined ? '' : `; outside every region at ${runsText(answer.outside)}`}${
    answer.written === undefined ? '' : `; written since ${runsText(answer.written)}`
  }${answer.overwritten === undefined ? '' : `; which case ran it not known at ${runsText(answer.overwritten)}`}${
    answer.unknown === undefined ? '' : `; whether a case ran it not known at ${runsText(answer.unknown.lines)}`
  }${answer.unrun === undefined ? '' : `; no case ran ${answer.unrun.map((part) => `${runsText([part])} ${part.name === undefined ? part.kind : `${part.kind} ${part.name}`}${part.state === undefined ? '' : ` ${part.state}`}${part.moved === true ? ' edited' : ''}`).join(', ')}`}`];
}

function rangeLine(range: CoveringRange, table: Table): string {
  const lines = range.startLine === range.endLine ? `${range.startLine}` : `${range.startLine}-${range.endLine}`;
  return `${lines}${range.state === undefined ? '' : ` ${range.state}`}${range.moved === true ? ' edited' : ''}: ${
    witnesses(range.tests, range.stopped, table, range.overwritten !== undefined)
  }${range.overwritten === undefined ? '' : `; ${unknownCase(range.tests)} not known`}${(range.unentered ?? []).map((region) => `; unentered ${region.kind} ${
    region.startLine === region.endLine ? region.startLine : `${region.startLine}-${region.endLine}`
  }${whyNobodyEntered(region, table)}`).join('')}`;
}

/** Why nobody entered a region, in the state word a range with no case would carry: ` unwalked`, ` hole, stopped first …`, or nothing. */
function whyNobodyEntered(region: Unentered, table: Table): string {
  const state = reachOf({ tests: [], ...(region.stopped === undefined ? {} : { stopped: region.stopped }) });
  return state === 'unknown' ? '' : state === 'hole' ? ` hole, stopped first ${table.refs(region.stopped ?? [])}` : ` ${state}`;
}

function regionLine(region: StatedRegion, table: Table): string {
  const carried = region.passengers === undefined
    ? '; ran while its module evaluated, loaders unnamed'
    : region.passengers.length === 0 ? '' : `; carried ${table.refs(region.passengers)}`;
  return `${region.startLine}-${region.endLine} ${regionKind(region)}${
    region.state === undefined ? '' : ` ${region.state}`
  }${region.stood === 'overwritten' ? ' overwritten' : ''}: ${region.leftOut === true && region.tests.length === 0 ? 'left out of the recording' : witnesses(region.tests, region.stopped, table, region.overwritten !== undefined)}${
    region.overwritten === undefined ? '' : `; ${unknownCase(region.tests)} not known`
  }${carried}`;
}

/**
 * The cases that entered, or why none did: a hole names the cases that
 * stopped. Beside a case that ran it in another text, none entering is no
 * measured absence.
 */
function witnesses(tests: readonly CoveringTest[], stopped: readonly ExecutionTest[] | undefined, table: Table, unknown: boolean): string {
  if (stopped === undefined || stopped.length === 0) {
    if (tests.length > 0) return table.refs(tests);
    return stopped === undefined || unknown ? 'none' : 'none, and every case that could have reached it finished';
  }
  return `${tests.length === 0 ? 'none' : table.refs(tests)}; stopped first ${table.refs(stopped)}`;
}

/** What is not known of a place a case ran in another text: which case ran it, or which other one beside the named. */
function unknownCase(tests: readonly CoveringTest[]): string {
  return tests.length === 0 ? 'which case ran it' : 'which other case ran it';
}

/** Every case the answer names, wherever it names it. */
function everyCase(answer: Covering): readonly Case[] {
  // Gathered as lists and flattened, never spread into a call: a region every case of a hub entered holds more cases than a call takes as arguments.
  const lists: (readonly Case[])[] = [answer.tests ?? [], answer.stopped ?? []];
  for (const range of answer.ranges ?? []) {
    lists.push(range.tests, range.stopped ?? [], ...(range.unentered ?? []).map((region) => region.stopped ?? []));
  }
  for (const file of answer.changed ?? []) {
    lists.push(file.cases);
    for (const region of file.regions) lists.push(region.tests, region.stopped ?? [], region.passengers ?? []);
  }
  const moved = answer.motion?.moved;
  for (const region of moved?.regions ?? []) lists.push(region.before, region.now, region.stopped ?? []);
  for (const region of moved?.unplaced ?? []) lists.push(region.before);
  for (const region of moved?.unmeasured ?? []) lists.push(region.before, region.now, region.unknown ?? []);
  return lists.flat();
}

/** The cases numbered by file and then name, so one file's cases are one run of numbers. */
class Table {
  private readonly number = new Map<string, number>();
  private readonly cases: readonly Case[];
  private starred = false;

  constructor(named: readonly Case[]) {
    const unique = new Map<string, Case>();
    for (const test of named) if (!unique.has(test.id)) unique.set(test.id, test);
    this.cases = [...unique.values()].sort((left, right) =>
      order(left.file, right.file) || order(left.name, right.name) || order(left.id, right.id),
    );
    this.cases.forEach((test, at) => this.number.set(test.id, at + 1));
  }

  /** These cases by number, runs collapsed; `*` marks one inside only while the module evaluated. */
  refs(tests: readonly (Case & { readonly loaded?: boolean })[]): string {
    const called = new Set<number>();
    const loaded = new Set<number>();
    for (const test of tests) (test.loaded === true ? loaded : called).add(this.number.get(test.id)!);
    if (loaded.size > 0) this.starred = true;
    return [...runs([...called]), ...[...loaded].sort((left, right) => left - right).map((at) => `${at}*`)].join(',');
  }

  /** The table, each file once and each case under it once; read after every `refs`. */
  lines(): readonly string[] {
    if (this.cases.length === 0) return [];
    const lines = ['', `cases${this.starred ? ' (* inside only while the module evaluated)' : ''}`];
    let file: string | undefined;
    for (const test of this.cases) {
      if (test.file !== file) lines.push((file = test.file));
      lines.push(`  ${this.number.get(test.id)} ${
        test.id === `${test.file} > ${test.name}` ? test.name : `${test.name} [${test.id}]`
      }${heldText(test)}`);
    }
    return lines;
  }
}

function order(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

function runs(numbers: readonly number[]): readonly string[] {
  const sorted = [...numbers].sort((left, right) => left - right);
  const out: string[] = [];
  for (let at = 0; at < sorted.length;) {
    let end = at;
    while (end + 1 < sorted.length && sorted[end + 1] === sorted[end]! + 1) end += 1;
    out.push(end === at ? `${sorted[at]}` : `${sorted[at]}-${sorted[end]}`);
    at = end + 1;
  }
  return out;
}
