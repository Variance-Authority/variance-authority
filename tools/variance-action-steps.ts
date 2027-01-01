import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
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
  readonly 'working-directory'?: string;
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

/** What a job has when a step's expressions are read. */
export interface JobSoFar {
  /** The inputs the workflow set. The rest hold the defaults the action declares. */
  readonly inputs: Readonly<Record<string, string>>;
  /** What each step that ran wrote, under its `id:`. */
  readonly outputs?: Readonly<Record<string, Readonly<Record<string, string>>>>;
  /** The `github.*` fields the job runs with, each by its path: `base_ref`, `event.pull_request.base.sha`. */
  readonly github?: Readonly<Record<string, string>>;
  readonly checkRun?: string;
  readonly failed?: () => boolean;
}

/** Whether GitHub's `==` holds: two types are compared as numbers, so an output no step wrote equals `'0'`. */
function same(left: unknown, right: unknown): boolean {
  if (typeof left === 'string' && typeof right === 'string') return left.toLowerCase() === right.toLowerCase();
  return Number(left) === Number(right);
}

/** Reads the action's `${{ }}` expressions as GitHub does, over a job as it stands at each call. */
export function expressions({ inputs, outputs = {}, github = {}, checkRun, failed = () => false }: JobSoFar): (text: string) => unknown {
  const action = actionAt(ACTION);
  /** One name in a GitHub expression, `null` for an output no step wrote. GitHub reads an undeclared name as `null` too, which would hide a typo here. */
  const read = (path: string): string | null => {
    const [context, name = '', kind, output = ''] = path.split('.');
    if (path === 'job.check_run_id' && checkRun !== undefined) return checkRun;
    const field = path.slice('github.'.length);
    if (context === 'github' && github[field] !== undefined) return github[field];
    if (context === 'inputs' && action.inputs[name] !== undefined) return inputs[name] ?? action.inputs[name].default ?? '';
    if (context === 'steps' && action.runs.steps.some((step) => step.id === name)) {
      if (kind === 'outputs') return outputs[name]?.[output] ?? null;
      if (kind === 'outcome') return outputs[name] === undefined ? 'skipped' : 'success';
    }
    throw new Error(`the action reads ${path}, which it does not declare`);
  };
  return (text) => {
    const value = String.raw`("(?:[^"\\]|\\.)*"|'[^']*'|null)`;
    const js = text
      .replace(/^\$\{\{|\}\}$/gu, '')
      .replace(/\b(?:inputs|steps|github|job)\.[\w.-]+/gu, (path) => JSON.stringify(read(path)))
      .replace(new RegExp(String.raw`${value}\s*([=!])=\s*${value}`, 'gu'), (_, left, sign, right) => `${sign === '!' ? '!' : ''}same(${left}, ${right})`);
    return new Function('same', 'cancelled', 'always', 'success', `return ${js}`)(same, () => false, () => true, () => !failed());
  };
}

/** The step's `env:`, each expression in it read by `evaluate`. */
export function envOf(step: Step, evaluate: (text: string) => unknown): Record<string, string> {
  return Object.fromEntries(
    Object.entries(step.env ?? {}).map(([name, value]) => [name, value.startsWith('${{') ? String(evaluate(value) ?? '') : value]),
  );
}

/** What a step wrote to its `$GITHUB_OUTPUT`, each value by its name. */
export function outputsOf(written: string): Record<string, string> {
  return Object.fromEntries([
    ...[...written.matchAll(/^([\w-]+)=(.*)$/gmu)].map((found) => [found[1], found[2]]),
    ...[...written.matchAll(/^([\w-]+)<<(\S+)\n([^]*?)\n\2$/gmu)].map((found) => [found[1], found[3]]),
  ]);
}

/** Runs one step's script as a runner does. Asynchronous, because the GitHub a step talks to answers from this process. */
export async function runScript(script: string, options: { readonly cwd: string; readonly env: NodeJS.ProcessEnv }): Promise<{ readonly status: number; readonly printed: string }> {
  const step = spawn('bash', ['--noprofile', '--norc', '-eo', 'pipefail', '-c', script], { ...options, stdio: ['ignore', 'pipe', 'pipe'] });
  let printed = '';
  for (const stream of [step.stdout, step.stderr]) stream.on('data', (chunk: Buffer) => { printed += chunk.toString(); });
  const status = await new Promise<number>((ended, broken) => step.on('error', broken).on('close', (code) => ended(code ?? 1)));
  return { status, printed };
}

/** A job's steps, and what they run with. */
export interface StepsOfJob {
  /** Each step's `name:` or `id:`, in the order the job reaches them. */
  readonly ids: readonly string[];
  readonly job: Omit<JobSoFar, 'failed' | 'outputs'>;
  /** What the steps before these wrote. Each step that runs adds its own. */
  readonly outputs: Record<string, Readonly<Record<string, string>>>;
  readonly cwd: string;
  /** What the runner gives every step. `GITHUB_OUTPUT` names the file the steps write to. */
  readonly env: NodeJS.ProcessEnv & { readonly GITHUB_OUTPUT: string };
  /** What happens before the job reaches a step. `'failed'` when it fails the job. */
  readonly before?: (id: string) => Promise<'failed' | void>;
}

/** Runs the steps in order as a runner does, each only when its `if:` holds for the job so far. */
export async function runSteps({ ids, job, outputs, cwd, env, before }: StepsOfJob): Promise<{ readonly status: number; readonly printed: string; readonly evaluate: (text: string) => unknown }> {
  let failed = false;
  const evaluate = expressions({ ...job, outputs, failed: () => failed });
  let status = 0;
  let printed = '';
  for (const id of ids) {
    if (await before?.(id) === 'failed') failed = true;
    const step = stepOf(id);
    const condition = step.if ?? 'success()';
    if (failed && !/(?:success|cancelled|always|failure)\(\)/u.test(condition)) continue;
    if (evaluate(condition) !== true) continue;
    await writeFile(env.GITHUB_OUTPUT, '');
    const within = String(evaluate(step['working-directory'] ?? "'.'"));
    const ran = await runScript(runBlock(id), { cwd: join(cwd, within), env: { ...env, ...envOf(step, evaluate) } });
    status = ran.status;
    printed += ran.printed;
    if (status !== 0) failed = true;
    outputs[step.id ?? id] = outputsOf(await readFile(env.GITHUB_OUTPUT, 'utf8'));
  }
  return { status, printed, evaluate };
}
