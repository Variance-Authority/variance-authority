// compass: variance-authority.retention
/** What a workflow host says about a run, and how a step hands it an output. */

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

/** One output of a step, as `$GITHUB_OUTPUT` reads it. */
export function outputLine(name: string, value: string): string {
  refuseNewline(value);
  return `${name}=${value}`;
}

/** Refuses a value the outputs file would read as more than one line. */
export function refuseNewline(value: string): void {
  // `$GITHUB_OUTPUT` is read line by line, so a newline in a path would let a
  // file name write an output of its own.
  if (/[\r\n]/u.test(value)) throw new Error(`a step's output holds a line break, which $GITHUB_OUTPUT cannot carry: ${JSON.stringify(value)}`);
}
