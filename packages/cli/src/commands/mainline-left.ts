// compass: variance-authority.reach
/**
 * The tests a checkout leaves to its mainline: those only the mainline's
 * commits past the record selected (ADR-0062, which holds the rule and what it
 * does not guard).
 *
 * A test nothing the checkout changed can reach runs here as it runs at the
 * merge base, so its result is the mainline's and the push there reports it.
 * One stays when the checkout's change, or a load no graph could read, may
 * reach it. Decided from what [`select-mainline.ts`](./select-mainline.ts) read.
 */

import { extname } from 'node:path';
import { EDGE_KINDS, idOf, type Relations } from '@variance-authority/core/relate';
import type { ExecutionNarrowing, SelectionCause, SelectionReason } from '@variance-authority/sense/narrowing';
import { loadsUnread } from './change-reach.js';
import type { PastRecord } from './select-mainline.js';

const MARKDOWN: readonly string[] = ['.md', '.markdown'];

/**
 * The formats that load no other file, so one no graph holds and no test read
 * is read by none. Any other format outside the graph may import what a test
 * reaches, and keeps every test: a format missing here costs a run, not a miss.
 */
const DATA: ReadonlySet<string> = new Set([...MARKDOWN, '.txt', '.csv', '.json', '.jsonc', '.json5', '.yml', '.yaml', '.toml', '.snap']);

/** The extension of `file`, which a file system or a tool may spell in capitals. */
const formatOf = (file: string): string => extname(file).toLowerCase();

/** The test files a selection leaves to the mainline, and the commits they are left between. */
export interface LeftToMainline {
  /** Those the suite's record holds whole, which are the ones counted. */
  readonly tests: readonly string[];
  /** Those the mainline added. They may be another suite's, as only its runner can say, so they are skipped and not counted. */
  readonly added: readonly string[];
  readonly says: readonly string[];
}

/** The files the checkout changed that may be read by no test, because their format loads nothing. */
export function mayGoUnread({ there }: PastRecord): readonly string[] {
  return there.filter((file) => DATA.has(formatOf(file)));
}

/** Whether all the checkout changed is Markdown that is still there. */
export function onlyMarkdown({ own, there }: PastRecord): boolean {
  return there.length === own.length && there.every((file) => MARKDOWN.includes(formatOf(file)));
}

/** What the checkout changed that a test may read, and the tests that load it. */
export interface OwnChange {
  readonly relations: Relations;
  readonly own: readonly string[];
  readonly loads: ReadonlySet<string>;
}

/**
 * Whether a test charged for `via` stays in this checkout. A change of Markdown
 * alone that no test reads keeps none. A load the graph could not read may lead
 * to the change, so it keeps a test selected by the file that holds it.
 */
function stays({ relations, own, loads }: OwnChange, past: PastRecord, { test, via }: SelectionCause): boolean {
  if (own.length === 0 && onlyMarkdown(past)) return false;
  // A setup file or a configuration that moved may name another file by string.
  return via.length === 0 || loads.has(test) || via.some((reason) =>
    (reason.kind === 'precondition' && reason.name !== test) || mayLoadElsewhere(relations, reason));
}

/** The files `reason` selects a test by. */
function namedBy(reason: SelectionReason): readonly string[] {
  switch (reason.kind) {
    case 'precondition': return [reason.name];
    case 'region': return [reason.file];
    case 'importer': return reason.trail;
    case 'reader': return [reason.file, reason.reader];
  }
}

/**
 * Whether what moved may have pointed a load the graph could not read at
 * another file. A module whose only link to what moved is a `/// <depends>` is
 * as the record saw it, so the record holds what it loads.
 */
function mayLoadElsewhere(relations: Relations, reason: SelectionReason): boolean {
  const files = namedBy(reason);
  return files.some((file, at) => loadsUnread(relations, file)
    && (reason.kind !== 'importer' || at === 0 || !onlyDeclares(relations, file, files[at - 1]!)));
}

/** Whether every edge from `file` to `name` is a `/// <depends>`. */
function onlyDeclares(relations: Relations, file: string, name: string): boolean {
  const { depends, names } = relations;
  const id = idOf(relations, 'file', file)!;
  let declared = false;
  for (let edge = depends.offset[id]!; edge < depends.offset[id + 1]!; edge++) {
    if (names[depends.target[edge]!] !== name) continue;
    if (EDGE_KINDS[depends.kind[edge]!] !== 'depends') return false;
    declared = true;
  }
  return declared;
}

/**
 * The tests of `narrowing` the mainline's commits reach and the checkout's
 * `change` does not keep, with the files the mainline added as tests that it
 * does not keep either: `undefined` when there are none. No record holds an
 * added file, so it is asked about with no reason. A test the record never saw
 * whole runs whatever changed, so it is not left.
 */
export function leftToMainline(narrowing: ExecutionNarrowing, past: PastRecord, change: OwnChange): LeftToMainline | undefined {
  const { recorded, base, added: files } = past;
  // With nothing recorded whole the suite runs whatever changed.
  if (narrowing.whole.length === 0) return undefined;
  const entered = new Set(narrowing.entered);
  // A test two stands or a whole reading answered for has more than one cause.
  const via = new Map<string, SelectionCause['via'][number][]>();
  for (const cause of narrowing.because ?? []) via.set(cause.test, [...via.get(cause.test) ?? [], ...cause.via]);
  const tests = narrowing.whole.filter((test) => entered.has(test) && !stays(change, past, { test, via: via.get(test) ?? [] }));
  // A run of this checkout's own may have recorded one since.
  const held = new Set([...narrowing.whole, ...narrowing.incomplete ?? []]);
  const added = files.filter((file) => !held.has(file) && !stays(change, past, { test: file, via: [] }));
  if (tests.length === 0 && added.length === 0) return undefined;
  const commits = `from ${recorded.slice(0, 12)} to ${base.slice(0, 12)}`;
  const [count, them] = tests.length === 1 ? ['1 test file is', 'it'] : [`${tests.length} test files are`, 'them'];
  // Not that nothing reaches them: a load nobody can read may.
  const why = 'no import or recording read here leads from what this checkout changed since to';
  return {
    tests,
    added,
    says: [
      ...(tests.length === 0 ? [] : [`${count} left to the mainline, whose commits ${commits} selected ${them}: ${why} ${them}`]),
      ...(added.length === 0 ? [] : [`a test file the mainline added ${commits} is left to it too, where this suite collects one: ${why} it`]),
    ],
  };
}

/** `narrowing` without the tests `left` names, and why they were selected. */
export function withoutLeft(narrowing: ExecutionNarrowing, left: LeftToMainline): ExecutionNarrowing {
  const gone = new Set(left.tests);
  return {
    ...narrowing,
    entered: narrowing.entered.filter((test) => !gone.has(test)),
    ...(narrowing.because === undefined ? {} : { because: narrowing.because.filter(({ test }) => !gone.has(test)) }),
  };
}
