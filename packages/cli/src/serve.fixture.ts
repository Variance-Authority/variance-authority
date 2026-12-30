import { execFile, spawn } from 'node:child_process';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import type { RunReport } from '@variance-authority/report';

/**
 * A spawned `variance serve`, asked over its stdin and stdout as an agent asks
 * it, for the tests that check what the mounted server answers.
 */

export const BIN = fileURLToPath(new URL('../dist/bin.js', import.meta.url));

/** A run report with one unchanged subject, the report every checkout here starts from. */
export const REPORT: RunReport = {
  runVersion: 1,
  at: '2026-08-01T10:00:00.000Z',
  identity: {
    renderer: 'playwright-chromium',
    engine: 'chromium@131.0.0',
    platform: 'darwin/arm64',
    deviceScaleFactor: 1,
    fonts: [],
  },
  retention: 'ephemeral',
  observations: [{ subject: 'page/home', verdict: 'unchanged' }],
  notObserved: [],
  findings: [],
};

export interface Answer {
  readonly content: readonly { readonly text: string }[];
  readonly isError?: boolean;
}

/**
 * The config every checkout here serves from, with `more` over its defaults: a share, a review deployment, a carried report.
 * No daemon, so what a server answers is its own reading, on a laptop as in CI.
 */
export async function writeConfig(checkout: string, more: Readonly<Record<string, unknown>> = {}): Promise<void> {
  await writeFile(
    join(checkout, 'variance.config.json'),
    JSON.stringify({
      project: 'mounted',
      profile: 'chromium',
      viewport: { width: 256, height: 96, deviceScaleFactor: 1, colorScheme: 'light' },
      retention: 'ephemeral',
      subjects: { kind: 'collector', collector: 'collector/index.mjs' },
      fonts: ['Arial/600/normal/system'],
      report: 'report.json',
      daemon: false,
      ...more,
    }),
  );
}

export async function git(cwd: string, ...args: string[]): Promise<string> {
  return (await promisify(execFile)('git', args, { cwd })).stdout.trim();
}

/** One request on a connection of its own, closed once it is answered. */
export async function ask<Result>(method: string, params: Record<string, unknown> | undefined, cwd: string): Promise<Result> {
  const server = session(cwd);
  try {
    return await server.request<Result>(method, params);
  } finally {
    server.close();
  }
}

/**
 * One `variance serve` process, asked one request at a time over the life of
 * the connection, as an agent asks it.
 */
export function session(cwd: string, variables: Readonly<Record<string, string>> = {}): {
  request<Result>(method: string, params?: Record<string, unknown>): Promise<Result>;
  close(): void;
} {
  const child = spawn(process.execPath, [BIN, 'serve'], {
    cwd,
    stdio: ['pipe', 'pipe', 'pipe'],
    env: { ...process.env, ...variables, NO_COLOR: '1', VARIANCE_AUTHORITY_CACHE: join(cwd, 'cache') },
  });
  const waiting = new Map<number, { resolve(result: unknown): void; reject(error: Error): void }>();
  let ended: Error | undefined;
  let next = 0;
  let buffer = '';
  let said = '';
  child.stderr.setEncoding('utf8');
  child.stderr.on('data', (chunk: string) => {
    said += chunk;
  });
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', (chunk: string) => {
    buffer += chunk;
    for (let end = buffer.indexOf('\n'); end !== -1; end = buffer.indexOf('\n')) {
      const line = buffer.slice(0, end);
      buffer = buffer.slice(end + 1);
      if (line.trim() === '') continue;
      const response = JSON.parse(line) as { readonly id?: number; readonly result?: unknown; readonly error?: { readonly message: string } };
      const pending = response.id === undefined ? undefined : waiting.get(response.id);
      if (pending === undefined) continue;
      waiting.delete(response.id!);
      if (response.error !== undefined) pending.reject(new Error(response.error.message));
      else pending.resolve(response.result);
    }
  });
  const end = (error: Error): void => {
    ended = error;
    for (const pending of waiting.values()) pending.reject(error);
    waiting.clear();
  };
  child.on('error', end);
  // `close` rather than `exit`, so everything the server wrote to stderr has been read.
  child.on('close', (code) => end(new Error(`the server exited with ${String(code)} before answering: ${said}`)));

  return {
    request<Result>(method: string, params?: Record<string, unknown>): Promise<Result> {
      if (ended !== undefined) return Promise.reject(ended);
      next += 1;
      const id = next;
      const answer = new Promise<Result>((resolve, reject) => {
        waiting.set(id, { resolve: resolve as (result: unknown) => void, reject });
      });
      child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
      return answer;
    },
    close(): void {
      child.kill();
    },
  };
}
