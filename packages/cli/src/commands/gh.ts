// compass: variance-authority.reach
/**
 * The GitHub CLI, which already holds the job's token or the reader's login,
 * run for the commands that read a run's artifacts.
 */

import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { OperatorError } from '../exit.js';

/** Runs `gh` with the arguments in the directory, and gives what it printed. */
export type Gh = (args: readonly string[], options: { readonly cwd: string }) => Promise<{ readonly stdout: string }>;

export const gh: Gh = (args, options) => promisify(execFile)('gh', [...args], { ...options, maxBuffer: 64 * 1024 * 1024 });

/** Why `gh` failed, in the operator's words: missing from the PATH, or what it printed. `flag` is the option that needed it. */
export function ghFailed(error: unknown, command: string, flag: string): string {
  const code = (error as { code?: unknown }).code;
  if (code === 'ENOENT') return `${flag} downloads the artifact with the GitHub CLI, \`gh\`, and \`gh\` is not on the PATH. Install it from https://cli.github.com and run \`gh auth login\`.`;
  const stderr = String((error as { stderr?: unknown }).stderr ?? '').trim();
  return `\`${command}\` failed${stderr === '' ? '.' : `: ${stderr}`}`;
}

/** The repository `gh` is asked about: `owner/repo`, or the checkout's own when absent. */
export interface GhAsked {
  readonly root: string;
  readonly repo?: string | undefined;
  /** What the operator typed that needs GitHub, which a refusal names. */
  readonly flag: string;
}

/** Reads what GitHub Actions answers at `path`. */
export async function actions<T>({ root, repo, flag }: GhAsked, path: string, exec: Gh): Promise<T> {
  try {
    return JSON.parse((await exec(['api', `repos/${repo ?? '{owner}/{repo}'}/actions/${path}`], { cwd: root })).stdout) as T;
  } catch (error) {
    throw new OperatorError(ghFailed(error, `gh api actions/${path}`, flag));
  }
}

/** Downloads into `dir` the artifacts of the run `id` that `by` names, or says why it could not. */
export async function downloadRun({ root, repo, flag }: GhAsked, id: string, by: { readonly name: string } | { readonly pattern: string }, dir: string, exec: Gh): Promise<string | undefined> {
  const named = 'name' in by ? ['--name', by.name] : ['--pattern', by.pattern];
  try {
    await exec(['run', 'download', id, ...(repo === undefined ? [] : ['--repo', repo]), ...named, '--dir', dir], { cwd: root });
    return undefined;
  } catch (error) {
    return ghFailed(error, `gh run download ${id}`, flag);
  }
}
