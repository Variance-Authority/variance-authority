/** `variance daemon`, wired: the watcher, git and the update around the three states in `daemon.ts`. */

// compass: variance-authority.reach.source-index

import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { existsSync, watch, writeFileSync } from 'node:fs';
import { basename, dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { askedPath, daemonPath, sourceIndexPath } from '@variance-authority/sense/source-index';
import { EXIT_CLEAN, EXIT_OPERATOR, type ExitCode } from '../exit.js';
import { answer, beat, claim, machine, questionsAt } from './daemon.js';
import { watchTree, type Watcher } from './daemon-watch.js';

/** Events are looked at together this often. */
const BATCH = 100;
/** Past this many paths in a second, the system may be dropping events. */
const FLOOD = 1_000;
/** The file the daemon writes to learn whether it still hears. */
const EAR = 'ear';
/** Git holds one of these while it rewrites the checkout. */
const GIT_LOCKS = ['index.lock', 'HEAD.lock', 'packed-refs.lock'];

export async function runDaemon(root: string, streams: { readonly out: (text: string) => void; readonly err: (text: string) => void }): Promise<ExitCode> {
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
      const { code, said } = await indexed(root, (spawned) => { child = spawned; });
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
  const look = async (): Promise<void> => {
    const paths = [...moved].filter((path) => !path.startsWith(`${own}/`) && !/(?:^|\/)(?:\.git|node_modules)(?:\/|$)/u.test(path));
    const any = unnamed;
    moved = new Set();
    unnamed = false;
    if (any || (paths.length > 0 && await someTracked(root, paths))) states.changed();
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
  tree = await watchTree(root, tell);
  // A commit or a switch that writes no file still moves what git compares with.
  const git = gitDirectory === undefined ? undefined : watch(gitDirectory, (_, name) => { if (name === 'HEAD') tell(undefined); });
  // Watchman may be told to ignore the cache, so its questions are heard here and `settled` puts the edits first.
  const asked = tree.by === 'watchman' ? watch(askedPath(index), (_, name) => { if (name?.endsWith('.ask') === true) hear(name); }) : undefined;
  let unheard = new Set<string>();
  const stopBeating = beat(index, () => {
    burst = 0;
    const now = new Set(questionsAt(index));
    for (const question of heard) if (!now.has(question)) heard.delete(question);
    // A question that was there a second ago and was never heard: events were lost, and edits with them.
    for (const question of now) if (unheard.has(question) && !heard.has(question)) { unnamed = true; hear(question); }
    unheard = now;
    if (deaf) { writeFileSync(join(askedPath(index), EAR), ''); states.changed(); }
  });

  streams.out(`Keeping the index of ${root} current; ${tree.by === 'watchman' ? 'Watchman' : 'the operating system'} says what moved. Ctrl-C stops it.\n`);
  states.changed();

  await new Promise<void>((resolve) => { for (const signal of ['SIGINT', 'SIGTERM'] as const) process.once(signal, () => resolve()); });
  stopping = true;
  tree.close();
  git?.close();
  asked?.close();
  clearTimeout(soon);
  child?.kill();
  stopBeating();
  // The timer of an update still to come would keep the process.
  states.stop();
  return EXIT_CLEAN;
}

/** `variance index --wait` as a process of its own: the program beside this file, or this file's own entry where there is none. */
function indexed(root: string, started: (child: ChildProcess) => void): Promise<{ readonly code: number; readonly said: string }> {
  const dist = dirname(dirname(fileURLToPath(import.meta.url)));
  const program = join(dist, process.platform === 'win32' ? 'variance.exe' : 'variance');
  const [command, before] = existsSync(program) ? [program, []] : [process.execPath, [...process.execArgv, join(dist, 'bin.js')]];
  return new Promise((resolve) => {
    let said = '';
    const child = spawn(command, [...before, 'index', '--wait'], { cwd: root, stdio: ['ignore', 'ignore', 'pipe'] });
    started(child);
    child.stderr.setEncoding('utf8').on('data', (text: string) => { said += text; });
    child.once('error', (error) => resolve({ code: 1, said: `${error.message}\n` }));
    child.once('close', (code) => resolve({ code: code ?? 1, said }));
  });
}

/**
 * Whether any of these is a path git does not ignore. A git that cannot say counts as yes.
 * `check-ignore` with the index compares every path with every tracked file, so it is asked without it.
 */
async function someTracked(root: string, paths: readonly string[]): Promise<boolean> {
  const ignored = await listed(root, ['check-ignore', '--no-index', '-z', '--stdin'], paths);
  if (ignored === undefined || ignored.length < paths.length) return true;
  // bound: the tracked files a rule of git would ignore, which git picks out itself.
  const tracked = await listed(root, ['ls-files', '-z', '--cached', '--ignored', '--exclude-standard'], []);
  const asked = new Set(paths);
  return tracked === undefined || tracked.some((path) => asked.has(path));
}

function listed(root: string, args: readonly string[], paths: readonly string[]): Promise<readonly string[] | undefined> {
  return new Promise((resolve) => {
    let said = '';
    const git = spawn('git', args, { cwd: root, stdio: ['pipe', 'pipe', 'ignore'] });
    git.once('error', () => resolve(undefined));
    git.stdin.on('error', () => undefined);
    git.stdout.setEncoding('utf8').on('data', (text: string) => { said += text; });
    git.once('close', (code) => resolve(code === 0 ? said.split('\0').slice(0, -1) : undefined));
    git.stdin.end(paths.map((path) => `${path}\0`).join(''));
  });
}

function gitDirectoryOf(root: string): string | undefined {
  const git = spawnSync('git', ['rev-parse', '--absolute-git-dir'], { cwd: root, encoding: 'utf8' });
  return git.status === 0 ? git.stdout.trim() : undefined;
}
