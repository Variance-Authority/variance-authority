/** What GitHub Actions says about the run a command is in, read once from the environment. */

// compass: variance-authority.retention

/** What the host says about this run. Every field is absent off a host. */
export interface HostRun {
  readonly event?: string;
  readonly sha?: string;
  readonly ref?: string;
  readonly baseRef?: string;
  readonly run?: string;
  readonly attempt?: string;
  /** Where the change starts: see `baseOf` in `commands/carry.ts`. */
  readonly base?: string;
}

/** The host's answers, read from what GitHub Actions sets. */
export function hostRunOf(env: NodeJS.ProcessEnv): HostRun {
  const read = (name: string): string | undefined => (env[name] === undefined || env[name] === '' ? undefined : env[name]);
  const event = read('GITHUB_EVENT_NAME');
  const sha = read('GITHUB_SHA');
  const ref = read('GITHUB_REF');
  const baseRef = read('GITHUB_BASE_REF');
  const run = read('GITHUB_RUN_ID');
  const attempt = read('GITHUB_RUN_ATTEMPT');

  return {
    ...(event === undefined ? {} : { event }),
    ...(sha === undefined ? {} : { sha }),
    ...(ref === undefined ? {} : { ref }),
    ...(baseRef === undefined ? {} : { baseRef }),
    ...(run === undefined ? {} : { run }),
    ...(attempt === undefined ? {} : { attempt }),
  };
}

/** The branch a pull request targets, or the branch a push or a dispatch runs on. */
export function lineOf(run: HostRun): string | undefined {
  if (run.event === 'pull_request' || run.event === 'pull_request_target') return run.baseRef;
  return run.ref?.startsWith('refs/heads/') === true ? run.ref.slice('refs/heads/'.length) : undefined;
}

/**
 * The pull request a run draws, as `pr-<n>`: the segment its own cache keys and
 * directories carry. A `pull_request` run's ref is `refs/pull/<n>/merge`; a
 * `pull_request_target` run checks out the base, so it draws nothing of the change.
 */
export function pullOf(run: HostRun): string | undefined {
  const pull = run.event === 'pull_request' ? /^refs\/pull\/(\d+)\/merge$/u.exec(run.ref ?? '')?.[1] : undefined;
  return pull === undefined ? undefined : `pr-${pull}`;
}
