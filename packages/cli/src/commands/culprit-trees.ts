// compass: variance-authority.reach
/**
 * The trees `culprit` tries, and the runs of the test command on each.
 *
 * Every tree is a worktree of its own in the temporary directory, so the
 * caller's checkout is never touched; one is open at a time, since a tree with
 * its modules installed is large.
 */

import { execFileSync } from 'node:child_process';
import { existsSync, rmSync } from 'node:fs';
import { mkdtemp, realpath, rm } from 'node:fs/promises';
import { constants, tmpdir } from 'node:os';
import { join } from 'node:path';
import { started } from '@variance-authority/sense/test-selection';
import { FILES, type ParsedCulprit } from '../culprit-args.js';
import type { Tally } from '../culprit-search.js';
import { OperatorError } from '../exit.js';
import { gitIn, short } from '../merge-spelling.js';

/** Files tried before a tree is said to run no test. */
const CHECKS = 3;

/** The test of a command that names its own: every tree holds it, as every tree holds its root. */
export const WHOLE = '';

export interface Trees {
  /**
   * Runs `file` alone on the tree of `commit` until `runs` runs are tallied, or
   * one passed and one failed. Nothing runs where the tree lacks the file, and
   * the answer is undefined where `--setup` failed on the tree.
   */
  tally(commit: string, file: string, runs: number): Promise<Tally | undefined>;
  /** Runs `files` in one command on the tree of `commit` and answers whether it passed; undefined when the command line cannot hold them. */
  together(commit: string, files: readonly string[]): Promise<boolean | undefined>;
  /**
   * Whether the tree of `commit` can run tests: one of a few of `passed`, files
   * the red run passed, passes there. Undefined when the tree holds none of them.
   */
  runsTests(commit: string, passed: readonly string[]): Promise<boolean | undefined>;
  /** What ran so far; `checks` are the runs `runsTests` made. */
  ran(): { readonly files: number; readonly runs: number; readonly checks: number; readonly trees: number };
  close(): Promise<void>;
}

export async function openTrees(root: string, { run, setup }: Pick<ParsedCulprit, 'run' | 'setup'>, err: (text: string) => void): Promise<Trees> {
  const git = gitIn(root, {});
  // The temporary directory is a link on some systems, and a runner names files by their real path.
  const home = await realpath(await mkdtemp(join(tmpdir(), 'variance-culprit-')));
  const env = environment(join(home, 'cache'));
  const tallies = new Map<string, Tally>();
  const unready = new Set<string>();
  const [files, trees] = [new Set<string>(), new Set<string>()];
  const checked = new Map<string, boolean>();
  let runs = 0;
  let open: { readonly commit: string; readonly dir: string } | undefined;

  const closeTree = async (): Promise<void> => {
    if (open === undefined) return;
    const { dir } = open;
    open = undefined;
    await git(['worktree', 'remove', '--force', '--force', dir]);
  };
  const treeOf = async (commit: string): Promise<string | undefined> => {
    if (unready.has(commit)) return undefined;
    if (open?.commit === commit) return open.dir;
    await closeTree();
    const dir = join(home, short(commit));
    // Open before git writes it, so a signal meanwhile removes it too.
    open = { commit, dir };
    try {
      await git(['worktree', 'add', '--detach', '--quiet', dir, commit]);
    } catch (error) {
      open = undefined;
      throw error;
    }
    if (setup === undefined || (await started(setup, [], dir, env, { shell: true, toStderr: true })) === 0) return dir;
    err(`\`${setup}\` failed at ${short(commit)}, so nothing ran there.\n`);
    unready.add(commit);
    return undefined;
  };
  const passes = async (dir: string, commit: string, asked: readonly string[]): Promise<boolean> => {
    const [program, ...args] = run;
    const exit = await started(program, args.flatMap((arg) => (arg === FILES ? asked : [arg])), dir, env, { toStderr: true });
    if (exit === undefined) throw new OperatorError(`\`${program}\` could not be started: no such command`);
    trees.add(commit);
    return exit === 0;
  };
  const counted = async (dir: string, commit: string, asked: readonly string[]): Promise<boolean> => {
    const passed = await passes(dir, commit, asked);
    runs += 1;
    for (const file of asked) files.add(file);
    return passed;
  };
  // A signal ends the process before any `finally` runs.
  const stop = (signal: NodeJS.Signals): void => {
    deaf();
    try {
      rmSync(home, { recursive: true, force: true, maxRetries: 5 });
      if (open !== undefined) execFileSync('git', ['worktree', 'remove', '--force', '--force', open.dir], { cwd: root, stdio: 'ignore' });
    } finally {
      process.exit(128 + constants.signals[signal]);
    }
  };
  const signals = ['SIGINT', 'SIGTERM'] as const;
  const deaf = (): void => signals.forEach((signal) => process.off(signal, stop));
  for (const signal of signals) process.on(signal, stop);

  return {
    async tally(commit, file, wanted) {
      const key = `${commit} ${file}`;
      let tally = tallies.get(key) ?? { passed: 0, failed: 0 };
      const settled = () => tally.passed + tally.failed >= wanted || (tally.passed > 0 && tally.failed > 0);
      if (settled()) return tally;
      const dir = await treeOf(commit);
      if (dir === undefined) return undefined;
      if (!existsSync(join(dir, file))) return tally;
      while (!settled()) {
        tally = (await counted(dir, commit, [file])) ? { ...tally, passed: tally.passed + 1 } : { ...tally, failed: tally.failed + 1 };
        tallies.set(key, tally);
      }
      return tally;
    },
    async together(commit, asked) {
      const dir = await treeOf(commit);
      if (dir === undefined) return undefined;
      try {
        return await counted(dir, commit, asked);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'E2BIG') return undefined;
        throw error;
      }
    },
    async runsTests(commit, passed) {
      const dir = await treeOf(commit);
      if (dir === undefined) return undefined;
      const held = passed.filter((file) => existsSync(join(dir, file))).slice(0, CHECKS);
      for (const file of held) {
        const key = `${commit} ${file}`;
        if (!checked.has(key)) checked.set(key, await passes(dir, commit, [file]));
        if (checked.get(key) === true) return true;
      }
      return held.length === 0 ? undefined : false;
    },
    ran: () => ({ files: files.size, runs, checks: checked.size, trees: trees.size }),
    async close() {
      await closeTree();
      await rm(home, { recursive: true, force: true });
      deaf();
    },
  };
}

/**
 * The caller's environment with a record cache of its own and none of the other
 * settings: an inherited `VARIANCE_AUTHORITY_SINCE` would have the runner select
 * nothing on a tree and pass.
 */
function environment(cache: string): NodeJS.ProcessEnv {
  const kept = Object.entries(process.env).filter(([name]) => !name.startsWith('VARIANCE_AUTHORITY_'));
  return { ...Object.fromEntries(kept), VARIANCE_AUTHORITY_CACHE: cache };
}
