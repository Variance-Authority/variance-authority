/**
 * What the host moves between jobs, named by the config and printed for the host.
 *
 * The config says where each artifact lives and who carries it (ADR-0077).
 * For `actions-cache`, the host moves the bytes, and this file answers the
 * three things `actions/cache` asks for: the paths, the key and the restore
 * keys. `share` is not answered here, because `variance share` moves those
 * bytes itself.
 *
 * A key is `variance-<artifact>:<line>:<commit>`, and a save appends the run
 * and its attempt, because an Actions cache key is never overwritten.
 * - `<artifact>` is `<project>-baselines`, `<project>-accepted`,
 *   `<project>-report` or `suite-<name>-<layer>`. Only a recording carries
 *   the layer, which is the digest of the checkout path its directory is keyed
 *   by: restored to another path, it lands in a directory nobody reads.
 * - `<line>` is the branch a pull request targets, or the branch a push
 *   lands on. What a pull request accepted is under `pr-<n>` instead, and has
 *   no other line to fall back to. The colons are there because git refuses one
 *   in a ref name, so `main` never matches a key of `main-2`.
 *
 * A restore looks under the line, then under each other mainline, so a line
 * that saves nothing, such as the branch a stacked pull request targets,
 * starts from what a mainline saved rather than from nothing. The host lets a
 * run restore only its own branch's, its base's and the default branch's
 * entries, so the default branch is the mainline such a restore finds.
 *
 * Only a push to a mainline saves a recording; a pull request's `pushed` key
 * is selection's alone, and `carry take` sets the mainline's aside for review.
 * The mainlines are asked of `share` (ADR-0077's order), and when nothing
 * answers, nothing is saved and the output says which answers were missing.
 */

// compass: variance-authority.retention

import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { basename, join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { declaredSuites, type DeclaredSuite } from '@variance-authority/sense/suites';
import { keepsEyes } from '@variance-authority/sense/cases';
import { repositoryLayers, testCoverageFile } from '@variance-authority/sense/record-location';
import { repositoryRoot } from '@variance-authority/sense/cache-root';
import type { ParsedCarry } from '../carry-args.js';
import { moveBase } from './carry-handed.js';
import { mergeHead } from './carry-merge.js';
import { transformCached, type TransformAsked } from './carry-transform.js';
import { movePushed, PUSHED } from './carry-pushed.js';
import { DEFAULT_BASELINE_PATH, KEPT, parseBaselinePath } from '@variance-authority/store/durable';
import { ask } from '../clone-cut.js';
import { mergeBase, type Mainlines } from '../share-lines.js';
import type { Config } from '../config.js';
import { loadConfig } from '../config-load.js';
import { EXIT_CLEAN, OperatorError, type ExitCode } from '../exit.js';
import { hostRunOf, lineOf, outputLine, pullOf, refuseNewline, type HostRun } from '../host-run.js';
import { projectSegment } from '../project-segment.js';
import { acceptedLayer } from './carry-accepted.js';

/** What the cache moves: `restore` before the run, `save` after it. */
export type CarryDirection = 'restore' | 'save';

/** What moves the pushed records into and out of the checkout. */
export type CarryMove = 'take' | 'keep';

/** What moves one read of the line to a run's other jobs. */
export type CarryHand = 'hand' | 'receive';

/** What merges a pull request's head with the commit that read was made at. */
export type CarryMerge = 'merge';

/**
 * Where a host run keeps `review`'s files, for the steps after it to upload
 * and comment with. `review` itself writes only where `--out` says, so this is
 * the path the workflow hands it rather than a default it assumes.
 */
export const REVIEW_OUT = '.variance/review';

/** One artifact the host cache moves: what `actions/cache` is handed. */
export interface Cached {
  /** `baselines`, `accepted`, `report`, or `suite-<name>`: the prefix of every output it prints. */
  readonly artifact: string;
  /** Paths, then the paths left out, as `actions/cache` spells them with `!`. */
  readonly paths: readonly string[];
  readonly key: string;
  /** Restore only: nearest first. */
  readonly restoreKeys?: readonly string[];
}

export interface CarryPlan {
  readonly direction: CarryDirection;
  /** The branch the keys are cut for. Absent off a host, where nothing is keyed. */
  readonly line?: string;
  readonly base?: string;
  /**
   * The config's `project` as one path segment, for what the host names per
   * project: a ref, an artifact. Absent with no config.
   */
  readonly project?: string;
  readonly cached: readonly Cached[];
  /**
   * What the pull request's last push ran, for `carry take` to lay over the
   * mainline's record: keyed by the pull request, so it never reaches the
   * mainline or another pull request, and saved red or green. Only a
   * `pull_request` run with a suite the cache or the share carries has one.
   */
  readonly pushed?: Cached;
  /**
   * Where the baseline store sits on disk, for a host step that commits what an
   * accept wrote. Absent for a `remote` store and under ephemeral retention,
   * which keep nothing in the checkout.
   */
  readonly baselinesRoot?: string;
  /**
   * What that step stages, as git pathspecs: the images and records at every
   * path `baselines.path` can render, the old layout's partitions, and for
   * `lfs` the `.gitattributes` that tracks them.
   *
   * Never the root. A template with `{dir}` puts the root at the repository,
   * and staging it would commit whatever else the run left in the working
   * tree. The old partitions are named so that a pair `accept` retired goes out
   * as a deletion beside the file it moved to, which git shows as a rename.
   */
  readonly baselinesPathspecs?: readonly string[];
  /** What a reviewer downloads: uploaded as it is, so it has a path and no key. */
  readonly uploads: readonly { readonly name: string; readonly path: string }[];
  /**
   * The suites the config gives to the share, in the order the suites are
   * given: what a workflow reads and publishes a base record for, so it names
   * none.
   */
  readonly shared: readonly string[];
  /** What is carried and not printed, or not carried, and why: said, never silent. */
  readonly notes: readonly string[];
}

const git = promisify(execFile);

/**
 * The commit a recording is restored from, asked of git.
 *
 * On a pull request the checkout is a merge of its head, and this is the
 * merge's first parent: the base tip in the merge the host makes, or the commit
 * the mainline's record was made at when the workflow merged the head with that
 * instead. The change starts there too, unless {@link startOf} names a newer
 * commit. On a push it is the commit the push replaced, which the event names;
 * a push with none (a new branch) or any other event starts one commit back.
 */
export async function baseOf(root: string, run: HostRun, eventPath: string | undefined): Promise<string | undefined> {
  if (run.event === 'push' && eventPath !== undefined) {
    const before = await pushedOver(eventPath);
    if (before !== undefined && (await commit(root, `${before}^{commit}`)) !== undefined) return before;
  }

  return commit(root, 'HEAD^1');
}

/**
 * Where a pull request's change starts, when that is newer than `base`.
 *
 * A head cut from the mainline after the record's commit brings the mainline's
 * later commits into its merge with that commit, so a diff from the first
 * parent holds other pull requests' changes. The change then starts where the
 * checkout left the branch the pull request targets.
 *
 * `undefined` when it starts at `base`: the head left at or before it, as it
 * always did on the host's merge, this clone does not hold the branch, or the
 * branch already holds the checkout or its head. A diff from `base` is then wider than the
 * change, never narrower.
 */
async function startOf(root: string, run: HostRun, base: string, config?: Config): Promise<string | undefined> {
  if (run.event !== 'pull_request' || run.baseRef === undefined) return undefined;
  const left = await mergeBase(config, run.baseRef, root);
  if (left === undefined || left === base) return undefined;
  if (left === (await commit(root, 'HEAD')) || left === (await commit(root, 'HEAD^2'))) return undefined;
  return (await ask(root, ['merge-base', '--is-ancestor', base, left])).code === 0 ? left : undefined;
}

async function pushedOver(eventPath: string): Promise<string | undefined> {
  try {
    const before = (JSON.parse(await readFile(eventPath, 'utf8')) as { before?: unknown }).before;
    // A push that created the branch names forty zeroes, which is no commit.
    return typeof before === 'string' && /^[0-9a-f]{40,64}$/u.test(before) && !/^0+$/u.test(before) ? before : undefined;
  } catch {
    return undefined;
  }
}

async function commit(root: string, spec: string): Promise<string | undefined> {
  try {
    return (await git('git', ['rev-parse', '--verify', '--quiet', spec], { cwd: root })).stdout.trim() || undefined;
  } catch {
    return undefined;
  }
}

export interface CarryInput {
  readonly direction: CarryDirection;
  /** The checkout the recordings belong to. */
  readonly root: string;
  /** The project config, when one was named: the baselines and the report are its. */
  readonly config?: Config;
  /** The suites the repository root declares. */
  readonly suites?: readonly DeclaredSuite[];
  readonly run: HostRun;
  /** Where the change starts, when that is newer than `run.base`: see {@link startOf}. */
  readonly start?: string;
  readonly mainlines: Mainlines;
  /** Restore: the transform cache asked for, which nothing else carries. */
  readonly transform?: TransformAsked;
}

/** Why an artifact has no key: only the host cache carries it, and this run is not on a host. */
function offHost(artifact: string): string {
  return `${artifact} is carried by the host cache, and this is not a host run, so it has no key here`;
}

/** What to carry, where it is, and under which keys. */
export function carryPlan(input: CarryInput): CarryPlan {
  const { direction, config, run } = input;
  const line = lineOf(run);
  const cached: Cached[] = [];
  const notes: string[] = [];
  // Every restore ends with the other mainlines, so a line that saves none,
  // pushed to or targeted by a pull request, restores what a mainline saved.
  const mainlines = 'names' in input.mainlines ? input.mainlines.names.filter((name) => name !== line) : [];
  const said = (entry: Cached | string): Cached | undefined => {
    if (typeof entry !== 'string') return entry;
    notes.push(entry);
    return undefined;
  };
  const keep = (entry: Cached | undefined): void => {
    if (entry !== undefined) cached.push(entry);
  };
  const keyed = (artifact: string, paths: readonly string[], prefix: string, base?: string): void =>
    keep(said(entryOf(direction, run, { artifact, paths, prefix, line, base, fallback: mainlines })));

  if (config?.baselines?.kind === 'directory' && config.baselines.carry === 'actions-cache') {
    // Keyed by this commit, so a re-run of it finds what an accept in it saved,
    // then by the newest under the line, then under another mainline. A pull
    // request keeps the subjects it accepted under its own number and never the
    // whole root, which would hide every baseline its base saves after it.
    const accepted = acceptedLayer(config, run);
    if (accepted === undefined || direction === 'restore') keyed('baselines', [config.baselines.root], `${config.project}-baselines`);
    if (accepted !== undefined) {
      keep(said(entryOf(direction, run, { artifact: 'accepted', paths: [accepted], prefix: `${config.project}-accepted`, line: pullOf(run) })));
    }
  }
  if (config?.reportCarry === 'actions-cache') {
    keyed('report', [config.report, config.images], `${config.project}-report`);
  }
  if (config?.reportCarry === 'share') notes.push('the report is carried by `variance share`');

  const top = repositoryLayers(input.root).top;
  for (const suite of input.suites ?? []) {
    if (suite.carry === 'share') notes.push(`suite ${suite.name} is carried by \`variance share\``);
    if (suite.carry !== 'actions-cache') continue;
    const artifact = `suite-${suite.name}`;
    if (direction === 'save' && !savesRecording(run, line, input.mainlines, artifact, notes)) continue;
    // A journal stays on the machine that ran it until something uploads it,
    // and a saved recording is that something here.
    if (direction === 'save') eyesNote(input.root, suite.name, notes);
    const prefix = `suite-${suite.name}-${basename(top)}`;
    keyed(artifact, [top, `!${top}/**/.run-*`, `!${top}/.work`], prefix, run.base);
  }

  if (direction === 'restore' && input.transform !== undefined && (input.suites ?? []).length > 0) {
    if (line === undefined) notes.push(offHost("Jest's transform cache"));
    else {
      const transform = transformCached({ ...input.transform, root: input.root, suites: input.suites ?? [], line, mainlines });
      cached.push(...transform.cached);
      notes.push(...transform.notes);
    }
  }

  // Only a pull request has a last push, and only a suite the host carries.
  const pull = pullOf(run);
  const pushed =
    pull === undefined || !(input.suites ?? []).some((suite) => suite.carry === 'actions-cache' || suite.carry === 'share')
      ? undefined
      : said(entryOf(direction, run, { artifact: 'pushed', paths: [resolve(input.root, PUSHED)], prefix: 'pushed', line: pull }));
  const store = config?.baselines;
  // A restore is keyed by the record's commit, and a diff starts at the change's.
  const started = input.start ?? run.base;
  return {
    direction,
    ...(line === undefined ? {} : { line }),
    ...(started === undefined ? {} : { base: started }),
    ...(config === undefined ? {} : { project: projectSegment(config.project) }),
    cached,
    ...(pushed === undefined ? {} : { pushed }),
    ...(store === undefined || store.kind === 'remote' ? {} : { baselinesRoot: store.root, baselinesPathspecs: pathspecsOf(store) }),
    uploads: [
      ...(config === undefined ? [] : [{ name: 'report', path: config.report }, { name: 'images', path: config.images }]),
      { name: 'review', path: resolve(input.root, REVIEW_OUT) },
    ],
    shared: (input.suites ?? []).filter((suite) => suite.carry === 'share').map((suite) => suite.name),
    notes,
  };
}

/** What one entry is keyed by: a branch, or a pull request, whose entries no other line restores. */
interface Keying {
  readonly artifact: string;
  readonly paths: readonly string[];
  readonly prefix: string;
  readonly line: string | undefined;
  /** The commit a restore asks for first, when it is not this run's own. */
  readonly base?: string | undefined;
  /** The other lines a restore ends with. */
  readonly fallback?: readonly string[];
}

/**
 * The entry an artifact is carried in, or why it has none. A restore asks for
 * its commit's first, so a re-run finds what its own first attempt kept, then
 * for the newest under the line.
 */
function entryOf(direction: CarryDirection, run: HostRun, keying: Keying): Cached | string {
  const { artifact, paths, prefix, line, base, fallback = [] } = keying;
  if (line === undefined || run.sha === undefined) return offHost(artifact);
  const at = `variance-${prefix}:${line}:`;
  if (direction === 'save') {
    if (run.run === undefined || run.attempt === undefined) return `${artifact} is not saved: the host named no run to key it by`;
    return { artifact, paths, key: `${at}${run.sha}-${run.run}-${run.attempt}` };
  }
  const from = `${at}${base ?? run.sha}`;
  return { artifact, paths, key: from, restoreKeys: [`${from}-`, at, ...fallback.map((name) => `variance-${prefix}:${name}:`)] };
}

/**
 * An old layout's partition directory as a glob: `v1-<hex>` as it wrote it, or
 * the raw `v1:<hex>` it wrote before that. The hex is spelled out, because a
 * directory such as `api/v1-beta` only starts like one, and collocated, the
 * root is the whole repository.
 */
const PARTITION = `v1[-:]${'[0-9a-f]'.repeat(32)}`;

/** See {@link CarryPlan.baselinesPathspecs}. */
function pathspecsOf(store: Exclude<NonNullable<Config['baselines']>, { kind: 'remote' }>): readonly string[] {
  const { glob } = parseBaselinePath(store.path ?? DEFAULT_BASELINE_PATH);
  const records = store.records ?? store.root;
  const roots = records === store.root ? [store.root] : [store.root, records];
  return [
    ...KEPT.map((as) => `:(glob)${join(store.root, `${glob}.${as}`)}`),
    `:(glob)${join(records, `${glob}.json`)}`,
    ...roots.map((root) => `:(glob)${join(root, `**/${PARTITION}/*`)}`),
    ...(store.kind === 'lfs' ? [`:(glob)${join(store.root, '.gitattributes')}`] : []),
  ];
}

function eyesNote(root: string, suite: string, notes: string[]): void {
  const record = testCoverageFile(root, { suite });
  if (keepsEyes(record)) {
    notes.push(`suite ${suite} carries its cases' Eyes journals: the eyes section of ${record} goes into the cache with it`);
  }
}

function savesRecording(run: HostRun, line: string | undefined, mainlines: Mainlines, artifact: string, notes: string[]): boolean {
  if ('missing' in mainlines) {
    notes.push(`${artifact} is not saved: no mainline is known, and these answers were missing: ${mainlines.missing.join(', ')}`);
    return false;
  }
  if (run.event !== 'push' || line === undefined || !mainlines.names.includes(line)) {
    notes.push(`${artifact} is not saved: only a push to a mainline (${mainlines.names.join(', ')}) saves a recording`);
    return false;
  }

  return true;
}

/**
 * The plan as `$GITHUB_OUTPUT` lines.
 *
 * `project` when there is a config; `<artifact>-path`, `<artifact>-key` and,
 * on a restore, `<artifact>-restore-keys`, with the multi-line values in the
 * heredoc form the host reads; then `baselines-root` and the uploads, one path
 * each. An artifact that is not carried this time prints nothing, so a step
 * guarded by `<artifact>-key != ''` does not run. Last, `shared-suites`: the
 * suites given to the share, separated by spaces, when there are any.
 */
export function githubOutput(plan: CarryPlan): string {
  const lines: string[] = [];
  const one = (name: string, value: string): void => {
    lines.push(outputLine(name, value));
  };
  const many = (name: string, values: readonly string[]): void => {
    values.forEach(refuseNewline);
    lines.push(`${name}<<${DELIMITER}`, ...values, DELIMITER);
  };
  if (plan.line !== undefined) one('line', plan.line);
  if (plan.base !== undefined) one('base', plan.base);
  if (plan.project !== undefined) one('project', plan.project);
  for (const cached of [...plan.cached, ...(plan.pushed === undefined ? [] : [plan.pushed])]) {
    many(`${cached.artifact}-path`, cached.paths);
    one(`${cached.artifact}-key`, cached.key);
    if (cached.restoreKeys !== undefined) many(`${cached.artifact}-restore-keys`, cached.restoreKeys);
  }
  if (plan.baselinesRoot !== undefined) one('baselines-root', plan.baselinesRoot);
  if (plan.baselinesPathspecs !== undefined) many('baselines-pathspecs', plan.baselinesPathspecs);
  for (const upload of plan.uploads) one(upload.name, upload.path);
  if (plan.shared.length > 0) {
    // Read by a shell loop, so a space in a name would split it into two suites.
    const spaced = plan.shared.find((name) => /\s/u.test(name));
    if (spaced !== undefined) throw new Error(`a shared suite's name holds a space, which shared-suites cannot carry: ${JSON.stringify(spaced)}`);
    one('shared-suites', plan.shared.join(' '));
  }

  return `${lines.join('\n')}\n`;
}

/** The plan as prose, for a person asking what CI would carry. */
export function carryText(plan: CarryPlan): string {
  const lines = [
    `carry ${plan.direction}${plan.line === undefined ? ', off a host run' : ` for ${plan.line}`}` +
      `${plan.base === undefined ? '' : `, from ${plan.base.slice(0, 12)}`}`,
  ];
  for (const cached of [...plan.cached, ...(plan.pushed === undefined ? [] : [plan.pushed])]) {
    lines.push('', `${cached.artifact}: ${cached.key}`, ...cached.paths.map((path) => `  ${path}`));
    if (cached.restoreKeys !== undefined) lines.push('  then', ...cached.restoreKeys.map((key) => `    ${key}`));
  }
  lines.push('');
  if (plan.baselinesRoot !== undefined) lines.push(`baselines: ${plan.baselinesRoot}`);
  lines.push(...plan.uploads.map((upload) => `${upload.name}: ${upload.path}`));
  if (plan.notes.length > 0) lines.push('', ...plan.notes);

  return `${lines.join('\n')}\n`;
}

/**
 * `variance carry`: read the config and the host, and print the plan.
 *
 * The mainlines are handed in rather than asked here, because the order they
 * are asked in is `share`'s (ADR-0077), and `carry` is one of its callers.
 * The notes go to the error stream under `--format github`, so a person
 * reading the log is told what was not carried while `$GITHUB_OUTPUT` gets only
 * outputs.
 */
export async function runCarry(
  parsed: ParsedCarry,
  streams: { readonly out: (text: string) => void; readonly err: (text: string) => void },
  mainlinesOf: (config: Config | undefined, env: NodeJS.ProcessEnv) => Promise<Mainlines>,
  env: NodeJS.ProcessEnv = process.env,
): Promise<ExitCode> {
  const root = repositoryRoot(process.cwd());
  if (parsed.direction === 'take' || parsed.direction === 'keep') {
    return movePushed(parsed, root, streams, lineOf(hostRunOf(env)));
  }
  if (parsed.direction === 'hand' || parsed.direction === 'receive') {
    return moveBase(parsed, root, streams);
  }
  if (parsed.direction === 'merge') return mergeHead(parsed, root, streams, env);
  const direction = parsed.direction;
  const config = parsed.config === undefined ? undefined : await loadConfig(parsed.config);
  let suites: readonly DeclaredSuite[] | undefined;
  try {
    suites = declaredSuites(root);
  } catch (error) {
    throw new OperatorError(error instanceof Error ? error.message : String(error), { cause: error });
  }
  const host = hostRunOf(env);
  const base = await baseOf(root, host, env['GITHUB_EVENT_PATH']);
  const start = base === undefined ? undefined : await startOf(root, host, base, config);
  const plan = carryPlan({
    direction,
    root,
    ...(config === undefined ? {} : { config }),
    ...(suites === undefined ? {} : { suites }),
    run: base === undefined ? host : { ...host, base },
    ...(start === undefined ? {} : { start }),
    mainlines: await mainlinesOf(config, env),
    ...(parsed.transform === undefined
      ? {}
      : { transform: { runner: parsed.transform, ...(parsed.shard === undefined ? {} : { shard: parsed.shard }), now: new Date() } }),
  });
  if (parsed.format === 'github') {
    streams.out(githubOutput(plan));
    if (plan.notes.length > 0) streams.err(`${plan.notes.join('\n')}\n`);
  } else {
    streams.out(carryText(plan));
  }

  return EXIT_CLEAN;
}

/**
 * The heredoc delimiter. Never a value: every path it closes is absolute and
 * every key begins `variance-`.
 */
const DELIMITER = 'VARIANCE_CARRY_END';
