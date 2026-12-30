// compass: variance-authority.reach
/** The red run `culprit` is asked about, and the last green run before it, from the GitHub CLI and git. */

import { rm } from 'node:fs/promises';
import { relative } from 'node:path';
import { firstParentChangesBetween, type CommitChange } from '@variance-authority/sense/checkout';
import { recordMadeAt } from '@variance-authority/sense/coverage';
import { recordedFailures, type RecordedFailure } from '@variance-authority/sense/recorded';
import { suitesIn } from '@variance-authority/sense/suites';
import { codeUnitOrder } from '@variance-authority/core/segment';
import { OperatorError } from '../exit.js';
import { asOperator } from '../as-operator.js';
import { gitIn, short, type Git } from '../merge-spelling.js';
import { ghFailed, type Gh } from './gh.js';
import { runOf } from './review-from-run.js';
import { recordsOfRun } from './run-records.js';
import { commitPoint, renamedSince, rootConfigAt } from './since.js';

/** A run and where it stands among the commits before it. */
export interface RedRun {
  readonly id: string;
  readonly repo?: string | undefined;
  /** The commit it failed on. */
  readonly red: string;
  /** The last commit before it, or it itself, that the same workflow passed on, and that run's id. */
  readonly green: string;
  readonly greenRun: string;
  /** What landed after `green` up to `red`, oldest first. */
  readonly merges: readonly CommitChange[];
  /** Whether other jobs of it still run, so that it holds the records of some jobs and not of all. */
  readonly going?: boolean;
}

interface RunFacts {
  readonly id: number;
  readonly head_sha: string;
  readonly head_branch: string | null;
  readonly event: string;
  readonly workflow_id: number;
  readonly conclusion: string | null;
}

interface JobFacts {
  readonly conclusion: string | null;
  readonly steps?: readonly { readonly conclusion: string | null }[];
}

const PER_PAGE = 100;

/** Reads what GitHub Actions answers at `path`. */
async function actions<T>(root: string, repo: string | undefined, path: string, exec: Gh): Promise<T> {
  try {
    return JSON.parse((await exec(['api', `repos/${repo ?? '{owner}/{repo}'}/actions/${path}`], { cwd: root })).stdout) as T;
  } catch (error) {
    throw new OperatorError(ghFailed(error, `gh api actions/${path}`, '--run'));
  }
}

/** Reads the run `text` names and finds the last green one before it. */
export async function redRun(root: string, text: string, exec: Gh): Promise<RedRun> {
  const { id, repo } = runOf(text, '--run');
  const api = <T>(path: string): Promise<T> => actions<T>(root, repo, path, exec);
  const run = await api<RunFacts>(`runs/${id}`);
  // A run has no conclusion until its last job ends, and a job that failed asks before that.
  if (run.conclusion !== null && run.conclusion !== 'failure') throw new OperatorError(`run ${id} did not fail: its conclusion is ${run.conclusion}`);
  // GitHub tests such a run on a merge with the base, and names the head: the tree that failed is not one to check out.
  if (run.event.startsWith('pull_request')) throw new OperatorError(`run ${id} tested a pull request merged with its base, and \`culprit\` reads the runs of a branch, such as a push to main: \`gh run view ${id} --log-failed${repo === undefined ? '' : ` --repo ${repo}`}\` prints what failed`);
  const git = gitIn(root, {});
  if (!(await holds(git, run.head_sha))) throw new OperatorError(`this clone does not hold ${short(run.head_sha)}, the commit run ${id} failed on: run \`git fetch origin ${run.head_sha}\`, with history back to the last green run`);
  const query = new URLSearchParams({ branch: run.head_branch ?? '', event: run.event, status: 'success', per_page: String(PER_PAGE) });
  const { workflow_runs: greens } = await api<{ workflow_runs: readonly Pick<RunFacts, 'id' | 'head_sha'>[] }>(`workflows/${run.workflow_id}/runs?${query.toString()}`);
  let missing = 0;
  for (const { id: greenRun, head_sha: green } of greens) {
    if (!(await holds(git, green))) {
      missing += 1;
      continue;
    }
    if (!(await succeeds(git(['merge-base', '--is-ancestor', green, run.head_sha])))) continue;
    const merges = [...firstParentChangesBetween(root, green, run.head_sha)].reverse();
    // A green commit off the first-parent line, such as one merged in later, bounds no window of merges.
    if (merges.length > 0 && (await git(['rev-parse', `${merges[0]!.commit}^`])).stdout.trim() !== green) continue;
    return { id, repo, red: run.head_sha, green, greenRun: String(greenRun), merges, going: run.conclusion === null };
  }
  throw new OperatorError(
    `no green run of the same workflow stands before run ${id} on \`${run.head_branch ?? ''}\` in the last ${greens.length} GitHub lists` +
      (missing === 0 ? '' : `; this clone does not hold the commits of ${missing} of them: fetch more history`),
  );
}

/** Refuses a run that still goes and has no failure yet. A job that asks about its own run still goes too, with a step that failed. */
export async function hasFailed(root: string, { id, repo, going }: RedRun, exec: Gh): Promise<void> {
  if (going !== true) return;
  for (let page = 1; ; page += 1) {
    const { jobs } = await actions<{ jobs: readonly JobFacts[] }>(root, repo, `runs/${id}/jobs?per_page=${PER_PAGE}&page=${page}`, exec);
    if (jobs.some(({ conclusion, steps = [] }) => [conclusion, ...steps.map((step) => step.conclusion)].includes('failure'))) return;
    if (jobs.length < PER_PAGE) throw new OperatorError(`run ${id} still goes, and no job of it has failed so far`);
  }
}

/** What the records the run made say failed, one entry a file, in code-unit order, and how many others were passed over. A cache the run restored can put an earlier commit's records beside them. */
export async function failuresOf(root: string, { id, repo, red, going }: RedRun, pattern: string, exec: Gh): Promise<{ readonly failures: readonly RecordedFailure[]; readonly others: number }> {
  const point = await commitPoint(red, [], root);
  if (point === undefined) throw new OperatorError(`git could not read ${short(red)}, the commit run ${id} failed on`);
  // The checkout may stand on a later commit, which can declare other suites than the run recorded under.
  const suites = await asOperator(async () => suitesIn(await rootConfigAt(root, point)));
  const got = await recordsOfRun({ root, id, repo, pattern, suites, flag: '--records' }, exec);
  if ('none' in got) throw new OperatorError(got.none);
  const byFile = new Map<string, RecordedFailure>();
  let others = 0;
  try {
    for (const file of got.files) {
      // A record that cannot be read may hold failures, so no answer is made without it.
      const unreadable = (error: Error): never => {
        throw new OperatorError(`run ${id}'s record ${relative(got.dir, file)} cannot be read: ${error.message}`);
      };
      const at = await recordMadeAt(file).catch(unreadable);
      if (at !== undefined && at !== red) {
        others += 1;
        continue;
      }
      // A record made where git gave no commit is read.
      const failures = await recordedFailures(file).catch(unreadable);
      for (const failure of failures) {
        const held = byFile.get(failure.file);
        byFile.set(failure.file, held === undefined ? failure : both(held, failure));
      }
    }
  } finally {
    await rm(got.dir, { recursive: true, force: true });
  }
  const beside = others === 0 ? '' : ` (passed over ${others} made at another commit)`;
  const read = going === true ? `run ${id} still goes, and no test failed in the records named \`${pattern}\` it has so far${beside}: upload the failed job's record first, or give` : `run ${id} failed, and no test failed in its records named \`${pattern}\`${beside}: give`;
  if (byFile.size === 0) throw new OperatorError(`${read} the command that failed after \`--\`, without --records and {files}`);
  return { failures: [...byFile.values()].sort((left, right) => codeUnitOrder(left.file, right.file)), others };
}

/** What `file` was called before `commit`, when the commit renamed it; a copy is a file of its own. */
export async function renamedBy(root: string, commit: string, file: string): Promise<string | undefined> {
  const renamed = await renamedSince(`${commit}^`, root, { until: commit, copies: false });
  if ('unread' in renamed) throw new OperatorError(`git could not list the files ${short(commit)} renamed: ${renamed.unread}`);
  return renamed.get(file);
}

/** One file that failed in two records of a run, such as in two projects of one suite. */
function both(left: RecordedFailure, right: RecordedFailure): RecordedFailure {
  const union = (a: readonly string[], b: readonly string[]) => [...new Set([...a, ...b])].sort(codeUnitOrder);
  return {
    file: left.file,
    cases: union(left.cases, right.cases),
    beside: union(left.beside, right.beside),
    ...(left.unsure === true && right.unsure === true ? { unsure: true as const } : {}),
    ...(left.read === undefined || right.read === undefined ? {} : { read: union(left.read, right.read) }),
  };
}

function holds(git: Git, commit: string): Promise<boolean> {
  return succeeds(git(['cat-file', '-e', `${commit}^{commit}`]));
}

async function succeeds(ran: Promise<unknown>): Promise<boolean> {
  return ran.then(() => true, () => false);
}
