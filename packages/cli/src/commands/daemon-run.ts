/** `variance daemon`, wired: the watcher, git and the update around the three states in `daemon.ts`. */

// compass: variance-authority.reach.source-index

import type { ChildProcess, SpawnOptions } from 'node:child_process';
import { posix } from 'node:path';
import { workingTreeChanges } from '@variance-authority/sense/checkout';
import { daemonPlaces, indexReads, sourceIndexPath } from '@variance-authority/sense/source-index';
import { EXIT_CLEAN, EXIT_OPERATOR, type ExitCode } from '../exit.js';
import { machine, moves, type Step } from './daemon.js';
import { answer, claim } from './daemon-files.js';
import { hearGit, hearTree, type Watcher } from './daemon-watch.js';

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
  const git = await hearGit(root, seen.heard);
  let child: ChildProcess | undefined;
  let stopping = false;
  let updates = 0;
  // A test needs only the source graph. An ordinary question must also have the follow-ups.
  let selecting = false;
  let sourceOnly = false;
  const ordinary = new Set<string>();

  const update = async (): Promise<boolean> => {
    const started = Date.now();
    sourceOnly = selecting && ordinary.size === 0;
    const { code, said } = await indexed(root, sourceOnly, launch, (spawned) => { child = spawned; });
    child = undefined;
    if (stopping) return false;
    updates += 1;
    streams.out(`update ${updates}: ${code === 0 ? 'done' : 'failed'} in ${Date.now() - started} ms\n`);
    if (code !== 0) streams.err(said);
    return code === 0;
  };
  // A question owns the status taken at its barrier, even while the index is catching up.
  const replies = new Map<string, string>();
  let candidates: Set<string> | undefined;
  let reconciled = 0;
  const states = machine();
  let rest: NodeJS.Timeout | undefined;
  const take = ({ answer: done, next }: Step): void => {
    if (done !== undefined) for (const question of done.questions) {
      answer(index, question, done.updated, replies.get(question));
      replies.delete(question);
      ordinary.delete(question);
    }
    if (next === undefined || stopping) return;
    clearTimeout(rest);
    if (next === 'update') void update().then((updated) => take(states.ended(updated, Date.now())));
    else rest = setTimeout(() => take(states.rested(git.busy(), Date.now())), next);
  };

  const look = async (question?: string): Promise<void> => {
    // Compared at every look, so a question asked right after `git add` or a switch finds it whatever was heard.
    await git.compared();
    const paths = seen.since();
    const runner = question?.startsWith('changes-') === true;
    if (question !== undefined) selecting = runner;
    const followUps = question !== undefined && !runner && sourceOnly;
    if (question !== undefined && !runner) ordinary.add(question);

    const due = Date.now() - reconciled > 600_000;
    if (paths === undefined || due) candidates = undefined;
    else for (const path of paths) {
      if (path === '.git' || path.startsWith('.git/')) continue;
      // Ignore and attribute changes affect siblings below the rule, including untracked files.
      const scope = /(^|\/)\.git(ignore|attributes)$/.test(path) ? posix.dirname(path) : path;
      if (scope === '.') candidates = undefined;
      else candidates?.add(scope);
    }
    if (!git.partial && (runner || due || paths === undefined)) {
      const names = candidates && candidates.size <= 1_000 ? [...candidates] : null;
      const changes = await workingTreeChanges(root, '', names);
      candidates = changes && new Set([...changes.changed, ...changes.gone]);
      if (names === null) reconciled = Date.now();
      if (changes && runner) replies.set(question!, JSON.stringify(changes));
    }
    if (followUps || await indexReads(root, index, due && !git.partial ? undefined : paths)) take(states.changed(Date.now()));
  };
  // One look at a time and in order, so a question is asked after the edits made before it.
  let looks = Promise.resolve();
  let soon: NodeJS.Timeout | undefined;
  const lookNow = (question?: string): void => {
    clearTimeout(soon);
    soon = undefined;
    looks = looks.then(() => look(question)).then(() => {
      if (question !== undefined && !stopping) take(states.asked(question, Date.now()));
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

/** Update the source index and, for ordinary questions, the follow-ups too. */
function indexed(root: string, sourceOnly: boolean, launch: Launch, started: (child: ChildProcess) => void): Promise<{ readonly code: number; readonly said: string }> {
  return new Promise((resolve) => {
    let said = '';
    const child = launch(['index', sourceOnly ? '--fast-index' : '--wait'], { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] });
    started(child);
    // Which of the two carries the reason depends on what failed.
    for (const stream of [child.stdout, child.stderr]) stream?.setEncoding('utf8').on('data', (text: string) => { said += text; });
    child.once('error', (error) => resolve({ code: 1, said: `${error.message}\n` }));
    child.once('close', (code) => resolve({ code: code ?? 1, said }));
  });
}
