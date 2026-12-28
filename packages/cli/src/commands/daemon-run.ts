/** `variance daemon`, wired: the watcher, git and the update around the three states in `daemon.ts`. */

// compass: variance-authority.reach.source-index

import type { ChildProcess, SpawnOptions } from 'node:child_process';
import { realpathSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { dirname, isAbsolute, join, relative, sep } from 'node:path';
import { workingTreeChanges } from '@variance-authority/sense/checkout';
import { daemonPlaces, indexReads, isWorktreeQuestion, sourceIndexPath, worktreeInputs } from '@variance-authority/sense/source-index';
import { EXIT_CLEAN, EXIT_OPERATOR, type ExitCode } from '../exit.js';
import { machine, moves, type Step } from './daemon.js';
import { answer, claim, worktreeAnswer } from './daemon-files.js';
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
  const worktrees = new Set<string>();
  const cacheFromRoot = relative(realpathSync(root), realpathSync(dirname(index)));
  const externalCache = cacheFromRoot === '..' || cacheFromRoot.startsWith(`..${sep}`) || isAbsolute(cacheFromRoot);
  const worktreeAbort = new AbortController();
  let readingWorktree = false;
  let gitView: Awaited<ReturnType<typeof worktreeInputs>>;

  const readWorktrees = async (): Promise<void> => {
    readingWorktree = true;
    try {
      while (worktrees.size > 0 && !stopping) {
        const batch = [...worktrees];
        worktrees.clear();
        // The mailbox event says when to ask Git. It vouches for no source paths.
        const before = gitView?.stable() === true ? gitView : await worktreeInputs(root);
        gitView = before;
        const signal = AbortSignal.any([worktreeAbort.signal, AbortSignal.timeout(1_500)]);
        const found = before === undefined ? undefined : await stagingPaths(root, index, signal, before.externalClean);
        const answer = found === undefined || !before?.stable()
          ? undefined : { marker: before.marker, paths: [...found.gone, ...found.changed] };
        if (!stopping) for (const question of batch) worktreeAnswer(index, question, answer);
      }
    } finally {
      readingWorktree = false;
    }
  };

  const asked = (question: string): void => {
    if (!isWorktreeQuestion(question)) {
      lookNow(() => { if (!stopping) take(states.asked(question, Date.now())); });
      return;
    }
    if (!externalCache || git.partial) { worktreeAnswer(index, question, undefined); return; }
    worktrees.add(question);
    if (!readingWorktree) void readWorktrees();
  };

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
    else rest = setTimeout(() => take(states.rested(git.busy(), Date.now())), next);
  };

  const look = async (): Promise<void> => {
    // Compared at every look, so a question asked right after `git add` or a switch finds it whatever was heard.
    await git.compared();
    if (await indexReads(root, index, seen.since())) take(states.changed(Date.now()));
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
    tree = await hearTree(root, index, git, { moved: tell, asked }, (line) => streams.err(`${line}\n`));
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
  worktreeAbort.abort();
  tree.close();
  clearTimeout(soon);
  clearInterval(beat);
  clearTimeout(rest);
  child?.kill();
  claimed.release();
  return EXIT_CLEAN;
}

/** When clean programs are configured, accept only a status that ran none. */
async function stagingPaths(root: string, index: string, signal: AbortSignal, externalClean: boolean) {
  if (!externalClean) return await workingTreeChanges(root, '', { signal });
  let directory: string | undefined;
  try {
    directory = await mkdtemp(join(dirname(index), '.worktree-status-'));
    return await workingTreeChanges(root, '', { signal, trace: join(directory, 'git.jsonl') });
  } catch {
    return undefined;
  } finally {
    if (directory !== undefined) await rm(directory, { recursive: true, force: true }).catch(() => undefined);
  }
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
