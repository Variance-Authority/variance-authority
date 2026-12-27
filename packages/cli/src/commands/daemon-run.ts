/** `variance daemon`, wired: the watcher, git and the update around the three states in `daemon.ts`. */

// compass: variance-authority.reach.source-index

import { spawnSync, type ChildProcess, type SpawnOptions } from 'node:child_process';
import { existsSync, statSync, watch, writeFileSync, type FSWatcher } from 'node:fs';
import { basename, dirname, join, relative, sep } from 'node:path';
import { askedPath, daemonPath, ignoresAll, sourceIndexPath } from '@variance-authority/sense/source-index';
import { EXIT_CLEAN, EXIT_OPERATOR, type ExitCode } from '../exit.js';
import { answer, claim, keep, machine, questionsAt, release } from './daemon.js';
import { watchFiles, watchTree, type Watcher } from './daemon-watch.js';

/** Events are looked at together this often. */
const BATCH = 100;
/** Past this many paths in a second, the system may be dropping events. */
const FLOOD = 1_000;
/** The file the daemon writes to learn whether it still hears. */
const EAR = 'ear';
/** Git holds one of these while it rewrites the checkout. */
const GIT_LOCKS = ['index.lock', 'HEAD.lock', 'packed-refs.lock'];

/** Start this program again with `argv`. Only the program can hand this over, because only it knows what to run. */
export type Launch = (argv: readonly string[], options: SpawnOptions) => ChildProcess;

export async function runDaemon(root: string, launch: Launch, streams: { readonly out: (text: string) => void; readonly err: (text: string) => void }): Promise<ExitCode> {
  const index = sourceIndexPath(root);
  if (!claim(index)) {
    streams.err(`A daemon already keeps the index of this checkout: ${daemonPath(index)}\n`);
    return EXIT_OPERATOR;
  }
  const gitDirectory = gitDirectoryOf(root);
  let child: ChildProcess | undefined;
  let stopping = false;

  let moved = new Set<string>();
  let unnamed = false;
  let updates = 0;

  const states = machine({
    gitBusy: () => gitDirectory !== undefined && GIT_LOCKS.some((lock) => existsSync(join(gitDirectory, lock))),
    update: async () => {
      const started = Date.now();
      const { code, said } = await indexed(root, launch, (spawned) => { child = spawned; });
      child = undefined;
      if (stopping) return false;
      updates += 1;
      streams.out(`update ${updates}: ${code === 0 ? 'done' : `failed with exit ${code}`} in ${Date.now() - started} ms\n`);
      if (code !== 0) streams.err(said);
      return code === 0;
    },
    answered: (question, updated) => answer(index, question, updated),
  });

  const own = relative(root, dirname(index)).split(sep).join('/');
  let gitState = '';
  const look = async (): Promise<void> => {
    // Compared at every look, so a question asked right after `git add` or a switch finds it whatever was heard.
    const state = gitDirectory === undefined ? '' : gitStateOf(gitDirectory);
    if (state !== gitState) unnamed = true;
    gitState = state;
    const paths = [...moved].filter((path) => !path.startsWith(`${own}/`) && !/(?:^|\/)(?:\.git|node_modules)(?:\/|$)/u.test(path));
    let any = unnamed;
    moved = new Set();
    unnamed = false;
    for (let at = 0; !any && at < paths.length; at += FLOOD) any = !await ignoresAll(root, paths.slice(at, at + FLOOD));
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

  // `fs.watch` on macOS drops events after a flood and never says so: a file
  // written after 20,000 deletions was not heard for 15 s. So a flood leaves the
  // checkout dirty until the daemon hears a file it wrote itself.
  let burst = 0;
  let deaf = false;
  const ear = `${own}/${basename(askedPath(index))}/`;
  const tell = (paths: readonly string[] | undefined): void => {
    burst += paths?.length ?? 1;
    if (burst > FLOOD && tree?.by === 'fs.watch') deaf = true;
    if (paths === undefined) unnamed = true;
    else for (const path of paths) {
      if (!path.startsWith(ear)) moved.add(path);
      else if (path.endsWith('.ask')) hear(path.slice(ear.length));
      else if (deaf && path.endsWith(EAR)) { deaf = false; unnamed = true; }
    }
    soon ??= setTimeout(() => lookNow(), BATCH);
  };
  const heard = new Set<string>();
  const hear = (question: string): void => {
    if (heard.has(question)) return;
    heard.add(question);
    void tree?.settled().then(() => {
      if (deaf) unnamed = true;
      lookNow(() => states.asked(question));
    });
  };

  let tree: Watcher | undefined;
  // Watchman may be told to ignore the cache, so its questions are heard here and `settled` puts the edits first.
  let asked: FSWatcher | undefined;
  const hearAsked = (): void => {
    asked?.close();
    asked = tree?.by === 'watchman' ? watch(askedPath(index), (_, name) => { if (name?.endsWith('.ask') === true) hear(name); }) : undefined;
  };
  tree = await watchTree(root, index, tell, () => {
    if (stopping) return;
    streams.err('Watchman is gone; the operating system says what moved from here on\n');
    tree = watchFiles(root, tell);
    hearAsked();
    tell(undefined);
  });
  // `git add` and a switch may write no file, and still move what is in the index.
  const git = gitDirectory === undefined ? undefined : watch(gitDirectory, (_, name) => { if (name === 'HEAD' || name === 'index') tell([]); });
  hearAsked();
  let unheard = new Set<string>();
  let stop = (): void => undefined;
  const beat = setInterval(() => {
    burst = 0;
    const kept = keep(index);
    if (kept === false) {
      streams.err('Another daemon keeps this checkout now; this one stops\n');
      return stop();
    }
    if (kept === 'again') { hearAsked(); tell(undefined); }
    const now = new Set(questionsAt(index));
    for (const question of heard) if (!now.has(question)) heard.delete(question);
    // A question that was there a second ago and was never heard: events were lost, and edits with them.
    for (const question of now) if (unheard.has(question) && !heard.has(question)) { unnamed = true; hear(question); }
    unheard = now;
    if (deaf) { writeFileSync(join(askedPath(index), EAR), ''); states.changed(); }
  }, 1_000);

  streams.out(`Keeping the index of ${root} current; ${tree.by === 'watchman' ? 'Watchman' : 'the operating system'} says what moved. Ctrl-C stops it.\n`);
  states.changed();

  await new Promise<void>((resolve) => { stop = resolve; for (const signal of ['SIGINT', 'SIGTERM'] as const) process.once(signal, () => resolve()); });
  stopping = true;
  tree.close();
  git?.close();
  asked?.close();
  clearTimeout(soon);
  clearInterval(beat);
  states.stop();
  child?.kill();
  release(index);
  return EXIT_CLEAN;
}

/** `variance index --wait` as a process of its own. */
function indexed(root: string, launch: Launch, started: (child: ChildProcess) => void): Promise<{ readonly code: number; readonly said: string }> {
  return new Promise((resolve) => {
    let said = '';
    const child = launch(['index', '--wait'], { cwd: root, stdio: ['ignore', 'ignore', 'pipe'] });
    started(child);
    child.stderr?.setEncoding('utf8').on('data', (text: string) => { said += text; });
    child.once('error', (error) => resolve({ code: 1, said: `${error.message}\n` }));
    child.once('close', (code) => resolve({ code: code ?? 1, said }));
  });
}

/** Git's index and what is checked out, as one text: git replaces either file when it writes it. */
function gitStateOf(directory: string): string {
  return ['HEAD', 'index'].map((name) => {
    const file = statSync(join(directory, name), { bigint: true, throwIfNoEntry: false });
    return `${file?.ino} ${file?.mtimeNs} ${file?.size}`;
  }).join('\n');
}

function gitDirectoryOf(root: string): string | undefined {
  const git = spawnSync('git', ['rev-parse', '--absolute-git-dir'], { cwd: root, encoding: 'utf8' });
  return git.status === 0 ? git.stdout.trim() : undefined;
}
