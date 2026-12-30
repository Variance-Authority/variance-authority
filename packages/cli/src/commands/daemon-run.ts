/** `variance daemon`, wired: the watcher, git and the update around the three states in `daemon.ts`. */

// compass: variance-authority.reach.source-index

import type { ChildProcess, SpawnOptions } from 'node:child_process';
import timers from 'node:timers/promises';
import { dirname } from 'node:path';
import { stageableChanges, stageableChangesAmong } from '@variance-authority/sense/checkout';
import { indexReads, sourceIndexPath, type Question } from '@variance-authority/sense/source-index';
import { messageOf } from '../config-values.js';
import { machine, moves, tracking, type Look, type Looked, type Step } from './daemon.js';
import { claim, giveList, letGo, sayFailed, type Claim } from './daemon-files.js';
import { hearGit, hearTree, unheard, withRules } from './daemon-watch.js';

/** Events are looked at together this often. */
const BATCH = 100;

/** Start this program again with `argv`. Only the program can hand this over, because only it knows what to run. */
export type Launch = (argv: readonly string[], options: SpawnOptions) => ChildProcess;

export interface DaemonStreams {
  readonly out: (text: string) => void;
  readonly err: (text: string) => void;
}

/**
 * Keep the checkout at `root` until `lifetime` ends or the checkout is gone, both `ended`. `busy`: another daemon
 * keeps it already. `displaced`: another took it over, or the daemon's files were deleted under it. What it cannot go
 * on after rejects, with the checkout let go.
 */
export function runDaemon(root: string, launch: Launch, streams: DaemonStreams, lifetime: AbortSignal): Promise<'ended' | 'busy' | 'displaced'> {
  const index = sourceIndexPath(root);
  return keep(root, index, claim(index, root), launch, streams, lifetime);
}

/**
 * Keep the checkout at `root` for as long as `connection` lasts, waiting while another daemon does. Why none keeps
 * it is said and never thrown, because the server the connection is for goes on answering without one.
 */
export async function keepCheckout(root: string, launch: Launch, streams: DaemonStreams, connection: AbortSignal): Promise<void> {
  try {
    const index = sourceIndexPath(root);
    const claimed = claim(index, root);
    while (!connection.aborted) {
      if (await keep(root, index, claimed, launch, streams, connection) === 'ended') return;
      // The system lets the claim go even when its holder is killed, and tells nobody. Waiting inside the lock call
      // instead could not be given up when the connection closes, so this asks again.
      await timers.setTimeout(1_000, undefined, { signal: connection }).catch(() => undefined);
    }
  } catch (error) {
    streams.err(`variance: no daemon keeps this checkout: ${messageOf(error)}\n`);
  }
}

async function keep(root: string, index: string, claimed: Claim, launch: Launch, streams: DaemonStreams, lifetime: AbortSignal): Promise<'ended' | 'busy' | 'displaced'> {
  const how = claimed.keep();
  if (how === 'gone') {
    streams.err(gone(root));
    return 'ended';
  }
  if (how !== 'again') return 'busy';
  try {
    return await keeping(root, index, claimed, launch, streams, lifetime);
  } catch (error) {
    if (claimed.whole()) throw error;
    streams.err(`The daemon's files beside ${index} were deleted; this daemon stops\n`);
    return 'displaced';
  } finally {
    claimed.release();
  }
}

const gone = (root: string): string => `The checkout at ${root} is gone; its daemon stops\n`;

async function keeping(root: string, index: string, claimed: Claim, launch: Launch, streams: DaemonStreams, lifetime: AbortSignal): Promise<'ended' | 'displaced'> {
  const seen = moves();
  const git = await hearGit(root);
  let stop!: (how: 'ended' | 'displaced') => void;
  let fail!: (error: unknown) => void;
  const stopped = new Promise<'ended' | 'displaced'>((resolve, reject) => { stop = resolve; fail = reject; });
  // A failure before the wait below is still thrown there.
  stopped.catch(() => undefined);
  let child: ChildProcess | undefined;
  let stopping = false;
  let updates = 0;
  const tracked = tracking();
  const silent = unheard(root);

  const update = async (): Promise<boolean> => {
    const started = Date.now();
    const again = tracked.begins();
    const { code, said } = await indexed(root, index, tracked.update(), again, launch, (spawned) => { child = spawned; });
    child = undefined;
    tracked.ends(again, code === 0);
    await git.compared(seen.heard);
    if (stopping) return false;
    updates += 1;
    streams.out(`update ${updates}: ${code === 0 ? 'done' : 'failed'} in ${Date.now() - started} ms\n`);
    if (code !== 0) streams.err(said);
    return code === 0;
  };
  const states = machine();
  let rest: NodeJS.Timeout | undefined;
  const take = ({ answer: done, next }: Step): void => {
    if (stopping) return;
    for (const question of done?.questions ?? []) {
      tracked.answered(question);
      (done!.updated ? letGo : sayFailed)(index, question);
    }
    if (next === undefined) return;
    clearTimeout(rest);
    if (next === 'update') void update().then((updated) => take(states.ended(updated, Date.now()))).catch(fail);
    else rest = setTimeout(() => take(states.rested(git.busy(), Date.now())), next);
  };

  const see = async (look: Look): Promise<Looked> => {
    const { names, paths, known } = look;
    const ask = async () => names === undefined ? undefined : names === null ? stageableChanges(root) : stageableChangesAmong(root, names);
    const saw = await (known === undefined ? silent.read(paths, ask) : silent.sweep(paths ?? [], known, ask));
    return tracked.checked(look, { ...saw, found: withRules(saw.found) }, Date.now());
  };
  const look = async (question?: Question): Promise<void> => {
    // Compared at every look, so a question asked right after `git add` or a switch finds it whatever was heard.
    await git.compared(seen.heard);
    // What is heard from here on moved after the question, and is for the next look.
    let looked = await see(tracked.look(question, withRules(seen.since()), git.partial, Date.now()));
    while (looked.again !== undefined) looked = await see(looked.again);
    if (stopping) return;
    for (const { question: asked, list } of looked.lists) giveList(index, asked, list);
    for (const asked of looked.without) letGo(index, asked);
    if (looked.followUps || await indexReads(root, index, looked.paths)) take(states.changed(Date.now()));
    for (const asked of looked.waits) take(states.asked(asked, Date.now()));
  };
  // One look at a time and in order, so a question is asked after the edits made before it.
  let looks = Promise.resolve();
  let soon: NodeJS.Timeout | undefined;
  const lookNow = (question?: Question): void => {
    clearTimeout(soon);
    soon = undefined;
    looks = looks.then(() => look(question)).catch(fail);
  };
  const tell = (paths: readonly string[] | undefined): void => {
    seen.heard(paths);
    soon ??= setTimeout(() => lookNow(), BATCH);
  };

  const tree = await hearTree(root, index, git, { moved: tell, asked: lookNow }, (line) => streams.err(`${line}\n`));
  lookNow();
  const check = (): void => {
    const kept = claimed.keep();
    if (kept === 'taken' || kept === 'gone') {
      streams.err(kept === 'gone' ? gone(root) : 'Another daemon keeps this checkout now; this one stops\n');
      return stop(kept === 'gone' ? 'ended' : 'displaced');
    }
    if (kept === 'away') return;
    tree.beat(kept === 'again');
    // `git add`, a switch or an exclude list may move what is in the index and write no file of the checkout.
    lookNow();
  };
  // Thrown from a timer it would end the process, and with it a server that answers without the daemon.
  const beat = setInterval(() => {
    try {
      check();
    } catch (error) {
      fail(error);
    }
  }, 1_000);

  streams.out(`Keeping the index of ${root} current; ${tree.by === 'watchman' ? 'Watchman' : 'the operating system'} says what moved. Ctrl-C stops it.\n`);

  const end = (): void => stop('ended');
  lifetime.addEventListener('abort', end, { once: true });
  if (lifetime.aborted) end();
  try {
    return await stopped;
  } finally {
    lifetime.removeEventListener('abort', end);
    stopping = true;
    tree.close();
    clearTimeout(soon);
    clearInterval(beat);
    clearTimeout(rest);
    child?.kill();
  }
}

/**
 * Update the source index and, for ordinary questions, the follow-ups too. With `again`, git lists every file, not only
 * what Watchman says moved.
 * The update is told the folder of `index`, which is the claim's to make and never its own.
 */
function indexed(root: string, index: string, mode: string, again: boolean, launch: Launch, started: (child: ChildProcess) => void): Promise<{ readonly code: number; readonly said: string }> {
  return new Promise((resolve) => {
    let said = '';
    const env = { ...process.env, VARIANCE_AUTHORITY_INDEX_FOLDER: dirname(index), ...(again ? { VARIANCE_AUTHORITY_LIST_AGAIN: '1' } : {}) };
    const child = launch(['index', mode], { cwd: root, stdio: ['ignore', 'pipe', 'pipe'], env });
    started(child);
    // Which of the two carries the reason depends on what failed.
    for (const stream of [child.stdout, child.stderr]) stream?.setEncoding('utf8').on('data', (text: string) => { said += text; });
    child.once('error', (error) => resolve({ code: 1, said: `${error.message}\n` }));
    child.once('close', (code) => resolve({ code: code ?? 1, said }));
  });
}
