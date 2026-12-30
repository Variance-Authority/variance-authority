/** `variance daemon`, wired: the watcher, git and the update around the three states in `daemon.ts`. */

// compass: variance-authority.reach.source-index

import type { ChildProcess, SpawnOptions } from 'node:child_process';
import { stageableChanges, stageableChangesAmong } from '@variance-authority/sense/checkout';
import { daemonPlaces, indexReads, sourceIndexPath, type Question } from '@variance-authority/sense/source-index';
import { EXIT_CLEAN, EXIT_OPERATOR, type ExitCode } from '../exit.js';
import { machine, moves, tracking, type Step } from './daemon.js';
import { claim, giveList, letGo, sayFailed } from './daemon-files.js';
import { hearGit, hearTree, unheard, withRules, type Watcher } from './daemon-watch.js';

/** Events are looked at together this often. */
const BATCH = 100;

/** Start this program again with `argv`. Only the program can hand this over, because only it knows what to run. */
export type Launch = (argv: readonly string[], options: SpawnOptions) => ChildProcess;

export async function runDaemon(root: string, launch: Launch, streams: { readonly out: (text: string) => void; readonly err: (text: string) => void }): Promise<ExitCode> {
  const index = sourceIndexPath(root);
  const claimed = claim(index, root);
  if (claimed === undefined) {
    streams.err(`A daemon already keeps the index of this checkout: ${daemonPlaces(index).hold}\n`);
    return EXIT_OPERATOR;
  }
  const seen = moves();
  const git = await hearGit(root);
  let child: ChildProcess | undefined;
  let stopping = false;
  let updates = 0;
  const tracked = tracking();
  const silent = unheard(root);

  const update = async (): Promise<boolean> => {
    const started = Date.now();
    const again = tracked.begins();
    const { code, said } = await indexed(root, tracked.update(), again, launch, (spawned) => { child = spawned; });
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
    if (next === 'update') void update().then((updated) => take(states.ended(updated, Date.now())));
    else rest = setTimeout(() => take(states.rested(git.busy(), Date.now())), next);
  };

  const look = async (question?: Question): Promise<void> => {
    // Compared at every look, so a question asked right after `git add` or a switch finds it whatever was heard.
    await git.compared(seen.heard);
    const followUps = question !== undefined && tracked.asked(question);
    const read = async (told: readonly string[] | undefined, again: boolean) => {
      // What a folder of a repository imports from beside it is not in what git says of the folder, so nobody is given a list.
      const { names, paths, sweep } = git.partial ? { names: undefined, paths: told, sweep: false } : tracked.look(question, withRules(told), Date.now());
      const ask = async () => names === undefined ? undefined : names === null ? stageableChanges(root) : stageableChangesAmong(root, names);
      // All were stamped just now where nobody can say what moved, and where this reads again.
      const { changes, moved, found } = await (sweep && !again && paths !== undefined ? silent.sweep(paths, tracked.known(), ask) : silent.read(paths, ask));
      return { paths, moved, found, list: tracked.checked(changes, names, Date.now()) };
    };
    // What is heard from here on moved after the question, and is for the next look.
    const first = await read(seen.since(), false);
    tracked.unheard(first.paths && first.moved, first.found);
    // Git may have read a file before it was found moved, so it reads that one again.
    const last = first.found?.length === 0 ? first : await read(first.found, true);
    const { list } = last;
    const paths = last === first ? first.paths : first.paths && last.paths && [...first.paths, ...last.paths];
    // Told before the index is looked at: what an update does moves nothing that git read.
    if (question?.kind === 'selection' && !stopping) {
      if (list === undefined) letGo(index, question);
      else giveList(index, question, list);
    }
    if (followUps || await indexReads(root, index, paths)) take(states.changed(Date.now()));
  };
  // One look at a time and in order, so a question is asked after the edits made before it.
  let looks = Promise.resolve();
  let soon: NodeJS.Timeout | undefined;
  const lookNow = (question?: Question): void => {
    clearTimeout(soon);
    soon = undefined;
    looks = looks.then(() => look(question)).then(() => {
      if (question !== undefined && question.kind !== 'selection' && !stopping) take(states.asked(question, Date.now()));
    });
  };
  const tell = (paths: readonly string[] | undefined): void => {
    seen.heard(paths);
    soon ??= setTimeout(() => lookNow(), BATCH);
  };

  let tree: Watcher;
  try {
    tree = await hearTree(root, index, git, { moved: tell, asked: lookNow }, (line) => streams.err(`${line}\n`));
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
    lookNow();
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

/** Update the source index and, for ordinary questions, the follow-ups too. With `again`, git lists every file, not only what Watchman says moved. */
function indexed(root: string, mode: string, again: boolean, launch: Launch, started: (child: ChildProcess) => void): Promise<{ readonly code: number; readonly said: string }> {
  return new Promise((resolve) => {
    let said = '';
    const child = launch(['index', mode], { cwd: root, stdio: ['ignore', 'pipe', 'pipe'], env: again ? { ...process.env, VARIANCE_AUTHORITY_LIST_AGAIN: '1' } : process.env });
    started(child);
    // Which of the two carries the reason depends on what failed.
    for (const stream of [child.stdout, child.stderr]) stream?.setEncoding('utf8').on('data', (text: string) => { said += text; });
    child.once('error', (error) => resolve({ code: 1, said: `${error.message}\n` }));
    child.once('close', (code) => resolve({ code: code ?? 1, said }));
  });
}
