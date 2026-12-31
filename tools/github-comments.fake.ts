import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

/**
 * A GitHub that keeps one pull request's comments in memory, for the checks
 * that post to it: the poster on its own, and the action's steps around it.
 */

export interface Comment {
  id: number;
  body: string;
}

export interface Pull {
  comments: Comment[];
  calls: string[];
  url: string;
  /** Answers every write 403, as GitHub answers a fork's read-only token. */
  readOnly?: boolean;
}

/** A comment as GitHub answers with it: the address beside what was stored. */
const addressed = (comment: Comment) => ({ ...comment, html_url: `https://github.test/o/r/pull/7#issuecomment-${comment.id}` });

const servers: Server[] = [];

/** Closes every GitHub this file's checks opened. */
export async function closeGithubs(): Promise<void> {
  for (const server of servers.splice(0)) await new Promise((done) => server.close(done));
}

/** A GitHub that knows one pull request, number 7, and the comments on it. */
export async function github(comments: Comment[] = []): Promise<Pull> {
  const pull: Pull = { comments, calls: [], url: '' };
  let next = 100;
  const server = createServer((request, response) => {
    let text = '';
    request.on('data', (chunk: Buffer) => {
      text += chunk.toString('utf8');
    });
    request.on('end', () => {
      const url = new URL(request.url ?? '/', 'http://localhost');
      pull.calls.push(`${request.method} ${url.pathname}`);
      const reply = (status: number, payload?: unknown) => {
        response.writeHead(status, { 'content-type': 'application/json' });
        response.end(payload === undefined ? undefined : JSON.stringify(payload));
      };
      if (request.method === 'GET' && url.pathname === '/repos/o/r/issues/7/comments') {
        const page = Number(url.searchParams.get('page') ?? '1');
        const size = Number(url.searchParams.get('per_page') ?? '30');
        return reply(200, pull.comments.slice((page - 1) * size, page * size).map(addressed));
      }
      if (pull.readOnly === true) return reply(403, { message: 'Resource not accessible by integration' });
      if (request.method === 'POST' && url.pathname === '/repos/o/r/issues/7/comments') {
        const created = { id: next++, body: (JSON.parse(text) as { body: string }).body };
        pull.comments.push(created);
        return reply(201, addressed(created));
      }
      const patched = /^\/repos\/o\/r\/issues\/comments\/(\d+)$/.exec(url.pathname);
      const target = pull.comments.find((comment) => comment.id === Number(patched?.[1]));
      if (request.method === 'PATCH' && target !== undefined) {
        target.body = (JSON.parse(text) as { body: string }).body;
        return reply(200, addressed(target));
      }
      return reply(404, { message: 'Not Found' });
    });
  });
  servers.push(server);
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  pull.url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return pull;
}
