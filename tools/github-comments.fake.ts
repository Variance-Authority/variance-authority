import { closeServers, served } from './served.fake.js';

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

/** Closes every GitHub this file's checks opened. */
export const closeGithubs = closeServers;

/** A GitHub that knows one pull request, number 7, and the comments on it. */
export async function github(comments: Comment[] = []): Promise<Pull> {
  const pull: Pull = { comments, calls: [], url: '' };
  let next = 100;
  pull.url = await served(({ method, url, text }, reply) => {
    pull.calls.push(`${method} ${url.pathname}`);
    if (method === 'GET' && url.pathname === '/repos/o/r/issues/7/comments') {
      const page = Number(url.searchParams.get('page') ?? '1');
      const size = Number(url.searchParams.get('per_page') ?? '30');
      return reply(200, pull.comments.slice((page - 1) * size, page * size).map(addressed));
    }
    if (pull.readOnly === true) return reply(403, { message: 'Resource not accessible by integration' });
    if (method === 'POST' && url.pathname === '/repos/o/r/issues/7/comments') {
      const created = { id: next++, body: (JSON.parse(text) as { body: string }).body };
      pull.comments.push(created);
      return reply(201, addressed(created));
    }
    const patched = /^\/repos\/o\/r\/issues\/comments\/(\d+)$/.exec(url.pathname);
    const target = pull.comments.find((comment) => comment.id === Number(patched?.[1]));
    if (method === 'PATCH' && target !== undefined) {
      target.body = (JSON.parse(text) as { body: string }).body;
      return reply(200, addressed(target));
    }
    return reply(404, { message: 'Not Found' });
  });
  return pull;
}
