/** `variance daemon`, wired: the watcher, git and the update around the three states in `daemon.ts`. */

// compass: variance-authority.reach.source-index

import type { ChildProcess, SpawnOptions } from 'node:child_process';
import { existsSync, watch } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { daemonPlaces, filesState, gitInputs, ignoresAll, sourceIndexPath } from '@variance-authority/sense/source-index';
import { EXIT_CLEAN, EXIT_OPERATOR, type ExitCode } from '../exit.js';
import { machine } from './daemon.js';
import { answer, claim } from './daemon-files.js';
import { watchTree, type Watcher } from './daemon-watch.js';

/** Events are looked at together this often. */
const BATCH = 100;
/** Git is asked about this many paths at once, and no more once one of them counts. */
const SLICE = 1_000;
/** Git's own folder, compared by its files instead, and what tools keep among the installed packages. */
const NOT_READ = /(?:^|\/)(?:\.git|node_modules\/\.(?!pnpm\/)[^/]*)(?:\/|$)/u;
const INSTALLED = /(?:^|\/)node_modules\//u;
/** What git reads its rules from. One of these may ignore itself, and the files it lets go are in the index until an update. */
const RULES = /(?:^|\/)\.gitignore$/u;
/** What `variance index` prints when the answers to questions could not be written, which it does not call a failure. */
const UNPUBLISHED = /^questions: not published.*$/mu;
/** Git holds one of these while it rewrites the checkout. */
const GIT_LOCKS = ['index.lock', 'HEAD.lock', 'packed-refs.lock'];

/** Start this program again with `argv`. Only the program can hand this over, because only it knows what to run. */
export type Launch = (argv: readonly string[], options: SpawnOptions) => ChildProcess;

export async function runDaemon(root: string, launch: Launch, streams: { readonly out: (text: string) => void; readonly err: (text: string) => void }): Promise<ExitCode> {
  const index = sourceIndexPath(root);
  const claimed = claim(index, root);
  if (claimed === undefined) {
    streams.err(`A daemon already keeps the index of this checkout: ${daemonPlaces(index).heartbeat}\n`);
    return EXIT_OPERATOR;
  }
  const gitDirectory = (await gitInputs(root))?.directory;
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
  });

  const own = `${relative(root, dirname(index)).split(sep).join('/')}/`;
  let inputs: readonly string[] = [];
  let gitState = '';
  const look = async (): Promise<void> => {
    // Compared at every look, so a question asked right after `git add` or a switch finds it whatever was heard.
    if (gitDirectory !== undefined && (inputs.length === 0 || filesState(inputs) !== gitState)) {
      unnamed = true;
      inputs = (await gitInputs(root))?.files ?? [];
      // What moved since the comparison is in the update this look asks for.
      gitState = filesState(inputs);
    }
    const paths = [...moved].filter((path) => !path.startsWith(own) && !NOT_READ.test(path));
    // Git ignores the installed packages, and the index holds their declarations.
    let any = unnamed || paths.some((path) => INSTALLED.test(path) || RULES.test(path));
    moved = new Set();
    unnamed = false;
    for (let at = 0; !any && at < paths.length; at += SLICE) any = !await ignoresAll(root, paths.slice(at, at + SLICE));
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
    tree = await watchTree(root, index, { moved: tell, asked: (question) => { unnamed ||= partial; lookNow(() => states.asked(question)); } }, (line) => streams.err(`${line}\n`));
  } catch (error) {
    claimed.release();
    throw error;
  }
  // `git add` and a switch may write no file, and still move what is in the index.
  const git = gitDirectory === undefined ? undefined : watch(gitDirectory, (_, name) => { if (name === 'HEAD' || name === 'index') tell([]); });
  // The state is compared at every look, so a watch that broke costs an update nobody asked for, and no answer.
  git?.on('error', () => undefined);
  lookNow();
  let stop = (): void => undefined;
  const beat = setInterval(() => {
    const kept = claimed.keep();
    if (kept === 'taken' || kept === 'gone') {
      streams.err(kept === 'gone' ? `The checkout at ${root} is gone; its daemon stops\n` : 'Another daemon keeps this checkout now; this one stops\n');
      return stop();
    }
    tree.beat(kept === 'again');
  }, 1_000);

  streams.out(`Keeping the index of ${root} current; ${tree.by === 'watchman' ? 'Watchman' : 'the operating system'} says what moved. Ctrl-C stops it.\n`);

  await new Promise<void>((resolve) => { stop = resolve; for (const signal of ['SIGINT', 'SIGTERM'] as const) process.once(signal, () => resolve()); });
  stopping = true;
  tree.close();
  git?.close();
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
    let printed = '';
    const child = launch(['index', '--wait'], { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] });
    started(child);
    child.stdout?.setEncoding('utf8').on('data', (text: string) => { printed += text; });
    child.stderr?.setEncoding('utf8').on('data', (text: string) => { said += text; });
    child.once('error', (error) => resolve({ code: 1, said: `${error.message}\n` }));
    child.once('close', (code) => {
      const unpublished = UNPUBLISHED.exec(printed)?.[0];
      resolve(unpublished === undefined ? { code: code ?? 1, said } : { code: 1, said: `${said}${unpublished}\n` });
    });
  });
}
