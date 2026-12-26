/// <depends path="../packages/cli/src/bin.ts" />
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const CLI = fileURLToPath(new URL('../packages/cli/dist/bin.js', import.meta.url));

/**
 * One `variance` command, run in an example's directory as a project runs it.
 * `codes` are the exit codes the step expects; any other throws what it printed.
 */
export function variance(cwd, argv, env, codes = [0]) {
  const run = spawnSync(process.execPath, [CLI, ...argv], { cwd, encoding: 'utf8', env: { ...process.env, ...env } });
  if (!codes.includes(run.status ?? -1)) {
    throw new Error(`variance ${argv.join(' ')} exited ${run.status}\n${run.stdout}${run.stderr}`);
  }
  return run.stdout;
}
