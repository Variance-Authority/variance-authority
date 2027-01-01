import { execFileSync, spawn } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { commentMarker } from '@variance-authority/cli';
import { afterEach } from 'vitest';

/**
 * A local GitHub holding one pull request, one comment and one run, and the tick
 * driven against it as the runner drives it, in a process of its own.
 */

export const ROOT = resolve(import.meta.dirname, '..');
const SCRIPT = join(ROOT, '.github/actions/variance/tick/tick.mjs');
export const HEAD = 'a'.repeat(40);
export const OLD = 'b'.repeat(40);
export const JOB = 55;
export const RUN = 77;
export const MARKER = commentMarker('tribunal');
export const box = (mark: string, head = HEAD) =>
  `- [${mark}] Accept this change <!-- variance-tick head=${head} job=${JOB} -->`;
export const docket = (mark: string, head = HEAD) => `${MARKER}\n\n## Visual variance\n\nTo accept: tick the box.\n\n${box(mark, head)}\n`;

export interface Repo {
  comment: { id: number; body: string; user: { type: string } };
  permission: string;
  head: string;
  /** The pull request's state, `closed` once merged. */
  state: string;
  /** What the run answers, in order; the last one repeats. */
  statuses: string[];
  attempt: number;
  /** The id the job has in the run's latest attempt; each attempt gives it a new one. */
  latestJob: number;
  /** A run with more jobs than one page holds, the job on the second. */
  crowded?: boolean;
  /** A head the pull request moves to while the run is being waited for. */
  pushed?: string;
  /** Reruns refused before one is taken, as GitHub refuses one while another goes. */
  refusals?: number;
  /** A pull request whose every page of comments is full. */
  endless?: boolean;
  /** The default branch's workflow files by name, `null` for no such folder, or how GitHub does not say. */
  workflows: Record<string, string | null> | null | 'unreadable' | 'refused' | 'down';
  /** `variance.config.json` by the ref that holds it; `HEAD` is the default branch's. */
  configs: Record<string, string>;
  calls: string[];
  url: string;
}

const made: string[] = [];
const servers: Server[] = [];

afterEach(async () => {
  for (const server of servers.splice(0)) await new Promise((done) => server.close(done));
  for (const dir of made.splice(0)) await rm(dir, { recursive: true, force: true });
});

export async function github(overrides: Partial<Repo> = {}): Promise<Repo> {
  const repo: Repo = {
    comment: { id: 9, body: docket('x'), user: { type: 'Bot' } },
    permission: 'write',
    head: HEAD,
    state: 'open',
    statuses: ['completed'],
    attempt: 1,
    latestJob: JOB,
    workflows: { 'variance.yml': 'on: pull_request\n', 'variance-tick.yml': 'on:\n  issue_comment:\n    types: [edited]\n' },
    configs: {},
    calls: [],
    url: '',
    ...overrides,
  };
  const server = createServer((request, response) => {
    let text = '';
    request.on('data', (chunk: Buffer) => {
      text += chunk.toString('utf8');
    });
    request.on('end', () => {
      const url = new URL(request.url ?? '/', 'http://localhost');
      const path = url.pathname;
      repo.calls.push(`${request.method} ${path}`);
      const reply = (status: number, payload?: unknown) => {
        response.writeHead(status, { 'content-type': 'application/json' });
        response.end(payload === undefined ? undefined : JSON.stringify(payload));
      };
      if (path === '/graphql') {
        const { workflows } = repo;
        const [ref = '', file] = (JSON.parse(text) as { variables: { at: string } }).variables.at.split(':');
        if (workflows === 'down') return reply(502, { message: 'Bad Gateway' });
        if (workflows === 'refused') {
          return reply(200, { data: { repository: { object: null } }, errors: [{ message: 'Resource not accessible by integration' }] });
        }
        if (workflows === 'unreadable') return reply(200, { data: { repository: { head: null, object: null } } });
        const entries = Object.entries(workflows ?? {}).map(([name, body]) => ({ name, object: { text: body } }));
        const config = repo.configs[ref];
        const object = file === 'variance.config.json' ? config !== undefined && { text: config } : workflows && { entries };
        return reply(200, { data: { repository: { head: { oid: OLD }, object: object || null } } });
      }
      if (path === '/repos/o/r/pulls/7') return reply(200, { state: repo.state, head: { sha: repo.head } });
      if (path.startsWith('/repos/o/r/collaborators/')) return reply(200, { permission: repo.permission });
      if (path === `/repos/o/r/actions/jobs/${JOB}` && request.method === 'GET') return reply(200, { run_id: RUN, name: 'gate (tribunal)' });
      if (path === `/repos/o/r/actions/runs/${RUN}/jobs`) {
        if (repo.crowded && url.searchParams.get('page') !== '2') {
          return reply(200, { jobs: Array.from({ length: 100 }, (_, id) => ({ id, name: `gate (${id})` })) });
        }
        return reply(200, { jobs: [{ id: 1, name: 'gate (site)' }, { id: repo.latestJob, name: 'gate (tribunal)' }] });
      }
      if (path === `/repos/o/r/actions/runs/${RUN}`) {
        if (repo.pushed) repo.head = repo.pushed;
        const status = repo.statuses.length > 1 ? repo.statuses.shift() : repo.statuses[0];
        return reply(200, { status, run_attempt: repo.attempt });
      }
      if (path === `/repos/o/r/actions/jobs/${repo.latestJob}/rerun`) {
        if (repo.refusals) {
          repo.refusals -= 1;
          return reply(403, { message: 'This workflow is already running' });
        }
        return reply(201, {});
      }
      if (path === '/repos/o/r/issues/7/comments' && repo.endless) {
        return reply(200, Array.from({ length: 100 }, (_, id) => ({ id, body: 'a reviewer said something', user: { type: 'User' } })));
      }
      if (path === '/repos/o/r/issues/7/comments') return reply(200, [{ id: 1, body: 'a reviewer said something', user: { type: 'User' } }, repo.comment]);
      if (path === '/repos/o/r/issues/comments/9') {
        if (request.method === 'PATCH') repo.comment.body = (JSON.parse(text) as { body: string }).body;
        return reply(200, repo.comment);
      }
      return reply(404, { message: 'Not Found' });
    });
  });
  servers.push(server);
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  repo.url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return repo;
}

/** What the job checked out: by default the merge the run tests, which is `GITHUB_SHA`. */
export const checkedOut = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).trim();

export async function tick(
  repo: Repo,
  command: readonly string[],
  event: unknown,
  env: Record<string, string> = {},
): Promise<{ code: number | null; out: string; outputs: string }> {
  const dir = await mkdtemp(join(tmpdir(), 'va-tick-'));
  made.push(dir);
  const eventPath = join(dir, 'event.json');
  const outputs = join(dir, 'output');
  await writeFile(eventPath, JSON.stringify(event), 'utf8');
  await writeFile(outputs, '', 'utf8');
  const child = spawn('node', [SCRIPT, ...command], {
    cwd: ROOT,
    env: {
      PATH: process.env['PATH'],
      // Where a container job keeps git's trust in the checkout, as a runner passes it.
      HOME: process.env['HOME'],
      GITHUB_API_URL: repo.url,
      GITHUB_GRAPHQL_URL: `${repo.url}/graphql`,
      GITHUB_REPOSITORY: 'o/r',
      GITHUB_TOKEN: 'token',
      GITHUB_EVENT_PATH: eventPath,
      GITHUB_OUTPUT: outputs,
      GITHUB_SHA: checkedOut,
      VARIANCE_TICK_POLL_SECONDS: '0',
      ...env,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let out = '';
  child.stdout.on('data', (chunk: Buffer) => {
    out += chunk.toString('utf8');
  });
  child.stderr.on('data', (chunk: Buffer) => {
    out += chunk.toString('utf8');
  });
  const code = await new Promise<number | null>((done) => child.on('close', done));
  return { code, out, outputs: await readFile(outputs, 'utf8') };
}

/** The event GitHub sends when `sender` edits the comment from `from` to the comment's body. */
export function edited(repo: Repo, from: string, sender = { login: 'ana', type: 'User' }) {
  return {
    action: 'edited',
    changes: { body: { from } },
    comment: repo.comment,
    issue: { number: 7, pull_request: {} },
    sender,
  };
}

export const rerun = `POST /repos/o/r/actions/jobs/${JOB}/rerun`;
