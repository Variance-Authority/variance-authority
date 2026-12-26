/// <depends path="../.github/actions/variance/revert/action.yml" />
/// <depends path="../.github/actions/variance/revert/revert.mjs" />
/// <depends path="../.github/actions/variance/revert/decision.mjs" />
/// <depends path="../.github/actions/variance/forge.mjs" />
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer, type IncomingMessage } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { onTestFinished } from 'vitest';
import { parse } from 'yaml';
import { ROOT } from './variance-action-steps.js';

/** The steps of `Variance-Authority/action/revert`, run in order in a job of `main` whose tests failed, against a repository on disk and a GitHub that remembers what it was asked. */

const FOLDER = join(ROOT, '.github/actions/variance/revert');

export interface Pull {
  readonly number: number;
  readonly head: string;
  readonly title?: string;
  readonly state: 'open' | 'closed';
  readonly merged_at?: string;
  /** The repository its branch is in, when that is a fork. */
  readonly fork?: string;
}

/** A revert the action asked GitHub for. */
export interface Opened {
  /** The commit on `main` its pull request was merged as. */
  readonly merge: string;
  readonly body: string;
}

export interface Break {
  /** A repository whose `main` holds the break; the red run is on its last commit. */
  readonly root: string;
  /** Whether the job checked out its last commit alone, as `actions/checkout` does by default. */
  readonly shallow?: true;
  /** What `culprit` prints, and the code it exits with. */
  readonly culprit: { readonly out: string; readonly code: number };
  readonly pulls?: readonly Pull[];
  /** The branch of the pull request that merged each commit, where the name matters. */
  readonly branches?: Readonly<Record<string, string>>;
  /** A commit no pull request merged into `main`. */
  readonly direct?: string;
  /** What happens on GitHub while `culprit` runs; `tagged` is a commit that is released as `v1.0.0`. */
  readonly meanwhile?: { readonly green?: true; readonly pulls?: readonly Pull[]; readonly tagged?: string };
  /** The action's inputs, over their defaults. */
  readonly inputs?: Readonly<Record<string, string>>;
  /** The ref the run is on, when it is not `main`. */
  readonly ref?: string;
  /** What GitHub says of each commit whose revert it does not make. */
  readonly refuses?: Readonly<Record<string, string>>;
}

export interface Answered {
  readonly status: number;
  readonly printed: string;
  readonly summary: string;
  readonly opened: readonly Opened[];
  /** The words `culprit` was started with. */
  readonly asked: string;
}

const sent = async (request: IncomingMessage): Promise<string> => {
  let text = '';
  for await (const chunk of request) text += String(chunk);
  return text;
};

/** The pull request that merged `commit`, titled as the commit is, and named by its place in the history. */
function merged(root: string, commit: string) {
  const line = (...args: readonly string[]) => execFileSync('git', [...args, commit], { cwd: root, encoding: 'utf8' }).trim();
  const number = Number(line('rev-list', '--count', '--first-parent'));
  return { number, node_id: `PR_${commit}`, title: line('log', '-1', '--format=%s'), merged_at: '2026-12-26T09:00:00Z', head: { ref: `change-${number}` } };
}

/** The branch GitHub's own revert of `commit` is on. */
export const revertOf = (root: string, commit: string): string => {
  const { number, head } = merged(root, commit);
  return `revert-${number}-${head.ref}`;
};

/** Runs every step of the action as a runner would, until one fails. */
export async function reverted({ root, culprit, pulls = [], branches = {}, meanwhile = {}, inputs = {}, refuses = {}, shallow, direct, ref = 'refs/heads/main' }: Break): Promise<Answered> {
  const at = await mkdtemp(join(tmpdir(), 'variance-action-revert-'));
  onTestFinished(() => rm(at, { recursive: true, force: true }));
  const remote = join(at, 'o', 'r.git');
  execFileSync('git', ['clone', '--quiet', '--bare', root, remote], { stdio: 'pipe' });

  const checkout = join(at, 'checkout');
  execFileSync('git', ['clone', '--quiet', ...(shallow === true ? ['--depth', '1'] : []), `file://${remote}`, checkout], { stdio: 'pipe' });

  const searched = join(at, 'searched');
  const opened: Opened[] = [];
  const server = createServer((request, response) => {
    void (async () => {
      const { pathname, searchParams } = new URL(request.url ?? '', 'http://github.test');
      const answer = (status: number, body: unknown) => response.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body));
      if (request.method === 'POST' && pathname === '/graphql') {
        const { query, variables } = JSON.parse(await sent(request)) as { readonly query: string; readonly variables: { readonly id: string; readonly body: string } };
        if (!query.includes('revertPullRequest(')) return answer(200, { errors: [{ message: `nothing answers ${query}` }] });
        const merge = variables.id.replace('PR_', '');
        const message = refuses[merge];
        // GraphQL answers a refusal with 200.
        if (message !== undefined) return answer(200, { data: { revertPullRequest: null }, errors: [{ type: 'UNPROCESSABLE', message }] });
        opened.push({ merge, body: variables.body });
        return answer(200, { data: { revertPullRequest: { revertPullRequest: { url: 'https://github.test/o/r/pull/70' } } } });
      }
      const [, commit] = /^\/repos\/o\/r\/commits\/(\w+)\/pulls$/.exec(pathname) ?? [];
      // A commit pushed to `main` can be in a pull request that was merged somewhere else.
      const pull = commit === undefined ? undefined : merged(root, commit);
      if (commit !== undefined && pull !== undefined) return answer(200, [{ ...pull, head: { ref: branches[commit] ?? pull.head.ref }, base: { ref: commit === direct ? 'next' : 'main' } }]);
      if (pathname === '/repos/o/r/pulls') {
        const known = [...pulls, ...(existsSync(searched) ? meanwhile.pulls ?? [] : [])];
        const size = Number(searchParams.get('per_page') ?? 30);
        const from = (Number(searchParams.get('page') ?? 1) - 1) * size;
        // A pull request this run opened is not listed yet: GitHub's list can lag behind it.
        return answer(200, known
          .filter(({ head, fork = 'o/r', state }) => [`${fork.split('/')[0]}:${head}`, null].includes(searchParams.get('head')) && [state, 'all'].includes(searchParams.get('state') ?? 'open'))
          .slice(from, from + size)
          .map(({ number, head, title = 'a change', state, merged_at = null, fork = 'o/r' }) => ({ number, title, state, merged_at, head: { ref: head, repo: { full_name: fork } }, html_url: `https://github.test/o/r/pull/${number}` })));
      }
      if (pathname === '/repos/o/r/actions/workflows/check.yml/runs' && searchParams.get('event') === 'push' && searchParams.get('branch') === 'main' && searchParams.get('status') === 'success') {
        return answer(200, { workflow_runs: [{ run_number: meanwhile.green === true && existsSync(searched) ? 12 : 3 }] });
      }
      return answer(500, { message: `nothing answers ${request.method} ${request.url}` });
    })();
  });
  await new Promise<void>((listening) => server.listen(0, '127.0.0.1', listening));
  onTestFinished(() => new Promise<void>((closed) => server.close(() => closed())));

  await mkdir(join(at, 'temp'));
  await writeFile(join(at, 'verdict'), culprit.out);
  const command = join(at, 'variance');
  const tag = meanwhile.tagged === undefined ? '' : `git -C "${remote}" tag v1.0.0 ${meanwhile.tagged}\n`;
  await writeFile(command, `#!/bin/bash\necho "$*" > "${at}/asked"\ntouch "${searched}"\n${tag}cat "${at}/verdict"\nexit ${culprit.code}\n`, { mode: 0o755 });
  await writeFile(join(at, 'summary'), '');

  const action = parse(readFileSync(join(FOLDER, 'action.yml'), 'utf8')) as {
    readonly inputs: Readonly<Record<string, { readonly default?: string }>>;
    readonly runs: { readonly steps: readonly { readonly run: string; readonly env?: Readonly<Record<string, string>> }[] };
  };
  // The expressions GitHub fills in, filled the way a job has them.
  const context = new Map([['github.token', 'own']]);
  for (const [name, { default: standard = '' }] of Object.entries(action.inputs)) {
    context.set(`inputs.${name}`, { command, test: 'run-tests {files}', ...inputs }[name] ?? standard.replace('${{ github.token }}', 'own'));
  }
  context.set('inputs.github-token == github.token', String(context.get('inputs.github-token') === 'own'));
  const filled = (text: string) => text.replaceAll(/\$\{\{ (.+?) \}\}/g, (_, expression: string) => {
    const value = context.get(expression);
    if (value === undefined) throw new Error(`nothing fills in ${expression}`);
    return value;
  });

  const api = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const sha = execFileSync('git', ['rev-parse', 'refs/heads/main'], { cwd: root, encoding: 'utf8' }).trim();
  let status = 0;
  let printed = '';
  for (const { run, env = {} } of action.runs.steps) {
    // Asynchronous, because the step talks to the server above.
    const step = spawn('bash', ['--noprofile', '--norc', '-eo', 'pipefail', '-c', filled(run)], {
      cwd: checkout,
      env: {
        ...process.env,
        GITHUB_ACTION_PATH: FOLDER,
        GITHUB_API_URL: api,
        GITHUB_EVENT_NAME: 'push',
        GITHUB_GRAPHQL_URL: `${api}/graphql`,
        GITHUB_REF: ref,
        GITHUB_REF_NAME: ref.replace(/^refs\/\w+\//, ''),
        GITHUB_REPOSITORY: 'o/r',
        GITHUB_RUN_ID: '9',
        GITHUB_RUN_NUMBER: '10',
        GITHUB_SERVER_URL: 'https://github.test',
        GITHUB_SHA: sha,
        GITHUB_STEP_SUMMARY: join(at, 'summary'),
        GITHUB_WORKFLOW_REF: `o/r/.github/workflows/check.yml@${ref}`,
        RUNNER_TEMP: join(at, 'temp'),
        ...Object.fromEntries(Object.entries(env).map(([name, value]) => [name, filled(value)])),
      },
    });
    for (const stream of [step.stdout, step.stderr]) stream.on('data', (chunk: Buffer) => { printed += chunk.toString(); });
    status = await new Promise<number>((ended, broken) => step.on('error', broken).on('close', (code) => ended(code ?? 1)));
    if (status !== 0) break;
  }
  return { status, printed, opened, summary: await readFile(join(at, 'summary'), 'utf8'), asked: (await readFile(join(at, 'asked'), 'utf8').catch(() => '')).trim() };
}
