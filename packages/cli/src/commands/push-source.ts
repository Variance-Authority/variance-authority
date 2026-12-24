import { commitTitle, onPullRequest, pullRequestHead, pullRequestNumber, type Env } from '../share-lines.js';

/** Where a build came from, as far as the checkout and the CI job that push it can say. Each part is absent when neither knows it. */
export interface BuildSource {
  /** The subject of the commit's message. */
  readonly title?: string;
  /** The commit's web address. */
  readonly commit?: string;
  /** The pull request's number, and its web address. */
  readonly pull?: { readonly number: number; readonly address: string };
  /** The CI run's web address. */
  readonly run?: string;
}

/** The title GitHub writes when it merges a pull request. A trailing `(#95)` is not one: people type it, for issues too. */
const MERGED = /^Merge pull request #(\d+) from /;

/**
 * Read from git and from the environment of a GitHub Actions job. No request is made.
 *
 * A pull request's run checks out a merge nobody pushed, or the base branch, so
 * that commit's title is left out. A run told another commit has its title, and
 * the run's pull request only where that commit is its head.
 */
export async function sourceOf(env: Env, commit: string, cwd: string): Promise<BuildSource | undefined> {
  const checkedOut = onPullRequest(env) && commit === env['GITHUB_SHA'];
  const title = checkedOut ? undefined : await commitTitle(commit, cwd);
  const ofTheRun = checkedOut || commit === (await pullRequestHead(env));
  const pull = ofTheRun ? await pullRequestNumber(env) : mergedIn(title);
  const source = { ...(title === undefined ? {} : { title }), ...addresses(env, commit, pull) };
  return Object.keys(source).length === 0 ? undefined : source;
}

/** Absent for a number no pull request has, which the deployment would refuse the whole build over. */
function mergedIn(title: string | undefined): number | undefined {
  const pull = Number(MERGED.exec(title ?? '')?.[1]);
  return Number.isSafeInteger(pull) && pull > 0 ? pull : undefined;
}

function addresses(env: Env, commit: string, number: number | undefined): Omit<BuildSource, 'title'> {
  const server = env['GITHUB_SERVER_URL'];
  const name = env['GITHUB_REPOSITORY'];
  if (env['GITHUB_ACTIONS'] !== 'true' || !server || !name) return {};
  const repository = `${server}/${name}`;
  const run = env['GITHUB_RUN_ID'];
  const attempt = env['GITHUB_RUN_ATTEMPT'];
  return {
    commit: `${repository}/commit/${commit}`,
    ...(number === undefined ? {} : { pull: { number, address: `${repository}/pull/${number}` } }),
    ...(run ? { run: `${repository}/actions/runs/${run}${attempt ? `/attempts/${attempt}` : ''}` } : {}),
  };
}
