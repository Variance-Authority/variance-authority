/**
 * `variance index`: the one step that writes the source index.
 *
 * Every other command that needs the file graph reads the generation this
 * publishes, so a pipeline pays for its diff here once rather than once per
 * reader. It absorbs what moved since the last publish as one appended layer
 * over the whole checkout; an index restored from a cache is the base it builds
 * on, a worktree with none builds on the primary checkout's, and anything else
 * missing costs a cold scan.
 *
 * Then come the follow-ups, each read from the index and paid for here once
 * rather than by every question: the code map, each suite's journeys, the
 * dependency lexicon and the value `variance ask` answers from. One line per
 * artifact on stdout, for the person reading a pipeline log, says what it holds
 * or why it is not.
 */

import {
  inIndexTurn,
  prepareCodeMap,
  prepareJourneys,
  readySourceIndex,
  sourceIndexPath,
  stepped,
  updateSourceIndex,
  type PreparedCodeMap,
  type Progress,
  type PreparedJourneys,
  type IndexTurnHolder,
  type SourceUpdate,
} from '@variance-authority/sense';
import { EXIT_CLEAN, EXIT_OPERATOR, OperatorError } from '../exit.js';
import { fetchFromMainline } from './source-index-share.js';
import { followUpsLogPath, heldBy, holdFollowUps, readiedFollowUps, releaseFollowUps, reserveFollowUps, waitingLine, type Apart, type Detach, type HandBack, type Running } from './index-follow-ups.js';

export interface IndexRequest {
  readonly cwd: string;
  /** Read each file's bytes from the working tree rather than Git's object store. */
  readonly noGit?: boolean;
  /**
   * Hand the follow-ups to a process of their own and return once the index is
   * written. Absent, they are made before this returns.
   */
  readonly detach?: Detach;
  /**
   * Without `detach`: make the follow-ups in a process of their own and return
   * once it has ended, with its lines and its failed walks; `--wait`, and CI.
   * Absent too, they are made in this process: a library caller.
   */
  readonly apart?: Apart;
  /** Told when another `index` holds the follow-ups or another checkout the repository's index turn, once for each wait. */
  readonly waiting?: (text: string) => void;
  /** Told each step as it starts and ends: the update's own, then each follow-up's, which run at once. */
  readonly progress?: Progress;
  /**
   * Told why, once per suite, when a walk could not be made: a fault, never the
   * absence of a recording. Detached follow-ups tell their own process's caller.
   */
  readonly failed?: (why: string) => void;
}

/**
 * Write the index, then the follow-ups. On a workstation they go to a process
 * of their own (`index-follow-ups.ts`), which every later command that reads them
 * waits on, and this returns once the index is written. In CI and under `--wait`
 * they go to the same process and this waits for it to end, so what they hold is
 * never added to what the walk still holds. A library caller, which has no
 * program to relaunch, and a run whose process could not be started have them
 * made in this process. A walk git could not make is told to `failed`.
 */
export async function indexOutput(request: IndexRequest): Promise<string> {
  const index = sourceIndexPath(request.cwd);
  const log = followUpsLogPath(index);
  const { detach, apart } = request;
  if (detach === undefined && apart === undefined) return inline(request);
  if (!(await reserveFollowUps(index, log, (lock) => request.waiting?.(waitingLine(lock))))) return inline(request);
  try {
    const alone: Alone = new Set();
    const update = await written(request, alone);
    const argv = ['index', '--follow-ups', ...(request.noGit ? ['--no-git'] : [])];
    if (detach !== undefined) {
      const pid = detach(argv, log);
      if (pid === undefined) return report(update, alone, await followUps(request, update, alone));
      holdFollowUps(index, { pid, log });
      return report(update, alone, [`follow-ups: nothing has failed; process ${pid} is still making the code map, the journeys, the dependency lexicon and the questions. The next variance command that reads them waits for it, and exits 2 with the reason if git could not read a walk. Its lines are written to ${log}`]);
    }
    const running = apart?.(argv, log);
    if (running === undefined) return report(update, alone, await followUps(request, update, alone));
    holdFollowUps(index, { pid: running.pid, log });
    return report(update, alone, await waitedOn(request, running, alone));
  } finally {
    // A no-op once the lock is handed on: it is then the process's to let go.
    releaseFollowUps(index, process.pid);
  }
}

/**
 * The follow-ups' lines once their process has ended, as it handed them back
 * over its own channel: a turn it went without is told once, with this run's,
 * and a walk it could not make is told to `failed`, because this run's exit
 * carries it. A process that ended before it handed them back, or ended other
 * than its failed walks say after it did, is a refusal. The lock is left as that
 * process left it, for every other reader: let go when the follow-ups are
 * whole, marked with why when a walk failed, and a gone process's otherwise, so
 * the next reader makes them.
 */
async function waitedOn(request: IndexRequest, { pid, ended }: Running, alone: Alone): Promise<readonly string[]> {
  const index = sourceIndexPath(request.cwd);
  const { handed, code, signal } = await ended;
  const how = signal === null ? `exit code ${String(code)}` : `signal ${signal}`;
  if (handed === undefined) {
    throw new OperatorError(`process ${pid}, making the follow-ups \`variance index\` waited on, ended with ${how} before it finished; what it wrote is in ${followUpsLogPath(index)}`);
  }
  // What it handed back is not how it ended: its last lines come after, and its
  // exit is the one its failed walks give, or it failed past them.
  if (signal !== null || code !== (handed.failed.length > 0 ? EXIT_OPERATOR : EXIT_CLEAN)) {
    throw new OperatorError(`process ${pid}, making the follow-ups \`variance index\` waited on, handed them back, then ended with ${how}; what it wrote is in ${followUpsLogPath(index)}`);
  }
  for (const line of handed.alone) alone.add(line);
  for (const why of handed.failed) request.failed?.(why);
  return handed.lines;
}

async function inline(request: IndexRequest): Promise<string> {
  const alone: Alone = new Set();
  const update = await written(request, alone);
  return report(update, alone, await followUps(request, update, alone));
}

/** The lines a run returns: the index's, why it ran without its turn when it did, then what came after. */
function report(update: SourceUpdate, alone: Alone, after: readonly string[]): string {
  return `${[describe(update), ...alone, ...after].join('\n')}\n`;
}

async function written(request: IndexRequest, alone: Alone): Promise<SourceUpdate> {
  const update = await turn(request, alone, () => updateSourceIndex(request.cwd, {
    ...(request.noGit ? { packs: false } : {}),
    ...(request.progress === undefined ? {} : { progress: request.progress }),
    fetch: fetchFromMainline,
  }));
  // A scan treats an unwritable cache as a cold next run. This step exists to
  // write it, so a refusal is the answer, and nothing after it has an index to read.
  if (update.refused !== undefined) {
    const reason = update.refused.startsWith(`${update.path}: `) ? update.refused.slice(update.path.length + 2) : update.refused;
    throw new OperatorError(`source index not written: ${reason}, at ${update.path}`);
  }
  return update;
}

/** Why a run went without its turn, one line per reason however many turns it asked for; empty while every turn was held. */
type Alone = Set<string>;

/**
 * `work` in the repository's index turn: an update and its follow-ups each use
 * every core, so another checkout's index waits for this one rather than
 * starving it. The turn is let go between the update and the follow-ups, so a
 * short update elsewhere is not queued behind a long map here. A refusal goes
 * to `alone`, for the run's report: it is a fact about the run, which every
 * caller gets back, and no caller is waiting for anything.
 */
function turn<T>(request: IndexRequest, alone: Alone, work: () => Promise<T>): Promise<T> {
  return inIndexTurn(
    request.cwd,
    work,
    (holder) => request.waiting?.(turnLine(holder)),
    (path, reason) => { alone.add(`no index turn at ${path}: ${reason}, so this index may run beside another of this repository`); },
  );
}

function turnLine({ pid, root }: IndexTurnHolder): string {
  return `waiting for process ${pid}, which is indexing ${root}: an index uses every core, so checkouts of one repository take turns\n`;
}

/**
 * What the process `index` hands its follow-ups to runs: the update again,
 * which finds the index it was handed and writes nothing, for the listing of
 * the checkout it carries; then the follow-ups, the lock marked once the index
 * is readied; then the lock is let go, or, when a walk git could not read,
 * marked with why, for the next command that reads the follow-ups to tell:
 * only a whole set of follow-ups is a release. Waited on, it then hands its
 * lines and those walks back to the run waiting on it too, which is the one
 * reader the lock is not for. A process that threw keeps the lock unmarked,
 * so the next command finds its holder gone and makes them itself.
 */
export async function followUpsOutput(request: Omit<IndexRequest, 'detach' | 'apart'> & { readonly handBack?: HandBack }): Promise<string> {
  const index = sourceIndexPath(request.cwd);
  const failed: string[] = [];
  const alone: Alone = new Set();
  const told = { ...request, failed: (why: string) => { failed.push(why); request.failed?.(why); } };
  const update = await written(told, alone);
  const lines = await followUps(told, update, alone, () => readiedFollowUps(index, process.pid));
  const held = heldBy(index);
  if (failed.length > 0 && held?.pid === process.pid) holdFollowUps(index, { ...held, failed });
  else releaseFollowUps(index, process.pid);
  if (request.handBack !== undefined) await request.handBack({ lines, alone: [...alone], failed });
  return report(update, alone, lines);
}

/** `readied` is told once the index is folded, before the map, the journeys, the lexicon and the questions. */
async function followUps(request: IndexRequest, update: SourceUpdate, alone: Alone, readied?: () => void): Promise<readonly string[]> {
  const { cwd, progress } = request;
  const noGit = request.noGit === true;
  return turn(request, alone, async () => {
    // Readied first, so everything below reads the base the next update keeps and
    // the update itself never folds one while somebody waits on it.
    await stepped(progress, 'readying the index for the follow-ups', () => readySourceIndex(update.path));
    readied?.();
    // The map, the journeys, the lexicon and the published value each read the index
    // the update wrote and nothing another writes, so they are made at once.
    const [map, walks, names, questions] = await Promise.all([
      stepped(progress, 'writing the code map', () => codeMap(cwd, update)),
      stepped(progress, 'writing the journeys', () => journeys(cwd, update, request.failed)),
      stepped(progress, 'writing the dependency lexicon', () => lexicon(cwd)),
      stepped(progress, 'writing the questions', () => answerable(cwd, update, noGit, progress)),
    ]);
    return [map, ...walks, names, questions];
  });
}

/**
 * The value `variance ask` answers from, the search beside it included: `search`
 * opens a published search at any age, so without it a fresh checkout would read
 * the whole checkout again on its first `search`.
 *
 * Publishing swallows a failed write, because a question it answered is still
 * answered. The step that exists to publish reads back a value it wrote, so a
 * cache it could not write is a line in the log rather than a later refusal; a
 * value the publisher kept wrote nothing, and is printed as it says.
 */
async function answerable(root: string, { path: index, readStartedAt }: SourceUpdate, noGit: boolean, progress: Progress | undefined): Promise<string> {
  // Loaded here, by the follow-ups alone: the index a command waits on reads no help.
  const { publishedGeneration, publishWorkspaceFromIndex, workspaceSnapshotPath } = await import('@variance-authority/help');
  const at = workspaceSnapshotPath(index);
  try {
    // The index was written a moment ago, so the previous value is refreshed from it without
    // reading the chain into records; a changed surface reads the way a first publish does.
    const published = await publishWorkspaceFromIndex(root, {
      index,
      readStartedAt,
      ...(noGit ? { packs: false } : {}),
      ...(progress === undefined ? {} : { progress }),
    });
    if (published?.kept === true) return `questions: kept at ${published.generation}, because the index and the manifests are the ones it was published from`;
    if (published === undefined || await publishedGeneration(root, index) !== published.generation) {
      return `questions: not published: the value read back from ${at} is not the one this run wrote`;
    }
    return `questions: published at ${at}`;
  } catch (error) {
    return `questions: not published: ${error instanceof Error ? error.message : String(error)}`;
  }
}

/** The refresh's report, as `variance index` prints it. */
export type LexiconRefresh = Awaited<ReturnType<typeof import('@variance-authority/help').refreshDependencyLexicon>>;

/** The lexicon's line, saying what became of the catalogue as the refresh reports it. */
export function lexiconLine(one: LexiconRefresh): string {
  const { path, packages, entrypoints, reused, unavailable, appended, rebuilt, restamped, outcome } = one;
  if (outcome === 'unchanged') return `dependency lexicon: unchanged, nothing read: ${packages} workspace-dependency pairs, ${entrypoints} public entrypoints, ${unavailable} unavailable, at ${path}`;
  const read = !rebuilt && appended > 0 ? `${appended} changed source ${appended === 1 ? 'file' : 'files'} read: ` : '';
  const kept = outcome === 'kept' ? 'kept: ' : outcome === 'restamped' ? `kept, ${restamped} edited ${restamped === 1 ? 'manifest' : 'manifests'} stamped again: ` : '';
  return `dependency lexicon: ${read}${kept}${packages} workspace-dependency pairs, ${entrypoints} public entrypoints, ${reused} reused, ${unavailable} unavailable, at ${path}`;
}

async function lexicon(root: string): Promise<string> {
  const { refreshDependencyLexicon } = await import('@variance-authority/help');
  try {
    return lexiconLine(await refreshDependencyLexicon(root));
  } catch (error) {
    return `dependency lexicon: not prepared: ${error instanceof Error ? error.message : String(error)}`;
  }
}

/**
 * Journeys are walked after the index and the map, from each suite's latest
 * recording, so a walk that fails leaves both standing and says why. Walking is kept
 * when the recording, the index and the walk are the ones the kept journeys
 * were made from. They carry the update's listing of the
 * checkout rather than asking git again. `variance ask orient` reads them for the
 * calls into and out of a file.
 */
async function journeys(cwd: string, update: SourceUpdate, failed?: (why: string) => void): Promise<readonly string[]> {
  let prepared: readonly PreparedJourneys[];
  try {
    prepared = await prepareJourneys(cwd, update.path, update);
  } catch (error) {
    const why = error instanceof Error ? error.message : String(error);
    failed?.(why);
    return [`journeys: not prepared: ${why}`];
  }
  for (const one of prepared) if ('failed' in one) failed?.(one.failed);
  return prepared.map(journeysLine);
}

/** A share as a whole percent; a share that rounds to nothing but is not nothing is `<1%`. */
function percent(part: number, whole: number): string {
  const share = (part / whole) * 100;
  return part > 0 && share < 0.5 ? '<1%' : `${Math.round(share)}%`;
}

/** `n` and its unit, the unit in the singular for one. */
function count(n: number, unit: string): string {
  return `${n} ${n === 1 ? unit : `${unit}s`}`;
}

/** The line `variance index` prints for one suite's journeys, and why they were not prepared when they were not. */
export function journeysLine(one: PreparedJourneys): string {
  const named = one.suite === undefined ? 'journeys' : `journeys, suite ${one.suite}`;
  if ('unprepared' in one) return `${named}: not prepared: ${one.unprepared}`;
  if ('failed' in one) return `${named}: not prepared: ${one.failed}`;
  const { prepared } = one;
  const share = prepared.functionsEntered === 0 ? '' : ` (${percent(prepared.placed, prepared.functionsEntered)})`;
  const notes = [
    prepared.kept ? 'kept, because the recording, the index and the walk are the ones they were made from' : '',
    prepared.fellBack > 0 ? `${count(prepared.fellBack, 'import specifier')} the index did not resolve were resolved by the walk` : '',
  ].filter((note) => note !== '');
  // A function two cases entered is two entries: the share is over entries,
  // and the calls and flows are distinct over every case.
  return [
    `${named}: ${count(prepared.cases, 'case')} walked; a caller is placed for ${prepared.placed} of the ${prepared.functionsEntered} functions the cases entered, ` +
      `counted once per case that entered each${share}; ${count(prepared.calls, 'distinct call')}, ${count(prepared.flows, 'distinct package flow')}`,
    ...notes,
  ].join('; ');
}

/**
 * The map `variance ask orient` prints folds every record of the index. It is
 * prepared after the index is published, so a map that fails leaves
 * the index standing and says why. It carries the update's listing of the
 * checkout rather than asking git again.
 */
async function codeMap(cwd: string, update: SourceUpdate): Promise<string> {
  try {
    return mapped(await prepareCodeMap(cwd, update.path, update));
  } catch (error) {
    return `code map: not prepared: ${error instanceof Error ? error.message : String(error)}`;
  }
}

function mapped({ prepared }: PreparedCodeMap): string {
  if (prepared === undefined) return 'code map: not prepared: there is no source index';
  const notes = [
    prepared.walked ? 'git could not list the checkout, so its files are the ones the index holds and its manifests the ones found beside them' : '',
    prepared.unmarked ? 'git could not say which files are generated or vendored, so none were set aside' : '',
    prepared.relisted ? 'no scan\'s listing of the checkout was carried, so git listed it again for the map' : '',
    prepared.kept ? 'kept, because the index and the manifests are the ones it was folded from' : '',
  ].filter((note) => note !== '');
  const map = prepared.map;
  if (map === undefined || map === null) return [`code map: none, because ${prepared.unmade ?? 'there is no package to fold'}`, ...notes].join('; ');
  const unread = map.unread === 0 ? [] : [`${map.unread} files could not be read against their parse, so the names they take are not on it`];
  return [`code map: ${map.packages} packages in ${map.areas} areas, ${map.levels} deep, over ${map.layers} dependency layers`, ...unread, ...notes].join('; ');
}

function describe(update: SourceUpdate): string {
  const files = `${update.files} ${update.files === 1 ? 'file' : 'files'}`;
  const reread = `${update.reread} read again`;
  // An index started from another checkout's names it, and what it read beyond it.
  // An index fetched in place of another release's names whose it is.
  const from = update.fetched !== undefined ? ` from the one fetched, ${update.fetched}` : update.from === undefined ? '' : ` from the one at ${update.from}`;
  switch (update.was) {
    case 'missing': return from === '' ? `source index built: ${files}, at ${update.path}` : `source index built${from}: ${files}, ${reread}, at ${update.path}`;
    case 'damaged': return `source index repaired${from}: ${files}, ${reread}, at ${update.path}`;
    case 'other-version': return `source index rebuilt${from} over one written in format version ${String(update.written)}: ${files}, ${reread}, at ${update.path}`;
    case 'published': return `source index updated: ${files}, ${reread}, at ${update.path}`;
  }
}
