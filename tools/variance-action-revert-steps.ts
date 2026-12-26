/// <depends path="../.github/actions/variance/revert/action.yml" />
/// <depends path="../.github/actions/variance/revert/revert.mjs" />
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

/** The steps of `Variance-Authority/action/revert`, run in order after one red run, against a repository on disk and a GitHub that remembers what it was asked. */

const FOLDER = join(ROOT, '.github/actions/variance/revert');

export interface Pull {
  readonly number: number;
  readonly head: string;
  readonly state: 'open' | 'closed';
  readonly merged_at?: string;
}

/** A pull request the action opened. */
export interface Opened {
  readonly title: string;
  readonly head: string;
  readonly base: string;
  readonly body: string;
}

export interface Break {
  /** A checkout whose `main` holds the break; the red run is on its last commit. */
  readonly root: string;
  /** What `culprit` prints, and the code it exits with. */
  readonly culprit: { readonly out: string; readonly code: number };
  readonly pulls?: readonly Pull[];
  /** What happens on GitHub while `culprit` runs. */
  readonly meanwhile?: { readonly green?: true; readonly pulls?: readonly Pull[] };
  /** The action's inputs, over their defaults. */
  readonly inputs?: Readonly<Record<string, string>>;
  /** The status GitHub refuses a new pull request with. */
  readonly refuses?: number;
}

export interface Answered {
  readonly status: number;
  readonly printed: string;
  readonly summary: string;
  readonly opened: readonly Opened[];
  /** The words `culprit` was started with. */
  readonly asked: string;
  /** The remote a revert is pushed to. */
  readonly remote: string;
}

const sent = async (request: IncomingMessage): Promise<string> => {
  let text = '';
  for await (const chunk of request) text += String(chunk);
  return text;
};

/** Runs every step of the action as a runner would, until one fails. */
export async function reverted({ root, culprit, pulls = [], meanwhile = {}, inputs = {}, refuses }: Break): Promise<Answered> {
  const at = await mkdtemp(join(tmpdir(), 'variance-action-revert-'));
  onTestFinished(() => rm(at, { recursive: true, force: true }));
  const remote = join(at, 'o', 'r.git');
  execFileSync('git', ['clone', '--quiet', '--bare', root, remote], { stdio: 'pipe' });

  const searched = join(at, 'searched');
  const opened: Opened[] = [];
  const server = createServer((request, response) => {
    void (async () => {
      const { pathname, searchParams } = new URL(request.url ?? '', 'http://github.test');
      const answer = (status: number, body: unknown) => response.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body));
      if (request.method === 'POST' && pathname === '/repos/o/r/pulls') {
        if (refuses !== undefined) return answer(refuses, { message: 'refused' });
        opened.push(JSON.parse(await sent(request)) as Opened);
        return answer(201, { number: 70, html_url: 'https://github.test/o/r/pull/70' });
      }
      if (pathname === '/repos/o/r/pulls') {
        const known = [...pulls, ...(existsSync(searched) ? meanwhile.pulls ?? [] : [])];
        return answer(200, known.filter(({ head }) => `o:${head}` === searchParams.get('head')).map((pull) => ({ merged_at: null, ...pull, html_url: `https://github.test/o/r/pull/${pull.number}` })));
      }
      if (pathname === '/repos/o/r/actions/workflows/5/runs' && searchParams.get('branch') === 'main' && searchParams.get('status') === 'success') {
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
  await writeFile(command, `#!/bin/bash\necho "$*" > "${at}/asked"\ntouch "${searched}"\ncat "${at}/verdict"\nexit ${culprit.code}\n`, { mode: 0o755 });
  await writeFile(join(at, 'summary'), '');
  await writeFile(join(at, 'event.json'), JSON.stringify({
    workflow_run: { id: 9, run_number: 10, workflow_id: 5, event: 'push', head_branch: 'main', html_url: 'https://github.test/o/r/actions/runs/9' },
  }));

  const action = parse(readFileSync(join(FOLDER, 'action.yml'), 'utf8')) as {
    readonly inputs: Readonly<Record<string, { readonly default?: string }>>;
    readonly runs: { readonly steps: readonly { readonly run: string; readonly env?: Readonly<Record<string, string>> }[] };
  };
  // The expressions GitHub fills in, filled the way a `workflow_run` job has them.
  const context = new Map([['github.token', 'own'], ['github.event.workflow_run.id', '9']]);
  for (const [name, { default: standard = '' }] of Object.entries(action.inputs)) {
    context.set(`inputs.${name}`, { command, test: 'run-tests {files}', ...inputs }[name] ?? standard.replace('${{ github.token }}', 'own'));
  }
  context.set('inputs.github-token == github.token', String(context.get('inputs.github-token') === 'own'));
  const filled = (text: string) => text.replaceAll(/\$\{\{ (.+?) \}\}/g, (_, expression: string) => {
    const value = context.get(expression);
    if (value === undefined) throw new Error(`nothing fills in ${expression}`);
    return value;
  });

  let status = 0;
  let printed = '';
  for (const { run, env = {} } of action.runs.steps) {
    // Asynchronous, because the step talks to the server above.
    const step = spawn('bash', ['--noprofile', '--norc', '-eo', 'pipefail', '-c', filled(run)], {
      cwd: root,
      env: {
        ...process.env,
        GITHUB_ACTION_PATH: FOLDER,
        GITHUB_API_URL: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
        GITHUB_EVENT_PATH: join(at, 'event.json'),
        GITHUB_REPOSITORY: 'o/r',
        GITHUB_SERVER_URL: at,
        GITHUB_STEP_SUMMARY: join(at, 'summary'),
        RUNNER_TEMP: join(at, 'temp'),
        ...Object.fromEntries(Object.entries(env).map(([name, value]) => [name, filled(value)])),
      },
    });
    for (const stream of [step.stdout, step.stderr]) stream.on('data', (chunk: Buffer) => { printed += chunk.toString(); });
    status = await new Promise<number>((ended, broken) => step.on('error', broken).on('close', (code) => ended(code ?? 1)));
    if (status !== 0) break;
  }
  return { status, printed, opened, remote, summary: await readFile(join(at, 'summary'), 'utf8'), asked: (await readFile(join(at, 'asked'), 'utf8').catch(() => '')).trim() };
}
