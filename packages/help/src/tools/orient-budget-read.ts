/**
 * What `docs_orient --budget` packs, gathered from the readings the map is
 * made of: the declaration holding each asked line, from the index's parse;
 * the same-file constants its conditions bind; its observed callers and callees, with their lines and the cases that took
 * each call, from the prepared journeys; and the smallest recorded journey
 * through it, as the case to show. Only the text is read here, from the
 * checkout, and only for a file whose lines are the ones the reading counted:
 * a declaration in a file changed since the index parsed it, or a neighbour or
 * the case in a file changed since the recording, gets none, and says so.
 */

// compass: variance-authority.report.agent-surface

import { extname } from 'node:path';
import {
  caseBody,
  linesThen,
  pathsThrough,
  type JourneysAround,
  type JourneysCall,
  type JourneysFile,
} from '@variance-authority/sense/journeys';
import { type CheckoutText, readTexts } from '@variance-authority/sense/checkout';
import { conditionDefinitions, type ConditionDefinitions } from '@variance-authority/sense/names';
import type { LineHeld } from '@variance-authority/sense/orient';
import { MODULE_EXTENSIONS } from '@variance-authority/sense/read';
import type { PackAsk, PackItem } from './orient-budget.js';
import { notPrepared } from './orient-journeys-format.js';

/** An asked line. */
interface AskedLine {
  readonly said: string;
  readonly file: string;
  readonly line: number;
}

/** Each asked line's items, in the order to pack them. */
export function budgetAsks(root: string, asks: readonly AskedLine[], held: readonly LineHeld[], journeys: readonly JourneysAround[] | string): readonly PackAsk[] {
  const texts = new Map<string, CheckoutText | undefined>();
  const readOf = (file: string): CheckoutText | undefined => {
    if (!texts.has(file)) texts.set(file, readTexts([file], root)[0]);
    return texts.get(file);
  };
  const textOf = (file: string): readonly string[] | undefined => {
    const held = readOf(file);
    return held !== undefined && 'text' in held ? held.text.split('\n') : undefined;
  };
  const read = (file: string, line: number, end: number, role: string): PackItem => {
    const text = textOf(file);
    if (text === undefined) {
      const held = readOf(file);
      return { file, line, end, role, unread: held !== undefined && 'unread' in held ? held.unread : 'it is not in the checkout' };
    }
    const lines = text.at(-1) === '' ? text.length - 1 : text.length;
    if (line > lines) return { file, line, end, role, unread: `the file has ${lines} ${lines === 1 ? 'line' : 'lines'}` };
    return { file, line, end, role, text: text.slice(line - 1, end) };
  };
  return asks.map((ask) => {
    const target = targetOf(ask, held.find((line) => line.file === ask.file && line.line === ask.line), read);
    let conditions: ConditionDefinitions | undefined;
    if (target.text !== undefined && MODULE_EXTENSIONS.includes(extname(ask.file))) {
      try {
        conditions = conditionDefinitions(ask.file, textOf(ask.file)!.join('\n'), target.line, target.end);
      } catch (error) {
        conditions = { definitions: [], unresolved: [], more: 0, unread: error instanceof Error ? error.message : String(error) };
      }
    }
    const dependencies = conditions?.definitions.map((one) => read(ask.file, one.line, one.end, `condition constant ${one.name}, source initializer`)) ?? [];
    const qualifications = [
      ...(conditions?.unread == null ? [] : [conditions.unread]),
      ...(conditions?.unresolved.map((name) => `condition value ${name}: no same-file const initializer is read`) ?? []),
      ...((conditions?.more ?? 0) === 0 ? [] : [`${conditions!.more} further condition bindings not followed; their dependencies are unknown`]),
    ];
    const finish = (row: PackAsk): PackAsk => ({
      ...row,
      ...(dependencies.length === 0 ? {} : { dependencies }),
      ...(qualifications.length === 0 ? {} : { notes: [...qualifications, ...(row.notes ?? [])] }),
    });
    if (typeof journeys === 'string') return finish({ said: ask.said, target, around: [], notes: [`no recorded neighbour or case is packed: ${journeys}`] });
    const answered = journeys.flatMap(({ suite, answer }) =>
      answer.files.filter((file) => file.file === ask.file && file.line === ask.line).map((file) => ({ suite, commit: answer.commit ?? undefined, file })),
    );
    const focused = answered.filter(({ file }) => file.focus != null);
    if (focused.length === 0) return finish({ said: ask.said, target, around: [], notes: [`no recorded neighbour or case is packed: ${unrecorded(journeys, answered.map(({ file }) => file))}`] });
    const neighbours = neighboursOf(root, focused, read);
    const { item, note } = caseOf(root, ask, focused, read);
    const notes = [unlisted(focused), note].filter((said) => said !== undefined);
    return finish({ said: ask.said, target, around: item === undefined ? neighbours : [...neighbours, item], ...(notes.length === 0 ? {} : { notes }) });
  });
}

type Read = (file: string, line: number, end: number, role: string) => PackItem;

/** The innermost declaration holding the line, or the line alone at the top level of the module. */
function targetOf(ask: AskedLine, held: LineHeld | undefined, read: Read): PackItem {
  const line = { file: ask.file, line: ask.line, end: ask.line };
  if (held === undefined) return { ...line, role: `line ${ask.line}`, unread: 'the index does not hold the file' };
  if (!held.read) return { ...line, role: `line ${ask.line}`, unread: 'the index holds no parse of its declarations, so which one holds the line is not known' };
  if (held.changed) return { ...line, role: `line ${ask.line}`, unread: 'changed since the index parsed it, so its lines may have moved; `variance index` updates it' };
  const deepest = held.holders.filter((holder) => holder.depth === held.holders.at(-1)?.depth);
  if (deepest.length === 0) return read(ask.file, ask.line, ask.line, `line ${ask.line}, at the top level of the module`);
  const names = deepest.map((holder) => `${holder.kind} ${holder.name}`).join(', ');
  const item = read(ask.file, Math.min(...deepest.map((holder) => holder.line)), Math.max(...deepest.map((holder) => holder.end)), `${names}, holding line ${ask.line}`);
  return item.text === undefined ? item : { ...item, holds: ask.line };
}

interface Focused {
  readonly suite: string | undefined;
  readonly commit: string | undefined;
  readonly file: JourneysFile;
}

/** The calls the journeys ranked past their lists and only counted, the most any suite left out: no reading holds them, so they are named, not packed. */
function unlisted(focused: readonly Focused[]): string | undefined {
  const callers = Math.max(...focused.map(({ file }) => file.focus!.moreCallers));
  const callees = Math.max(...focused.map(({ file }) => file.focus!.moreGoes));
  const said = [...(callers > 0 ? [`${callers} more ${callers === 1 ? 'caller' : 'callers'}`] : []), ...(callees > 0 ? [`${callees} more ${callees === 1 ? 'callee' : 'callees'}`] : [])];
  return said.length === 0 ? undefined : `${said.join(' and ')} the journeys did not list`;
}

/** Why the journeys name no function holding the line. */
function unrecorded(journeys: readonly JourneysAround[], answered: readonly JourneysFile[]): string {
  if (journeys.length === 0) return 'nothing is recorded';
  if (answered.length === 0) return journeys.map(({ suite, answer }) => `${suite ?? 'the recording'}: ${answer.notPrepared == null ? 'no answer' : notPrepared(answer.notPrepared)}`).join(' ');
  if (answered.some((file) => file.writtenSince)) return 'the line was written after the recording, so no recorded case ran it';
  return 'no recorded case entered a function holding the line';
}

/** The observed callers and callees across suites, each once, most cases first; one nested in the declaration is left to the packing, which knows the slice it packs. */
function neighboursOf(root: string, focused: readonly Focused[], read: Read): readonly PackItem[] {
  const found = new Map<string, { readonly call: JourneysCall; readonly side: 'caller' | 'callee'; readonly commit: string | undefined }>();
  for (const { commit, file } of focused) {
    const sides = [...file.focus!.callers.map((call) => ({ call, side: 'caller' as const })), ...file.focus!.goes.map((call) => ({ call, side: 'callee' as const }))];
    for (const { call, side } of sides) {
      if (call.known !== 'observed' || call.file == null || call.line == null || call.end == null) continue;
      const key = `${side} ${call.file}:${call.line}`;
      const was = found.get(key);
      if (was === undefined || was.call.cases < call.cases) found.set(key, { call, side, commit });
    }
  }
  const files = new Map<string | undefined, Set<string>>();
  for (const { call, commit } of found.values()) files.set(commit, (files.get(commit) ?? new Set()).add(call.file!));
  const moved = new Map([...files].map(([commit, asked]) => [commit, whyMoved(root, commit, [...asked])]));
  return [...found.values()]
    .sort((a, b) => b.call.cases - a.call.cases)
    .flatMap(({ call, side, commit }) => {
      const file = call.file!;
      const line = call.line!;
      const end = call.end!;
      const why = moved.get(commit)!.get(file);
      const role = `${side} ${call.name ?? ''}, ${side === 'caller' ? 'calling it' : 'called'} in ${call.cases} ${call.cases === 1 ? 'case' : 'cases'}`;
      return [why === undefined ? read(file, line, end, role) : { file, line, end, role, unread: why }];
    });
}

/** Why each file's recorded lines are not its lines in the checkout, or nothing for one whose lines are. */
function whyMoved(root: string, commit: string | undefined, files: readonly string[]): ReadonlyMap<string, string | undefined> {
  if (commit === undefined) return new Map(files.map((file) => [file, 'the recording names no commit, so its lines may not be the checkout\'s']));
  const said = linesThen(root, commit, files.map((file) => ({ file, lines: [] }))).map((then) => {
    if (then.unplaced != null) return `its recorded lines are not placed in the checkout: ${then.unplaced}`;
    return then.changed ? `changed since the recording at ${commit.slice(0, 9)}, so its recorded lines may have moved` : undefined;
  });
  return new Map(files.map((file, at) => [file, said[at]]));
}

/** The case with the smallest recorded journey through the line's function, among those that entered the block holding it. */
function caseOf(root: string, ask: AskedLine, focused: readonly Focused[], read: Read): { readonly item?: PackItem; readonly note?: string } {
  let best: { readonly file: string; readonly name: string; readonly blocks: number; readonly commit: string | undefined } | undefined;
  for (const { suite, commit, file } of focused) {
    const through = pathsThrough(root, { file: ask.file, line: file.atCommit ?? ask.line }, suite);
    const holding = file.holding;
    for (const path of through?.paths ?? []) {
      if (holding != null && !path.entered.some((block) => block.line === holding.line && block.end === holding.end)) continue;
      if (best === undefined || path.smallest.blocks < best.blocks) best = { ...path.smallest, commit };
    }
  }
  if (best === undefined) return { note: 'no recorded case entered the block holding the line' };
  const moved = whyMoved(root, best.commit, [best.file]).get(best.file);
  if (moved !== undefined) return { note: `case \`${best.name}\` in ${best.file} ran the line, and its body is not packed, as the one in the checkout may not be the one that ran: ${moved}` };
  const body = caseBody(root, best.file, best.name);
  const role = `case \`${best.name}\`, which ran the line`;
  if (body === null) return { note: `case \`${best.name}\` ran the line, and ${best.file} declares no \`it\` of that title, so its body sits in a shared suite or is built from data, and is not packed` };
  if ('unread' in body) return { note: `case \`${best.name}\` ran the line, and its body is not packed: ${body.unread}` };
  return { item: read(best.file, body.line, body.end, role) };
}
