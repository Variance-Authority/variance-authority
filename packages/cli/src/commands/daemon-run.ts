/** `variance daemon`, wired: the watcher, git and the update around the three states in `daemon.ts`. */

// compass: variance-authority.reach.source-index

import type { ChildProcess, SpawnOptions } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { daemonPlaces, gitState, ignoresAll, lexiconMoved, sourceIndexPath } from '@variance-authority/sense/source-index';
import { EXIT_CLEAN, EXIT_OPERATOR, type ExitCode } from '../exit.js';
import { machine, sorted } from './daemon.js';
import { answer, claim } from './daemon-files.js';
import { hearTree, type Watcher } from './daemon-watch.js';

/** Events are looked at together this often. */
const BATCH = 100;
/** Git is asked about this many paths first, and about the rest only when it ignores all of them. */
const SLICE = 1_000;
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
  let git = await gitState(root);
  const gitDirectory = git?.directory;
  // An index of one folder holds what that folder imports from beside it, where no watch of the folder reaches.
  const partial = gitDirectory !== undefined && !existsSync(join(root, '.git'));
  let child: ChildProcess | undefined;
  let stopping = false;

  let moved = new Set<string>();
  // Nothing is known of the checkout yet.
  let unnamed = true;
  let updates = 0;

  const states = machine({
    gitBusy: () => gitDirectory !== undefined && GIT_LOCKS.some((lock) => existsSync(join(gitDirectory, lock))),
    update: async () => {
      const started = Date.now();
      const { code, said } = await indexed(root, launch, (spawned) => { child = spawned; });
      child = undefined;
      if (stopping) return false;
      updates += 1;
      streams.out(`update ${updates}: ${code === 0 ? 'done' : 'failed'} in ${Date.now() - started} ms\n`);
      if (code !== 0) streams.err(said);
      return code === 0;
    },
    answered: (question, updated) => answer(index, question, updated),
    now: Date.now,
    after: (ms, then) => {
      const timer = setTimeout(then, ms);
      return () => clearTimeout(timer);
    },
  });

  const own = `${relative(root, dirname(index)).split(sep).join('/')}/`;
  const look = async (): Promise<void> => {
    // Compared at every look, so a question asked right after `git add` or a switch finds it whatever was heard.
    if (gitDirectory !== undefined && git?.moved() !== false) {
      unnamed = true;
      // What moved since the comparison is in the update this look asks for.
      git = await gitState(root);
    }
    const { counts, askGit } = sorted(moved, own);
    let any = unnamed || counts;
    moved = new Set();
    unnamed = false;
    // Git lists every tracked file each time it is asked, so the rest are asked together once the first few are all ignored.
    for (const some of [askGit.slice(0, SLICE), askGit.slice(SLICE)]) any ||= some.length > 0 && !await ignoresAll(root, some);
    // A package may be linked from a folder git ignores, and the index holds what it declares.
    any ||= askGit.length > 0 && await lexiconMoved(root, index);
    if (any) states.changed();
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
    if (paths === undefined) unnamed = true;
    else for (const path of paths) moved.add(path);
    soon ??= setTimeout(() => lookNow(), BATCH);
  };

  let tree: Watcher;
  try {
    tree = await hearTree(root, index, { moved: tell, asked: (question) => { unnamed ||= partial; lookNow(() => states.asked(question)); } }, (line) => streams.err(`${line}\n`));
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
    if (git?.moved() === true) tell([]);
  }, 1_000);

  streams.out(`Keeping the index of ${root} current; ${tree.by === 'watchman' ? 'Watchman' : 'the operating system'} says what moved. Ctrl-C stops it.\n`);

  await new Promise<void>((resolve) => { stop = resolve; for (const signal of ['SIGINT', 'SIGTERM'] as const) process.once(signal, () => resolve()); });
  stopping = true;
  tree.close();
  clearTimeout(soon);
  clearInterval(beat);
  states.stop();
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
