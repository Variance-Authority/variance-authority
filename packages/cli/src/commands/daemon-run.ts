/** `variance daemon`, wired: the watcher, git and the update around the three states in `daemon.ts`. */

// compass: variance-authority.reach.source-index

import type { ChildProcess, SpawnOptions } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { daemonPlaces, ignoresAll, lexiconMoved, sourceIndexPath } from '@variance-authority/sense/source-index';
import { EXIT_CLEAN, EXIT_OPERATOR, type ExitCode } from '../exit.js';
import { machine, moves, type Step } from './daemon.js';
import { answer, claim } from './daemon-files.js';
import { hearGit, hearTree, indexReads, type Watcher } from './daemon-watch.js';

/** Events are looked at together this often. */
const BATCH = 100;
/** Git holds one of these while it rewrites the checkout. */
const GIT_LOCKS = ['index.lock', 'HEAD.lock', 'packed-refs.lock'];

/** Start this program again with `argv`. Only the program can hand this over, because only it knows what to run. */
export type Launch = (argv: readonly string[], options: SpawnOptions) => ChildProcess;

export async function runDaemon(root: string, launch: Launch, streams: { readonly out: (text: string) => void; readonly err: (text: string) => void }): Promise<ExitCode> {
  const index = sourceIndexPath(root);
  const claimed = claim(index, root);
  if (claimed === undefined) {
    streams.err(`A daemon already keeps the index of this checkout: ${daemonPlaces(index).hold}\n`);
    return EXIT_OPERATOR;
  }
  const git = await hearGit(root);
  const gitDirectory = git.directory;
  const partial = gitDirectory !== undefined && !existsSync(join(root, '.git'));
  let child: ChildProcess | undefined;
  let stopping = false;
  let updates = 0;

  const gitBusy = (): boolean => gitDirectory !== undefined && GIT_LOCKS.some((lock) => existsSync(join(gitDirectory, lock)));
  const update = async (): Promise<boolean> => {
    const started = Date.now();
    const { code, said } = await indexed(root, launch, (spawned) => { child = spawned; });
    child = undefined;
    if (stopping) return false;
    updates += 1;
    streams.out(`update ${updates}: ${code === 0 ? 'done' : 'failed'} in ${Date.now() - started} ms\n`);
    if (code !== 0) streams.err(said);
    return code === 0;
  };
  const states = machine();
  let rest: NodeJS.Timeout | undefined;
  const take = ({ answer: done, next }: Step): void => {
    if (done !== undefined) for (const question of done.questions) answer(index, question, done.updated);
    if (next === undefined || stopping) return;
    clearTimeout(rest);
    if (next === 'update') void update().then((updated) => take(states.ended(updated, Date.now())));
    else rest = setTimeout(() => take(states.rested(gitBusy(), Date.now())), next);
  };

  const own = `${relative(root, dirname(index)).split(sep).join('/')}/`;
  const seen = moves(partial);
  const look = async (): Promise<void> => {
    // Compared at every look, so a question asked right after `git add` or a switch finds it whatever was heard.
    const moved = await git.compared();
    const paths = seen.since();
    if (moved || await indexReads(paths, own, (some) => ignoresAll(root, some), () => lexiconMoved(root, index))) take(states.changed(Date.now()));
  };
  // One look at a time and in order, so a question is asked after the edits made before it.
  let looks = Promise.resolve();
  let soon: NodeJS.Timeout | undefined;
  const lookNow = (then?: () => void): void => {
    clearTimeout(soon);
    soon = undefined;
    looks = looks.then(look).then(then);
  };
  const tell = (paths: readonly string[] | undefined): void => {
    seen.heard(paths);
    soon ??= setTimeout(() => lookNow(), BATCH);
  };

  let tree: Watcher;
  try {
    tree = await hearTree(root, index, { moved: tell, asked: (question) => { seen.asked(); lookNow(() => { if (!stopping) take(states.asked(question, Date.now())); }); } }, (line) => streams.err(`${line}\n`));
  } catch (error) {
    claimed.release();
    throw error;
  }
  lookNow();
  let stop = (): void => undefined;
  const beat = setInterval(() => {
    const kept = claimed.keep();
    if (kept === 'taken' || kept === 'gone') {
      streams.err(kept === 'gone' ? `The checkout at ${root} is gone; its daemon stops\n` : 'Another daemon keeps this checkout now; this one stops\n');
      return stop();
    }
    tree.beat(kept === 'again');
    // `git add`, a switch or an exclude list may move what is in the index and write no file of the checkout.
    if (git.moved()) tell([]);
  }, 1_000);

  streams.out(`Keeping the index of ${root} current; ${tree.by === 'watchman' ? 'Watchman' : 'the operating system'} says what moved. Ctrl-C stops it.\n`);

  await new Promise<void>((resolve) => { stop = resolve; for (const signal of ['SIGINT', 'SIGTERM'] as const) process.once(signal, () => resolve()); });
  stopping = true;
  tree.close();
  clearTimeout(soon);
  clearInterval(beat);
  clearTimeout(rest);
  child?.kill();
  claimed.release();
  return EXIT_CLEAN;
}

/** `variance index --wait` as a process of its own. */
function indexed(root: string, launch: Launch, started: (child: ChildProcess) => void): Promise<{ readonly code: number; readonly said: string }> {
  return new Promise((resolve) => {
    let said = '';
    const child = launch(['index', '--wait'], { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] });
    started(child);
    // Which of the two carries the reason depends on what failed.
    for (const stream of [child.stdout, child.stderr]) stream?.setEncoding('utf8').on('data', (text: string) => { said += text; });
    child.once('error', (error) => resolve({ code: 1, said: `${error.message}\n` }));
    child.once('close', (code) => resolve({ code: code ?? 1, said }));
  });
}
