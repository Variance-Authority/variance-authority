import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { parse } from 'yaml';

/**
 * The actions' steps, read from their YAML, since a composite action has no
 * runner here. Shared by the checks that run one step's script.
 */

export const ROOT = resolve(import.meta.dirname, '..');
export const ACTION = join(ROOT, '.github/actions/variance/action.yml');

/** Two levels under the checkout, as a runner's workspace sits two levels under the folder that holds the actions. */
export const WORKSPACE = join(ROOT, 'work', 'repository');

export interface Step {
  readonly name: string;
  readonly id?: string;
  readonly if?: string;
  readonly run?: string;
  readonly uses?: string;
  readonly with?: Readonly<Record<string, string>>;
  readonly env?: Readonly<Record<string, string>>;
  readonly 'continue-on-error'?: boolean;
}

export interface Action {
  readonly inputs: Readonly<Record<string, { readonly default?: string }>>;
  readonly outputs?: unknown;
  readonly runs: { readonly steps: readonly Step[] };
}

export const actionAt = (file: string): Action => parse(readFileSync(file, 'utf8')) as Action;

/** The step of the action in `file` whose `name:` or `id:` is `step`. */
export function stepOf(step: string, file: string = ACTION): Step {
  const found = actionAt(file).runs.steps.find((one) => one.name === step || one.id === step);
  if (found === undefined) throw new Error(`the action has no step ${step}`);
  return found;
}

/** The `if:` of the step whose `name:` or `id:` is `step`. */
export function conditionOf(step: string): string {
  const condition = stepOf(step).if;
  if (condition === undefined) throw new Error(`step ${step} has no condition`);
  return condition;
}

/** The step's script, with the two paths GitHub fills in filled the way a job on the host has them. */
export function runBlock(step: string, file: string = ACTION): string {
  const { run } = stepOf(step, file);
  if (run === undefined) throw new Error(`step ${step} runs no script`);
  return run.replaceAll('${{ github.action_path }}', dirname(file)).replaceAll('${{ github.workspace }}', WORKSPACE);
}

/** Runs one step's script as a runner does. Asynchronous, because the GitHub a step talks to answers from this process. */
export async function runScript(script: string, options: { readonly cwd: string; readonly env: NodeJS.ProcessEnv }): Promise<{ readonly status: number; readonly printed: string }> {
  const step = spawn('bash', ['--noprofile', '--norc', '-eo', 'pipefail', '-c', script], { ...options, stdio: ['ignore', 'pipe', 'pipe'] });
  let printed = '';
  for (const stream of [step.stdout, step.stderr]) stream.on('data', (chunk: Buffer) => { printed += chunk.toString(); });
  const status = await new Promise<number>((ended, broken) => step.on('error', broken).on('close', (code) => ended(code ?? 1)));
  return { status, printed };
}
