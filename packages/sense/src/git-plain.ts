// compass: variance-authority.reach
import { execFileSync } from 'node:child_process';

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
  return execFileSync('git', [...GIT_PLAIN, ...args], {
    cwd: at,
    encoding: 'utf8',
    maxBuffer: Infinity,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, GIT_OPTIONAL_LOCKS: '0' },
  });
}
