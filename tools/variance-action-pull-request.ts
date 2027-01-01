import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Pull } from './github-comments.fake.ts';
import { ROOT, WORKSPACE } from './variance-action-steps.ts';

/**
 * The runner of a job on a pull request, for the checks that read the comment
 * the action leaves there: the CLI it calls and what GitHub gives every step.
 */

/** The CLI of one job: the built one, except where the case says otherwise. */
export interface Cli {
  /** The code `variance run` exits with, without running anything. */
  readonly run: number;
  /** The `variance comment` flag a CLI older than the action refuses. */
  readonly refuses?: string;
  /** The `variance comment` flag the CLI takes, and then fails on. */
  readonly breaks?: string;
}

/** Writes the job's CLI and event into `at`, and gives the command and the environment its steps run with. */
export async function pullRequestJob(at: string, pull: Pull, { run, refuses, breaks }: Cli) {
  const command = join(at, 'variance');
  const cli = `node "${join(ROOT, 'packages/cli/dist/bin.js')}"`;
  const fails = [refuses, breaks].flatMap((flag) => (flag === undefined ? [] : [`[[ "$1" != comment || " $* " != *" ${flag} "* ]] || exit 2\n`])).join('');
  const help = refuses === undefined ? '' : `[ "$2" != --help ] || { ${cli} "$@" | sed 's/${refuses}//g'; exit 0; }\n`;
  await writeFile(command, `#!/bin/bash\n[ "$1" != run ] || exit ${run}\n${fails}${help}exec ${cli} "$@"\n`, { mode: 0o755 });
  await writeFile(join(at, 'event.json'), JSON.stringify({ pull_request: { number: 7 } }));
  return {
    command,
    env: {
      PATH: process.env['PATH'],
      GITHUB_API_URL: pull.url,
      GITHUB_GRAPHQL_URL: `${pull.url}/graphql`,
      GITHUB_EVENT_PATH: join(at, 'event.json'),
      GITHUB_OUTPUT: join(at, 'output'),
      GITHUB_REPOSITORY: 'o/r',
      GITHUB_RUN_ID: '99',
      GITHUB_SERVER_URL: 'https://github.test',
      GITHUB_WORKSPACE: WORKSPACE,
      RUNNER_TEMP: at,
    },
  };
}
