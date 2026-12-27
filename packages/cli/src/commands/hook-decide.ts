// compass: variance-authority.report.agent-surface

/**
 * What the hook does with one call: give the skeleton of the file it read, add
 * a note about the names it searched for, or leave the output, and why. It
 * decides from what was already read of the disk, the index and the log, and
 * touches none of them.
 */

import type { Headline } from '@variance-authority/sense/names';
import type { Outline } from '@variance-authority/package/outline';
import { said } from '../here.js';
import { besides, type Call, type FileRead, isPrinted } from './hook-call.js';
import type { LogLine, Why } from './hook-log.js';
import type { Searched } from './hook-search.js';
import { skeletonOf } from './hook-skeleton.js';

/** The most bytes of a file that are given as they are: past it, a skeleton is worth its turn. */
const WHOLE_BYTES = 10_000;

/** The most names looked up for one call: the agent waits for each. */
const MOST_NAMES = 3;

/** A file that stands at one of the paths a call may have read. */
export interface Standing {
  readonly path: string;
  readonly bytes: number;
  /** Whether the parser behind the skeleton reads files of its kind. */
  readonly parsed: boolean;
  /** Its text, read only when a shell printed one to compare it with. */
  readonly text?: string;
}

/** An output left as it was. */
export interface Left {
  readonly why: Why;
  readonly file?: string;
  readonly error?: string;
}

/** A file whose skeleton is wanted, read. */
export interface Outlined {
  readonly file: string;
  readonly outline: Outline | { readonly error: string };
}

/** One name looked up, each path from the root of the checkout. */
export interface KnownName {
  readonly name: string;
  /** Every place that declares it, as `file:line`. */
  readonly declared: readonly string[];
  /** Whether a file that declares, publishes or imports the name changed after the index was read, or the line that declared it no longer spells it. */
  readonly changed: boolean;
  /** The line that counts the places importing the name, and whether any does: absent when no file exports or imports it. */
  readonly headline?: Headline;
  /** How to ask more of it. */
  readonly next: string;
}

/** The names looked up in the checkout at `root`, and the line dating the index they were looked up in. */
export interface Known {
  readonly root: string;
  readonly snapshot?: string;
  readonly names: readonly KnownName[];
}

/** What is said beside a search, and the names it is about. */
export interface Noted {
  readonly names: readonly string[];
  readonly note: string;
}

export type Answer = Left | Noted | { readonly file: string; readonly skeleton: string };

/** The file whose skeleton is wanted, or why the output stays. `had` holds the files whose skeleton this agent was given. */
export function wanted(read: FileRead | undefined, there: readonly Standing[], had: ReadonlySet<string>): Left | { readonly file: string } {
  if (read === undefined) return { why: 'another call' };
  const { printed } = read;
  const same = printed === undefined ? there.slice(0, 1) : there.filter(({ text }) => text !== undefined && isPrinted(printed, text));
  if (there.length > 0 && same.length !== 1) return { why: same.length === 0 ? 'another text' : 'either of two files' };
  const file = same[0]?.path ?? read.paths[0];
  const why = whyLeft(read, same[0], had.has(file));
  return why === undefined ? { file } : { why, file };
}

function whyLeft(read: FileRead, stands: Standing | undefined, had: boolean): Why | undefined {
  if (!read.whole) return read.all && had ? 'asked again' : 'a range';
  if (stands === undefined) return 'not on disk';
  if (!stands.parsed) return 'not parsed here';
  if (stands.bytes <= WHOLE_BYTES) return 'small';
  if (had) return 'asked again';
  return read.unchanged ? 'unchanged' : undefined;
}

/** The skeleton to give for the file wanted, or why the output stays. */
export function given(found: Left | Outlined, cwd: string): Left | { readonly file: string; readonly skeleton: string } {
  if ('why' in found) return found;
  const { file, outline } = found;
  if ('error' in outline) return { why: 'no outline', file, error: outline.error };
  const skeleton = skeletonOf(outline, said(file, cwd));
  return skeleton === undefined ? { why: 'nothing to show', file } : { file, skeleton };
}

/** The names to look up, each once with every place searched for it, or why there is none. `had` holds the ones this agent was told of. */
export function asking(searched: readonly Searched[], had: ReadonlySet<string>): Left | readonly Searched[] {
  const fresh = [...new Set(searched.map(({ name }) => name))].filter((name) => !had.has(name));
  if (fresh.length === 0) return { why: 'noted before' };
  return fresh.slice(0, MOST_NAMES).map((name) => ({ name, places: searched.flatMap((one) => (one.name === name ? one.places : [])) }));
}

/** The note for the names looked up, or why there is none. */
export function noted(found: Left | Known, cwd: string): Left | Noted {
  if ('why' in found) return found;
  const told = found.names.filter((one) => whyUntold(one) === undefined);
  if (told.length === 0) return { why: whyUntold(found.names[0] as KnownName) as Why };
  const lines = told.map(({ declared, headline }) => `${declared[0]}: ${headline?.line}`);
  if (found.snapshot !== undefined) lines.push(found.snapshot);
  const from = found.root === cwd ? '' : `From ${found.root}, where its paths start: `;
  return { names: told.map(({ name }) => name), note: `${lines.join('\n')}\n${from}${told[0]?.next}` };
}

/** Why a name gets no line: the index may state what was as what is, which declaration is meant is not known, no file can import it, or the lines printed already show every use. */
function whyUntold({ changed, declared, headline }: KnownName): Why | undefined {
  if (changed) return 'changed since the index';
  if (declared.length !== 1) return 'not one declaration';
  if (headline === undefined) return 'not exported';
  return headline.imported ? undefined : 'not imported';
}

/** What the host is told: nothing when the output stays. */
export function saidTo(call: Call, answer: Answer): string {
  if ('why' in answer) return '';
  return `${'note' in answer ? besides(answer.note) : call.replacedBy(answer.skeleton)}\n`;
}

/** The log's line for one call and its answer. */
export function lineOf(call: Call, answer: Answer, at: Date, ms: number): LogLine {
  const { session, agent, id, tool, before } = call;
  return {
    at: at.toISOString(),
    session,
    ...(agent === undefined ? {} : { agent }),
    ...(id === undefined ? {} : { call: id }),
    tool,
    ...('note' in answer || answer.file === undefined ? {} : { file: answer.file }),
    ...didOf(answer),
    before,
    after: 'why' in answer ? before : 'note' in answer ? before + answer.note.length : answer.skeleton.length,
    ms: Math.round(ms),
  };
}

function didOf(answer: Answer): Pick<LogLine, 'did' | 'why' | 'error' | 'names'> {
  if ('note' in answer) return { did: 'note', names: answer.names };
  if ('skeleton' in answer) return { did: 'skeleton' };
  return { did: 'left', why: answer.why, ...(answer.error === undefined ? {} : { error: answer.error }) };
}
