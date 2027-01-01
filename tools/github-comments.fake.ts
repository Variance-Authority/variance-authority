import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

/**
 * A GitHub that keeps one pull request's comments in memory, for the checks
 * that post to it: the posters on their own, and the action's steps around them.
 */

export interface Comment {
  id: number;
  body: string;
}

/** A review comment: where it was put, as the request that made it said. */
export interface ReviewComment extends Comment {
  path: string;
  commit_id: string;
  line?: number;
  start_line?: number;
  side?: string;
  start_side?: string;
  subject_type?: string;
  in_reply_to_id?: number;
}

export interface Pull {
  comments: Comment[];
  /** What a reviewer wrote on the diff, apart from the conversation above. */
  review: ReviewComment[];
  state: 'open' | 'closed';
  /** The commit the branch is at now. */
  head: string;
  /** The diff. A file too large to show has no `patch`. */
  files: { filename: string; patch?: string }[];
  calls: string[];
  url: string;
  /** Answers every write 403, as GitHub answers a fork's read-only token. */
  readOnly?: boolean;
  /** Answers the list of files 500, as GitHub does for a diff it cannot make in time. */
  withheld?: boolean;
  /** Comments listed and then refused an edit: deleted in between, or another identity's. */
  locked?: number[];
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
  const pull: Pull = { comments, review: [], state: 'open', head: 'head', files: [], calls: [], url: '' };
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
      const lists: Record<string, readonly unknown[]> = {
        '/repos/o/r/issues/7/comments': pull.comments.map(addressed),
        '/repos/o/r/pulls/7/comments': pull.review,
        '/repos/o/r/pulls/7/files': pull.files,
      };
      if (pull.withheld === true && url.pathname.endsWith('/files')) return reply(500, { message: 'Server Error' });
      const listed = lists[url.pathname];
      if (request.method === 'GET' && listed !== undefined) {
        const page = Number(url.searchParams.get('page') ?? '1');
        const size = Number(url.searchParams.get('per_page') ?? '30');
        return reply(200, listed.slice((page - 1) * size, page * size));
      }
      if (request.method === 'GET' && url.pathname === '/repos/o/r/pulls/7') return reply(200, { state: pull.state, head: { sha: pull.head } });
      if (pull.readOnly === true) return reply(403, { message: 'Resource not accessible by integration' });
      if (request.method === 'POST' && url.pathname === '/repos/o/r/issues/7/comments') {
        const created = { id: next++, body: (JSON.parse(text) as { body: string }).body };
        pull.comments.push(created);
        return reply(201, addressed(created));
      }
      if (request.method === 'POST' && url.pathname === '/repos/o/r/pulls/7/comments') {
        const created = { id: next++, ...(JSON.parse(text) as Omit<ReviewComment, 'id'>) };
        if (!pull.files.some(({ filename }) => filename === created.path)) return reply(422, { message: 'Validation Failed' });
        pull.review.push(created);
        return reply(201, created);
      }
      const patched = /^\/repos\/o\/r\/(issues|pulls)\/comments\/(\d+)$/.exec(url.pathname);
      const kept: Comment[] = patched?.[1] === 'pulls' ? pull.review : pull.comments;
      const target = kept.find((comment) => comment.id === Number(patched?.[2]));
      if (request.method === 'PATCH' && target !== undefined && pull.locked?.includes(target.id) !== true) {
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
