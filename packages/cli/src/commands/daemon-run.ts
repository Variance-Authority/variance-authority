/** `variance daemon`, wired: the watcher, git and the update around the three states in `daemon.ts`. */

// compass: variance-authority.reach.source-index

import type { ChildProcess, SpawnOptions } from 'node:child_process';
import { workingTreeChanges } from '@variance-authority/sense/checkout';
import { indexReads, sourceIndexPath } from '@variance-authority/sense/source-index';
import { asksForChanges, machine, moves, tracking, type Step } from './daemon.js';
import { answer, claim } from './daemon-files.js';
import { hearGit, hearTree, unheard, type Watcher } from './daemon-watch.js';

/** Events are looked at together this often. */
const BATCH = 100;

/** Start this program again with `argv`. Only the program can hand this over, because only it knows what to run. */
export type Launch = (argv: readonly string[], options: SpawnOptions) => ChildProcess;

/** Let the launcher tie its work to the process as well as its own lifetime. */
export function stopOnProcessSignal(lifetime: AbortController): { stop(): void; detach(): void } {
  const stop = (): void => lifetime.abort();
  const signals = ['SIGINT', 'SIGTERM'] as const;
  for (const name of signals) process.once(name, stop);
  return { stop, detach: () => { for (const name of signals) process.off(name, stop); } };
}

export async function runDaemon(root: string, launch: Launch, streams: { readonly out: (text: string) => void; readonly err: (text: string) => void }, signal: AbortSignal): Promise<'stopped' | 'busy' | 'displaced'> {
  if (signal.aborted) return 'stopped';
  const index = sourceIndexPath(root);
  const claimed = claim(index, root);
  if (claimed === undefined) return 'busy';
  const seen = moves();
  const git = await hearGit(root).catch((error: unknown) => {
    claimed.release();
    throw error;
  });
  let child: ChildProcess | undefined;
  let stopping = false;
  let updates = 0;
  const tracked = tracking(git.partial);
  const silent = unheard(root);
  const heard = (paths: readonly string[] | undefined): void => {
    seen.heard(paths);
    tracked.moved(paths);
  };

  const update = async (): Promise<boolean> => {
    const started = Date.now();
    const { code, said } = await indexed(root, tracked.update(), launch, (spawned) => { child = spawned; });
    child = undefined;
    await git.compared(heard);
    if (stopping) return false;
    updates += 1;
    streams.out(`update ${updates}: ${code === 0 ? 'done' : 'failed'} in ${Date.now() - started} ms\n`);
    if (code !== 0) streams.err(said);
    return code === 0;
  };
  const states = machine();
  let rest: NodeJS.Timeout | undefined;
  let updating: Promise<void> | undefined;
  const take = ({ answer: done, next }: Step): void => {
    if (stopping) return;
    if (done !== undefined) for (const question of done.questions) {
      answer(index, question, done.updated, tracked.answered(question));
    }
    if (next === undefined) return;
    clearTimeout(rest);
    if (next === 'update') updating = update().then((updated) => take(states.ended(updated, Date.now())));
    else rest = setTimeout(() => take(states.rested(git.busy(), Date.now())), next);
  };

  const look = async (question?: string): Promise<boolean> => {
    if (stopping) return false;
    // Compared at every look, so a question asked right after `git add` or a switch finds it whatever was heard.
    await git.compared(heard);
    const found = asksForChanges(question) && !git.partial ? await silent.found(tracked.known()) : [];
    if (found?.length !== 0) tracked.moved(found);
    // Nothing waits between these two: what is heard from here on is for the next look, and takes this answer back.
    const told = seen.since();
    const { names, reply, paths, followUps } = tracked.look(question, told && found && [...told, ...found], Date.now());
    const changes = await silent.before(paths, async () => names === undefined ? undefined : workingTreeChanges(root, '', names));
    const answered = tracked.checked(changes, names, Date.now(), reply);
    if (answered !== undefined && !stopping) take(answered);
    if (followUps || await indexReads(root, index, paths)) take(states.changed(Date.now()));
    return answered !== undefined;
  };
  // One look at a time and in order, so a question is asked after the edits made before it.
  let looks = Promise.resolve();
  let soon: NodeJS.Timeout | undefined;
  const lookNow = (question?: string): void => {
    clearTimeout(soon);
    soon = undefined;
    looks = looks.then(() => look(question)).then((answered) => {
      if (!answered && question !== undefined && !stopping) take(states.asked(question, Date.now()));
    });
  };
  const tell = (paths: readonly string[] | undefined): void => {
    if (stopping) return;
    heard(paths);
    soon ??= setTimeout(() => lookNow(), BATCH);
  };

  let tree: Watcher;
  try {
    tree = await hearTree(root, index, git, { moved: tell, woke: () => tracked.moved(undefined), asked: lookNow }, (line) => streams.err(`${line}\n`));
  } catch (error) {
    claimed.release();
    throw error;
  }
  lookNow();
  let stop = (): void => undefined;
  let displaced = false;
  const beat = setInterval(() => {
    const kept = claimed.keep();
    if (kept === 'taken' || kept === 'gone') {
      displaced = kept === 'taken';
      streams.err(kept === 'gone' ? `The checkout at ${root} is gone; its daemon stops\n` : 'Another daemon keeps this checkout now; this one stops\n');
      return stop();
    }
    tree.beat(kept === 'again');
    // `git add`, a switch or an exclude list may move what is in the index and write no file of the checkout.
    lookNow();
  }, 1_000);

  streams.out(`Keeping the index of ${root} current; ${tree.by === 'watchman' ? 'Watchman' : 'the operating system'} says what moved. Ctrl-C stops it.\n`);

  await new Promise<void>((resolve) => {
    stop = resolve;
    if (signal.aborted) stop();
    else signal.addEventListener('abort', stop, { once: true });
  });
  stopping = true;
  signal.removeEventListener('abort', stop);
  tree.close();
  clearTimeout(soon);
  clearInterval(beat);
  clearTimeout(rest);
  child?.kill();
  try {
    await updating;
  } finally {
    claimed.release();
  }
  return displaced ? 'displaced' : 'stopped';
}

/** Update the source index and, for ordinary questions, the follow-ups too. */
function indexed(root: string, mode: string, launch: Launch, started: (child: ChildProcess) => void): Promise<{ readonly code: number; readonly said: string }> {
  return new Promise((resolve) => {
    let said = '';
    const child = launch(['index', mode], { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] });
    started(child);
    // Which of the two carries the reason depends on what failed.
    for (const stream of [child.stdout, child.stderr]) stream?.setEncoding('utf8').on('data', (text: string) => { said += text; });
    child.once('error', (error) => resolve({ code: 1, said: `${error.message}\n` }));
    child.once('close', (code) => resolve({ code: code ?? 1, said }));
  });
}
