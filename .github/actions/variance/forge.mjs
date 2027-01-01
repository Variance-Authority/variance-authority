// The GitHub API as the action's scripts speak it: one request, one GraphQL query,
// and a walk of a list page by page. No SDK, for the reason `post-comment.mjs` gives.
//
// What a failure means is the caller's. A comment the token may not write is a
// warning to the poster and a failed tick to `tick.mjs`, so `refused` and `fail`
// are parameters: without them, a failure throws.

import { readFileSync } from 'node:fs';

const API_VERSION = '2022-11-28';

export const PER_PAGE = 100;

/**
 * Pages of a list this will read before refusing to guess.
 *
 * A pull request with more than five thousand comments is pathological, and the
 * important part is what happens at the boundary: this stops and says so rather
 * than concluding "no such comment". That conclusion posts a duplicate, or drops
 * a tick, which is the silent-failure shape the whole design is arranged against.
 */
const MAX_PAGES = 50;

export function note(message) {
  process.stdout.write(`variance: ${message}\n`);
}

// Annotations go to stdout. The runner's command parser is documented against a
// step's standard output, and one written to stderr is at best an undocumented
// convenience: a message that renders as an annotation on one runner version and
// as grey log text on the next is a message nobody sees.
export function warn(message) {
  process.stdout.write(`::warning::variance: ${message}\n`);
}

/** `refused` for a poster: almost always a token that cannot write here. */
export function refused(method, url, status) {
  // A warning, because a contributor cannot fix a fork's read-only token, and the
  // verdict still reaches the pull request as the check's exit code. This action
  // does not use `pull_request_target`, which hands a fork's code a writable token.
  warn(
    `${method} ${url} was refused (${status}). The token cannot write here. ` +
      'A `pull_request` run from a fork gets a read-only token; what the comment would have said is still in the run.',
  );
  process.exit(0);
}

/** Say a line whose level was decided elsewhere. */
export const say = ({ level, text }) => ({ note, warn })[level](text);

/**
 * Whether a script of the action wrote `comment` under `marker`: every body it
 * writes starts with its marker. A person who quotes one has it further in.
 */
export function carries(comment, marker) {
  return typeof comment?.body === 'string' && comment.body.startsWith(marker);
}

/** The event the workflow run answers, as GitHub wrote it. */
export const event = () => JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8'));

/** The repository the run is for, as a GraphQL query names it. */
export const repositoryNamed = () => {
  const [owner, name] = process.env['GITHUB_REPOSITORY'].split('/');
  return { owner, name };
};

/** `answer` is the request's `method` and the `status` it got, for a caller that tells failures apart. */
const thrown = (message, answer) => {
  throw Object.assign(new Error(message), answer);
};

export function forge({ refused, fail = thrown } = {}) {
  const api = (process.env['GITHUB_API_URL'] ?? 'https://api.github.com').replace(/\/+$/, '');
  const repository = `${api}/repos/${process.env['GITHUB_REPOSITORY']}`;

  async function send(method, url, payload) {
    let response;
    try {
      response = await fetch(url, {
        method,
        headers: {
          authorization: `Bearer ${process.env['GITHUB_TOKEN']}`,
          accept: 'application/vnd.github+json',
          'x-github-api-version': API_VERSION,
          'user-agent': 'variance-authority-action',
          ...(payload === undefined ? {} : { 'content-type': 'application/json' }),
        },
        ...(payload === undefined ? {} : { body: JSON.stringify(payload) }),
      });
    } catch (error) {
      fail(`${method} ${url} could not be sent: ${error instanceof Error ? error.message : String(error)}`);
    }

    if (refused && (response.status === 403 || response.status === 404)) {
      return refused(method, url, response.status);
    }
    if (!response.ok) fail(`${method} ${url} failed: ${response.status} ${await response.text()}`, { method, status: response.status });

    const text = await response.text();
    return text === '' ? undefined : JSON.parse(text);
  }

  const request = (method, path, payload) => send(method, `${repository}/${path}`, payload);

  /** `{ data, errors }`: GraphQL answers a query it refuses with 200, so its `errors` are the caller's to read. */
  const graphql = (query, variables) =>
    send('POST', process.env['GITHUB_GRAPHQL_URL'] ?? 'https://api.github.com/graphql', { query, variables });

  /** Every page of the list at `path`, or a failure: never an early "that was all". */
  async function* pages(path) {
    for (let page = 1; page <= MAX_PAGES; page += 1) {
      const entries = await request('GET', `${path}?per_page=${PER_PAGE}&page=${page}`);
      if (!Array.isArray(entries)) fail(`${path} returned ${typeof entries}, not a list`);
      yield entries;
      if (entries.length < PER_PAGE) return;
    }
    fail(`${path} holds more than ${MAX_PAGES * PER_PAGE} entries. Refusing to conclude that what was looked for is not there.`);
  }

  /** Whether the pull request is open and still at `head`. */
  async function currentHead(number, head) {
    const pull = await request('GET', `pulls/${number}`);
    return pull.state === 'open' && pull.head.sha === head;
  }

  return { request, graphql, pages, currentHead };
}
