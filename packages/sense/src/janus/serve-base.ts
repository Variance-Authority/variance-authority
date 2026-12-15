// compass: variance-authority.reach
/**
 * The run half of a `variance janus` run: start a command with a manifest of
 * base contents served under it, and answer which served files no process read
 * and which hidden files none looked up.
 *
 * The manifest, the environment that names it and the notes each process
 * writes are this module's and `served.cts`'s alone; a caller hands over the
 * files and reads back the exit, the unread paths and the unsought ones.
 */

import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { StdioOptions } from 'node:child_process';
import { started } from '../test-selection/job-recording.js';
import { supervised } from './supervised.js';

/** `NODE_OPTIONS` flags that load both preloads, each path quoted. */
const PRELOAD = `--require ${JSON.stringify(fileURLToPath(new URL('./serve-fs.cjs', import.meta.url)))} --import ${JSON.stringify(new URL('./serve-modules.mjs', import.meta.url).href)}`;

/** A served run's exit, each served file no process it started read, and each hidden file none looked up. */
export interface ServedRun {
  exit: number;
  unread: string[];
  unsought: string[];
}

/** A served run started with options, and whether it was stopped at its deadline rather than ended. */
export interface OptionedRun extends ServedRun {
  late: boolean;
}

/** What a served run starts with besides its files: the environment it adds to this one, a CommonJS module every Node process it starts requires first, and, to end it when it has not answered, where its streams go, how many milliseconds it may run and what stops it sooner. */
interface ServedOptions {
  readonly env?: Readonly<Record<string, string>>;
  readonly preload?: string;
  readonly supervision?: { readonly stdio: StdioOptions; readonly deadline: number; readonly signal?: AbortSignal };
}

/**
 * Run `command` in `cwd` with `files` — the absolute path of a file the
 * checkout holds or deleted, to the base text it reads for this run, or `null`
 * for a file the checkout added, which reads as absent — served in every Node
 * process it starts. `deleted` names the served files the checkout lacks,
 * which also exist, stat and list for the run. Undefined when there is no such
 * command.
 */
export function serveBase(files: Readonly<Record<string, string | null>>, deleted: ReadonlySet<string>, command: readonly [string, ...string[]], cwd: string): Promise<ServedRun | undefined> {
  return servedRun(files, deleted, command, cwd).then((run) => (run === undefined ? undefined : { exit: run.exit, unread: run.unread, unsought: run.unsought }));
}

/** {@link serveBase}, started with `options` besides its files. */
export async function servedRun(files: Readonly<Record<string, string | null>>, deleted: ReadonlySet<string>, command: readonly [string, ...string[]], cwd: string, { env: added = {}, preload, supervision }: ServedOptions = {}): Promise<OptionedRun | undefined> {
  const [program, ...args] = command;
  const scratch = await mkdtemp(join(tmpdir(), 'variance-janus-'));
  try {
    const manifest = join(scratch, 'manifest.json');
    const notes = join(scratch, 'reads');
    await writeFile(manifest, JSON.stringify({ files, deleted: [...deleted] }));
    await mkdir(notes);
    const env = {
      ...process.env,
      ...added,
      NODE_OPTIONS: [process.env.NODE_OPTIONS, PRELOAD, preload === undefined ? undefined : `--require ${JSON.stringify(preload)}`].filter(Boolean).join(' '),
      VARIANCE_JANUS_MANIFEST: manifest,
      VARIANCE_JANUS_READS: notes,
    };
    let late = false;
    const exit = await (supervision === undefined
      ? started(program, args, cwd, env)
      : supervised(program, args, cwd, env, supervision.stdio, { after: supervision.deadline, stopped: () => (late = true), ...(supervision.signal === undefined ? {} : { signal: supervision.signal }) }));
    if (exit === undefined) return undefined;
    const read = new Set<string>();
    for (const note of await readdir(notes)) for (const file of (await readFile(join(notes, note), 'utf8')).split('\n')) if (file !== '') read.add(file);
    const missed = Object.keys(files).filter((file) => !read.has(file));
    return { exit, unread: missed.filter((file) => files[file] !== null), unsought: missed.filter((file) => files[file] === null), late };
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
}
