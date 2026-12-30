// compass: variance-authority.reach
/**
 * The note a reader gives when this checkout's own record won, and the two
 * answers it owes: in git terms, the milestone the record stands on and how
 * far HEAD has moved from it; in record terms, which tests this checkout ran
 * itself, over which state. Every other test is read from the milestone.
 *
 * The record's ledger (`own-layer.ts` in sense) holds both. A record with
 * no ledger holds neither: its first run was laid on no base, or before
 * checkouts kept one. The note then says only whose record it is. When it
 * says it holds part of the suite (`CommitRuns.part`), a file it never loaded
 * is asked of the mainline's instead (`covering-beside.ts`), and
 * {@link besideRead} says so.
 */

import type { OwnLayer, OwnState } from '@variance-authority/sense/record-location';
import type { Repin, RepinRefusal } from '@variance-authority/sense/job-record';
import { ask, countPast } from '../clone-cut.js';
import type { MainlineRecord } from './mainline-base.js';

/** Test files a state lists by name; past it, a count. */
const LISTED = 20;

export async function checkoutRead(
  suite: string,
  cwd: string,
  base: { readonly layer?: OwnLayer; readonly repin?: Repin },
): Promise<string> {
  const { layer, repin } = base;
  const head = `record of "${suite}": read from this checkout's own`;
  if (layer === undefined) {
    return `${head}, which keeps no ledger: its first run was laid on no base, or before checkouts kept one, ` +
      'so which of its tests ran here is not known';
  }
  const pinned = layer.pinned;
  const tests = layer.ran.flatMap((state) => state.files).length;
  // One process for the whole ledger, so a repaint costs the same however much this checkout ran.
  const elsewhere = tests === 0 ? undefined : offBranch(cwd, layer.ran.map((state) => state.commit));
  const over = pinned === undefined
    ? "over the primary checkout's record, which is no mainline record"
    : `over mainline ${pinned.mainline} at ${short(pinned.commit)}, ${await since(cwd, pinned.commit)}`;
  const moved = repin === undefined ? '' : repin.repinned
    ? `; moved from ${short(repin.from)}${repin.dropped.length === 0 ? '' : `, and ${String(repin.dropped.length)} test file(s) that ran over older code than it are read from it now`}`
    : refused(repin.why);
  // Cases landed without coverage are this checkout's, under rows that are not.
  const cased = new Set((layer.cased ?? []).flatMap((state) => state.files)).size;
  const casedRead = cased === 0 ? '' : `; the cases of ${String(cased)} test file(s) ran here without coverage, under the mainline's rows`;
  if (elsewhere === undefined) return `${head}, ${over}${moved}${cased === 0 ? '; this checkout has run no test of it itself' : casedRead}`;
  const offHead = await elsewhere;
  return `${head}, ${over}${moved}; ${String(tests)} test file(s) ran here, every other is the mainline's: ` +
    statesRead(layer.ran, offHead) + casedRead;
}

/** The note for a file asked of the mainline record `beside`, because this checkout's own holds part of the suite and nothing of the file. */
export function besideRead(suite: string, beside: Pick<MainlineRecord, 'mainline' | 'commit'>): string {
  return `record of "${suite}": read from mainline ${beside.mainline} at ${short(beside.commit)}, because this checkout's own ` +
    'holds part of the suite and no test it ran loaded the file; the test files it ran here, and those no longer on disk, are not read from it';
}

/**
 * The latest state by name, and the earlier ones as one count: a ledger gains
 * a state each time a run lands over another commit or tree, so the note stays
 * one bounded line however long this checkout has run.
 */
function statesRead(ran: readonly OwnState[], offHead: ReadonlySet<string>): string {
  const latest = ran.at(-1)!;
  const earlier = ran.slice(0, -1);
  if (earlier.length === 0) return stateRead(latest, offHead);
  const files = new Set(earlier.flatMap((state) => state.files)).size;
  const away = earlier.filter((state) => offHead.has(state.commit)).length;
  return `${stateRead(latest, offHead)}; and ${String(files)} test file(s) over ${String(earlier.length)} earlier state(s)` +
    (away === 0 ? '' : `, ${String(away)} of them not on this branch`);
}

function stateRead(state: OwnState, offHead: ReadonlySet<string>): string {
  const files = state.files.length <= LISTED ? state.files.join(', ') : `${String(state.files.length)} test files`;
  // The tree only names the state: its objects are let go once written, so git cannot open the id.
  const edits = state.tree === undefined ? '' : ' with uncommitted edits';
  return `${files} at ${short(state.commit)}${edits}${offHead.has(state.commit) ? ', not on this branch' : ''}`;
}

function refused(why: RepinRefusal): string {
  switch (why) {
    case 'not-ancestor': return "; the mainline's newest record is not kept as the base, because HEAD does not contain its commit";
    case 'behind': return "; the mainline's newest record is not kept as the base, because it does not descend from this one";
    case 'unknown': return "; the mainline's newest record is not kept as the base, because git cannot place it in this clone";
    case 'busy': return "; the mainline's newest record is not kept as the base yet: another process holds this record";
    case 'unreadable': return "; the mainline's newest record is not kept as the base: it or this record does not read";
    case 'other-mainline': return "; the mainline's newest record is of another mainline than this one, and is not kept as the base";
    case 'current':
    case 'unpinned': return '';
  }
}

/** How far HEAD is from `commit`, as a reader would say it. */
async function since(cwd: string, commit: string): Promise<string> {
  const count = await countPast(cwd, commit, 'HEAD');
  return count === undefined ? 'at a distance this clone cannot count' : `${String(count)} commit(s) before HEAD`;
}

/** Which of `commits` HEAD does not contain. A commit this clone does not hold is not among them: nothing says where it is. */
async function offBranch(cwd: string, commits: readonly string[]): Promise<ReadonlySet<string>> {
  const { code, out } = await ask(cwd, ['rev-list', '--ignore-missing', '--stdin', '^HEAD'], `${[...new Set(commits)].join('\n')}\n`);
  return new Set(code === 0 ? out.split('\n') : []);
}

function short(commit: string): string {
  return commit.slice(0, 12);
}
