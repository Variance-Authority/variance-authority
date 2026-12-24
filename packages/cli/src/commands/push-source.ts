import { commitTitle, pullRequestNumber, type Env } from '../share-lines.js';

/** Where a build came from, as far as the checkout and the CI job that push it can say. Each part is absent when neither knows it. */
export interface BuildSource {
  /** The first line of the commit's message. */
  readonly title?: string;
  /** The repository's web address. */
  readonly repository?: string;
  /** The pull request's number in `repository`. */
  readonly pull?: number;
  /** The CI run's web address. */
  readonly run?: string;
}

/** The title GitHub writes when it merges a pull request. A trailing `(#95)` is not one: people type it, for issues too. */
const MERGED = /^Merge pull request #(\d+) from /;

/**
 * Read from git and from the environment of a GitHub Actions job. No request is made.
 *
 * A pull request's run checks out a merge nobody pushed, so its title is left
 * out and the number comes from the event.
 */
export async function sourceOf(env: Env, commit: string, cwd: string): Promise<BuildSource | undefined> {
  const event = env['GITHUB_ACTIONS'] === 'true' ? env['GITHUB_EVENT_NAME'] : undefined;
  const merge = event === 'pull_request' || event === 'pull_request_target';
  const title = merge ? undefined : await commitTitle(commit, cwd);
  const merged = title === undefined ? undefined : MERGED.exec(title)?.[1];
  const pull = merge ? await pullRequestNumber(env) : merged === undefined ? undefined : Number(merged);
  const source = { ...(title === undefined ? {} : { title }), ...addresses(env), ...(pull === undefined ? {} : { pull }) };
  return Object.keys(source).length === 0 ? undefined : source;
}

function addresses(env: Env): Pick<BuildSource, 'repository' | 'run'> {
  const server = env['GITHUB_SERVER_URL'];
  const name = env['GITHUB_REPOSITORY'];
  if (env['GITHUB_ACTIONS'] !== 'true' || !server || !name) return {};
  const repository = `${server}/${name}`;
  const run = env['GITHUB_RUN_ID'];
  return { repository, ...(run ? { run: `${repository}/actions/runs/${run}` } : {}) };
}
