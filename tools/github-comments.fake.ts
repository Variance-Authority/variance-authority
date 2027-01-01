import { closeServers, served } from './served.fake.js';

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
  /** Answers the list of files 403, as GitHub does for a token without `pull-requests`. */
  unreadable?: boolean;
  /**
   * What makes the base branch hold a merge until every conversation is resolved.
   * `unknown` refuses both questions, as GitHub does for a token that may not ask.
   */
  resolution?: 'ruleset' | 'protection' | 'unknown';
}

/** The base branch a check's event names, which the fake answers the rules of. */
export const BASE = 'release/1.x';

/** A comment as GitHub answers with it: the address beside what was stored. */
const addressed = (comment: Comment) => ({ ...comment, html_url: `https://github.test/o/r/pull/7#issuecomment-${comment.id}` });

/** Closes every GitHub this file's checks opened. */
export const closeGithubs = closeServers;

/** A GitHub that knows one pull request, number 7, and the comments on it. */
export async function github(comments: Comment[] = []): Promise<Pull> {
  const pull: Pull = { comments, review: [], state: 'open', head: 'head', files: [], calls: [], url: '' };
  let next = 100;
  pull.url = await served(({ method, url, text }, reply) => {
    pull.calls.push(`${method} ${url.pathname}`);
    const lists: Record<string, readonly unknown[]> = {
      '/repos/o/r/issues/7/comments': pull.comments.map(addressed),
      '/repos/o/r/pulls/7/comments': pull.review,
      '/repos/o/r/pulls/7/files': pull.files,
    };
    if (pull.withheld === true && url.pathname.endsWith('/files')) return reply(500, { message: 'Server Error' });
    if (pull.unreadable === true && url.pathname.endsWith('/files')) return reply(403, { message: 'Resource not accessible by integration' });
    if (url.pathname === `/repos/o/r/rules/branches/${encodeURIComponent(BASE)}`) {
      if (pull.resolution === 'unknown') return reply(403, { message: 'Resource not accessible by integration' });
      const required = pull.resolution === 'ruleset';
      return reply(200, [{ type: 'deletion' }, { type: 'pull_request', parameters: { required_review_thread_resolution: required } }]);
    }
    if (url.pathname === '/graphql') {
      // GraphQL answers a question it refuses with 200.
      if (pull.resolution === 'unknown') return reply(200, { data: null, errors: [{ message: 'Resource not accessible by integration' }] });
      const { variables } = JSON.parse(text) as { variables: { ref?: string } };
      const rule = { requiresConversationResolution: pull.resolution === 'protection' };
      return reply(200, { data: { repository: { ref: variables.ref === `refs/heads/${BASE}` ? { refUpdateRule: rule } : null } } });
    }
    const listed = lists[url.pathname];
    if (method === 'GET' && listed !== undefined) {
      const page = Number(url.searchParams.get('page') ?? '1');
      const size = Number(url.searchParams.get('per_page') ?? '30');
      return reply(200, listed.slice((page - 1) * size, page * size));
    }
    if (method === 'GET' && url.pathname === '/repos/o/r/pulls/7') return reply(200, { state: pull.state, head: { sha: pull.head } });
    if (pull.readOnly === true) return reply(403, { message: 'Resource not accessible by integration' });
    if (method === 'POST' && url.pathname === '/repos/o/r/issues/7/comments') {
      const created = { id: next++, body: (JSON.parse(text) as { body: string }).body };
      pull.comments.push(created);
      return reply(201, addressed(created));
    }
    if (method === 'POST' && url.pathname === '/repos/o/r/pulls/7/comments') {
      const created = { id: next++, ...(JSON.parse(text) as Omit<ReviewComment, 'id'>) };
      if (!pull.files.some(({ filename }) => filename === created.path)) return reply(422, { message: 'Validation Failed' });
      pull.review.push(created);
      return reply(201, created);
    }
    const patched = /^\/repos\/o\/r\/(issues|pulls)\/comments\/(\d+)$/.exec(url.pathname);
    const kept: Comment[] = patched?.[1] === 'pulls' ? pull.review : pull.comments;
    const target = kept.find((comment) => comment.id === Number(patched?.[2]));
    if (method === 'PATCH' && target !== undefined && pull.locked?.includes(target.id) !== true) {
      target.body = (JSON.parse(text) as { body: string }).body;
      return reply(200, addressed(target));
    }
    return reply(404, { message: 'Not Found' });
  });
  return pull;
}
