// compass: variance-authority.reach
/**
 * What a record cut under probes this build does not place still answers, and
 * the questions the difference leaves open.
 *
 * A record names the probe recipe that cut it. A recipe changes when the walk
 * that cuts a module into regions changes, and after that the same source can
 * be cut into other regions. The record still says which of its own regions
 * ran and which cases ran them, at its own commit, so every reader answers from
 * it as it would from any record. What it cannot say is whether a region this
 * build cuts and that recipe did not ran, so the reader names both recipes and
 * that question beside the answer.
 *
 * The identity is compared for equality and nothing else: a recipe this build
 * emits is current, and every other one, whatever it is called, is not. What
 * the difference leaves open is read from the record and the source, never
 * from the name: for one file, its regions in the record are counted against
 * the regions this build cuts in the text the record was made over.
 *
 * The note names no run: it is about which build cut the record, and the run
 * that closes a question an answer leaves open is the answer's gap, counted
 * (`evidence-gap.ts`). When this machine holds a mainline record cut under
 * this build's probes that is not the one read, the note says where it is;
 * otherwise it names the gap and stops.
 */

import { formatProbeNote, type ProbeCutGap } from '@variance-authority/sense/coverage';
import { INSTRUMENTATION_ID, instrumentModeOf } from '@variance-authority/sense/instrument';
import type { ExecutionBlock } from '@variance-authority/sense/execution';
import { selectedMainline } from './mainline-selected.js';
import { namedSuite } from './suite-record.js';

/** A record cut under probes this build does not place. */
export interface ProbesGap {
  /** The record read. */
  readonly record: string;
  /** The probes the record says cut it. */
  readonly recordedUnder: string;
  /** The probes this build places by default. */
  readonly places: string;
  /** A mainline record of the same suite on this machine, cut under this build's probes, which is not the one read. */
  readonly current?: { readonly commit: string; readonly coverage: string };
}

/**
 * The gap between the record at `record` and this build's probes, or
 * `undefined` when there is none: the record names a recipe this build emits,
 * or holds no coverage of ours to name one (an index a foreign tool wrote).
 */
export async function probesGap(record: string, root: string, suite?: string): Promise<ProbesGap | undefined> {
  const { askCoverageFile } = await import('@variance-authority/sense/coverage');
  const under = identityOf(askCoverageFile, record);
  if (under === undefined || instrumentModeOf(under) !== undefined) return undefined;
  const current = await currentProbeRecord(record, root, suite);
  return { record, recordedUnder: under, places: INSTRUMENTATION_ID, ...(current === undefined ? {} : { current }) };
}

/** A different record of this suite fetched with this build's probes. */
export async function currentProbeRecord(record: string, root: string, suite?: string): Promise<ProbesGap['current']> {
  const { askCoverageFile } = await import('@variance-authority/sense/coverage');
  const { lastFetchedMainline } = await import('@variance-authority/sense/mainline');
  let fetched: ReturnType<typeof lastFetchedMainline>;
  try {
    const { name, declared } = await namedSuite(root, suite);
    fetched = lastFetchedMainline(root, name, undefined, await selectedMainline(root, declared));
  } catch {
    fetched = undefined;
  }
  return fetched !== undefined && fetched.coverage !== record &&
      instrumentModeOf(identityOf(askCoverageFile, fetched.coverage) ?? '') !== undefined
    ? { commit: fetched.commit, coverage: fetched.coverage }
    : undefined;
}

/** The identity a coverage record names, or nothing for a file that is not one. */
function identityOf(ask: (file: string, question: (view: { readonly instrumentation: string }) => string) => string, file: string): string | undefined {
  try {
    return ask(file, (coverage) => coverage.instrumentation);
  } catch {
    return undefined;
  }
}

/**
 * How `file`'s regions in the record stand against the regions this build
 * cuts in the text at `commit`, the commit the record was made at.
 *
 * The text is cut as a run records it (`sourceCut`), so each region carries
 * the lines it spans. Regions are matched by what they are — kind, declaration
 * name and structural path — and by those lines, because a recipe can cut a
 * region of the same name over other lines, and then the record's lines are
 * not this build's. They are counted, because a name can repeat: two `map`
 * callbacks in one function are both `fn/map.arg0`. The walk is presence's,
 * the default, because a recipe this build does not emit does not say which
 * mode cut it, and the note says which walk it compared against.
 */
export async function cutGap(root: string, commit: string | undefined, file: string, blocks: readonly ExecutionBlock[]): Promise<ProbeCutGap> {
  if (commit === undefined) return { file, unread: 'the record names no commit, so the text it was made over is not known' };
  const { sourceCut } = await import('@variance-authority/sense/coverage');
  const { textAtRecording } = await import('@variance-authority/sense/change');
  let text: string | undefined;
  try {
    text = textAtRecording(root, [file])(file, commit);
  } catch (error) {
    return { file, unread: error instanceof Error ? error.message : String(error) };
  }
  if (text === undefined) return { file, unread: `git holds no text of it at ${commit}` };
  const cut = sourceCut(text, file, 'presence');
  if (cut === undefined) return { file, unread: `this build cannot parse it as it stood at ${commit}` };
  const recorded = counted(blocks);
  const placed = counted(cut.rows);
  const short = (from: Map<string, number>, against: Map<string, number>) =>
    [...from].flatMap(([key, count]) => Array.from({ length: Math.max(0, count - (against.get(key) ?? 0)) }, () => key));
  const unrecorded = short(placed, recorded);
  const uncut = short(recorded, placed);
  if (unrecorded.length === 0 && uncut.length === 0) return { file, same: blocks.length };
  return { file, unrecorded, uncut };
}

/** A region as the record and this build's cut both hold it. */
interface Cut {
  readonly kind: string;
  readonly name: string;
  readonly path: string;
  readonly source: boolean;
  readonly startLine?: number;
  readonly endLine?: number;
}

/** Each region said for a person, with the lines it spans when it has source of its own, counted. */
function counted(blocks: readonly Cut[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const block of blocks) {
    const lines = !block.source || block.startLine === undefined
      ? ''
      : block.endLine === undefined || block.endLine === block.startLine
        ? ` on line ${block.startLine}`
        : ` on lines ${block.startLine}-${block.endLine}`;
    const key = `${block.kind} \`${block.name}\`${block.path === '' || block.path === 'entry' ? '' : ` at ${block.path}`}${lines}`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return counts;
}

/**
 * The note a reader gives beside an answer read from a record with a probes
 * gap: both recipes, what the answer is, what is left open, and, for one file,
 * what the record and this build make of it. `reads` is the flag the reader
 * names a record by, when it has one.
 */
export function probesNote(gap: ProbesGap, cut?: ProbeCutGap, reads?: string): string {
  return `${formatProbeNote(gap.record, gap.recordedUnder, gap.current, cut, reads)}.`;
}
