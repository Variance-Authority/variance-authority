// compass: variance-authority.report.agent-surface

/**
 * What the hook does with one call: give the skeleton of the file it read, add
 * a note about the names it searched for, or leave the output, and why. It
 * decides from what was already read of the disk, the index and the log, and
 * touches none of them.
 */

import type { Outline } from '@variance-authority/package/outline';
import { under } from '@variance-authority/sense/checkout';
import { quoted } from '../direct-call.js';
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

/** One name looked up: the paths searched for it, once for each directory the search may have run in, where it is declared, and when one place declares it and exports it, who uses it. */
export interface KnownName {
  readonly name: string;
  readonly readings: readonly (readonly string[])[];
  readonly declared: readonly { readonly path: string; readonly at: string }[];
  readonly used?: { readonly headline: string; readonly files: readonly string[] };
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

/** The names to look up, each once and none this agent was told of, or why there is none; and those past the most for one call. `had` holds the ones it was told of. */
export function asking(searched: readonly Searched[], had: ReadonlySet<string>): { readonly asked: Left | readonly Searched[]; readonly past: readonly string[] } {
  const fresh = [...new Set(searched.map(({ name }) => name))].filter((name) => !had.has(name)).map((name) => ({ name, readings: readingsOf(searched.filter((one) => one.name === name)) }));
  return { asked: fresh.length === 0 ? { why: 'noted before' } : fresh.slice(0, MOST_NAMES), past: fresh.slice(MOST_NAMES).map(({ name }) => name) };
}

/** Where every search for one name looked, for each directory the line may have run in. A search with one reading stands in it whichever that was. */
function readingsOf(searches: readonly Searched[]): Searched['readings'] {
  const most = searches.reduce((one, other) => (other.readings.length > one.readings.length ? other : one));
  return most.readings.map((_, at) => searches.flatMap(({ readings }) => readings[at] ?? readings[0] ?? []));
}

/** The note for the names looked up, or why there is none. */
export function noted(found: Left | Known, past: readonly string[], cwd: string): Left | Noted {
  if ('why' in found) return found;
  const told = found.names.filter((one) => whyUntold(one) === undefined);
  if (told.length === 0) return { why: whyUntold(found.names[0] as KnownName) as Why };
  const lines = told.map(({ declared, used }) => `${declared[0]?.at}: ${used?.headline}`);
  if (found.snapshot !== undefined) lines.push(found.snapshot);
  const from = found.root === cwd ? '' : `Its paths start at ${found.root}. `;
  const rest = past.length === 0 ? '' : `Not looked up: ${past.map((name) => `\`${name}\``).join(', ')}. `;
  const asked = told.length === 1 ? quoted((told[0] as KnownName).name) : '<name>';
  const next = `\`variance ask uses --name ${asked}\` lists the importers, and \`variance ask symbol --name ${asked}\` prints the signature and documentation.`;
  return { names: told.map(({ name }) => name), note: `${lines.join('\n')}\n${from}${rest}${next}` };
}

/** Why a name gets no line: which declaration is meant is not known, the lines printed already show every use, or the word there is another. */
function whyUntold({ readings, declared, used }: KnownName): Why | undefined {
  if (declared.length !== 1) return 'not one declaration';
  if (used === undefined) return 'not exported';
  if (used.files.every((file) => file === declared[0]?.path)) return 'used in one file';
  const files = [...used.files, ...declared.map(({ path }) => path)];
  const holding = readings.filter((places) => files.some((file) => places.some((place) => under(file, place))));
  if (holding.length === readings.length) return undefined;
  return holding.length === 0 ? 'not of a file searched' : 'either of two folders';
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
