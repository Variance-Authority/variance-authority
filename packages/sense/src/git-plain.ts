// compass: variance-authority.reach
import { execFile, execFileSync } from 'node:child_process';
import { promisify } from 'node:util';

/**
 * Configuration a diff is read under, whatever the operator's own says.
 *
 * `core.quotePath` writes a path with a byte outside ASCII as a C string, and
 * a reader given `"src/caf\303\251.ts"` matches it against nothing; a prefix
 * other than `a/` and `b/` — `diff.noprefix`, `diff.mnemonicPrefix` — is one
 * the hunk reader does not strip; `diff.external` replaces the output with a
 * tool's. Each turns every changed file into one the selector cannot read,
 * which widens the run and never says why.
 */
export const GIT_PLAIN: readonly string[] = ['-c', 'core.quotePath=false', '-c', 'diff.noprefix=false', '-c', 'diff.mnemonicPrefix=false'];

/** A diff with no colour and no external tool's rewriting: the text the hunk reader parses. */
export const DIFF_UNDECORATED: readonly string[] = ['--no-color', '--no-ext-diff'];

/** A plain patch of changed lines alone, renames read as a removal and an addition: the hunks `changeReadOf` and `changeInRecord` read. */
export const DIFF_LINES: readonly string[] = ['-p', ...DIFF_UNDECORATED, '--no-renames', '-U0'];

/**
 * What git prints, run in `at` under {@link GIT_PLAIN}, taking no optional
 * lock: a read beside the operator's own git never makes theirs wait.
 */
export function gitRead(at: string, args: readonly string[]): string {
  const run = (): string => execFileSync('git', [...GIT_PLAIN, ...args], { ...reading(at), stdio: ['ignore', 'pipe', 'pipe'] });
  try {
    return run();
  } catch (error) {
    if (!fetchedLazily(error)) throw error;
    return run();
  }
}

/** {@link gitRead} beside other work: two reads that do not wait for each other. */
export async function gitReading(at: string, args: readonly string[]): Promise<string> {
  const run = async (): Promise<string> => (await promisify(execFile)('git', [...GIT_PLAIN, ...args], reading(at))).stdout;
  try {
    return await run();
  } catch (error) {
    if (!fetchedLazily(error)) throw error;
    return await run();
  }
}

/**
 * Whether git failed fetching an object the clone lacks. A treeless or
 * blobless clone fetches mid-read, and a slow remote fails one such fetch
 * that the next answers: the read gets one more try, and any other failure
 * is its answer.
 */
function fetchedLazily(error: unknown): boolean {
  return /from promisor remote/.test(String((error as { stderr?: unknown } | null)?.stderr ?? ''));
}

/** How a moved file is named: under its new path alone, or with `movesApart` under the one it left too. */
export interface ChangedNames {
  readonly movesApart?: boolean;
}

/** Files a diff from `base` to the working tree names, from the top level `repository`. */
export async function changedFiles(repository: string, base: string, { movesApart = false }: ChangedNames = {}): Promise<readonly string[]> {
  return named(await gitReading(repository, ['diff', '--name-only', '-z', ...(movesApart ? ['--no-renames'] : []), base, '--']));
}

/**
 * Files the working tree holds and no commit does. A diff never lists them,
 * and "uncommitted edits included" is a lie without them: the new module and
 * the edit that imports it arrive together, and only the edit would show.
 */
export async function untrackedFiles(repository: string): Promise<readonly string[]> {
  // bound: the change's own new files — ignored files are excluded, so what is left is what the change adds
  return named(await gitReading(repository, ['ls-files', '--others', '--exclude-standard', '-z']));
}

/** What the working tree changed from `base`, untracked files included, named from the top level `repository`. */
export async function changedAndNew(repository: string, base: string, names: ChangedNames = {}): Promise<readonly string[]> {
  return (await Promise.all([changedFiles(repository, base, names), untrackedFiles(repository)])).flat();
}

const named = (listed: string): readonly string[] => listed.split('\0').filter((file) => file !== '');

function reading(at: string) {
  return { cwd: at, encoding: 'utf8', maxBuffer: Infinity, env: { ...process.env, GIT_OPTIONAL_LOCKS: '0' } } as const;
}
