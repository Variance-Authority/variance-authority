import { OperatorError } from './exit.js';

/**
 * The credential a GitHub Actions job already has: a token the runner signs for one
 * audience, so a repository stores no secret to push with.
 *
 * Fetched when it is used, because a run that never pushes has no reason to need the
 * permission, and kept until it nears its expiry, because a long run outlives one
 * token. A job without `id-token: write` has neither variable, and that absence is the
 * one thing a person has to fix, so the refusal comes before the first request and
 * names the line.
 */

/** A token this close to its expiry could lapse on the wire, so it is replaced first. */
const EXPIRY_MARGIN_MS = 60_000;

/** How long the runner is waited for: as long as the share itself is. */
const ANSWER_MS = 60_000;

/**
 * No token, and which way it was missed. `unconfigured` is the job's own
 * permissions, so every job of the workflow reads it alike; the others are one
 * request's outcome, and the next job may be given a token.
 */
export class TokenMiss extends OperatorError {
  readonly miss: 'unconfigured' | 'refused' | 'unreachable' | 'unreadable';

  constructor(miss: TokenMiss['miss'], said: string, options?: ErrorOptions) {
    super(said, options);
    this.name = 'TokenMiss';
    this.miss = miss;
  }
}

export interface GithubActionsTokenOptions {
  readonly env?: Readonly<Record<string, string | undefined>>;
  readonly fetch?: typeof globalThis.fetch;
  readonly now?: () => number;
}

export function githubActionsToken(
  audience: string,
  field: string,
  options: GithubActionsTokenOptions = {},
): () => Promise<string> {
  const { env = process.env, fetch = globalThis.fetch, now = Date.now } = options;
  let held: { readonly value: string; readonly until: number } | undefined;

  return async () => {
    if (held !== undefined && now() < held.until - EXPIRY_MARGIN_MS) return held.value;

    const address = env['ACTIONS_ID_TOKEN_REQUEST_URL'];
    const bearer = env['ACTIONS_ID_TOKEN_REQUEST_TOKEN'];
    if (address === undefined || bearer === undefined) {
      throw new TokenMiss(
        'unconfigured',
        `\`${field}\` is a GitHub Actions credential and this job has none to ask for. ` +
          "Add `id-token: write` to the workflow's `permissions`",
      );
    }

    const url = new URL(address);
    url.searchParams.set('audience', audience);
    let response: Response;
    let body: string;
    try {
      response = await fetch(url, { headers: { authorization: `Bearer ${bearer}` }, signal: AbortSignal.timeout(ANSWER_MS) });
      body = await response.text();
    } catch (error) {
      throw new TokenMiss('unreachable', `\`${field}\`: the runner did not answer when asked for a token: ${(error as Error).message}`, { cause: error });
    }
    if (!response.ok) {
      throw new TokenMiss(
        response.status >= 500 || response.status === 408 || response.status === 429 ? 'unreachable' : 'refused',
        `\`${field}\`: the runner answered ${response.status} when asked for a token`,
      );
    }

    try {
      const { value } = JSON.parse(body) as { readonly value: string };
      held = { value, until: expiryOf(value) };
    } catch (error) {
      throw new TokenMiss('unreadable', `\`${field}\`: the runner answered with no token that reads`, { cause: error });
    }
    return held.value;
  };
}

function expiryOf(token: string): number {
  const payload = token.split('.')[1] ?? '';
  const { exp } = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as { readonly exp: number };
  return exp * 1000;
}
