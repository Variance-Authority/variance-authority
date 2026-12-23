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

/**
 * What asking for a token met. `no-permission` is the job's own, so every job of
 * the workflow meets it alike; the others are one request's, and the next job may
 * be given a token.
 */
export type TokenOutcome =
  | { readonly kind: 'no-permission' }
  | { readonly kind: 'unreadable' }
  | { readonly kind: 'answered'; readonly response: Response }
  | { readonly kind: 'failed'; readonly error: unknown };

/** No token, and what was met instead; what that means is the caller's to say. */
export class TokenMiss extends OperatorError {
  readonly met: TokenOutcome;
  /** What was asked for, and for which field: how every message about it opens. */
  readonly asked: string;

  constructor(met: TokenOutcome, asked: string, said: string, options?: ErrorOptions) {
    super(said, options);
    this.name = 'TokenMiss';
    this.met = met;
    this.asked = asked;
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
): (signal?: AbortSignal) => Promise<string> {
  const { env = process.env, fetch = globalThis.fetch, now = Date.now } = options;
  const asked = `\`${field}\`: asking the runner for a token`;
  let held: { readonly value: string; readonly until: number } | undefined;

  return async (signal) => {
    if (held !== undefined && now() < held.until - EXPIRY_MARGIN_MS) return held.value;

    const address = env['ACTIONS_ID_TOKEN_REQUEST_URL'];
    const bearer = env['ACTIONS_ID_TOKEN_REQUEST_TOKEN'];
    if (address === undefined || bearer === undefined) {
      throw new TokenMiss(
        { kind: 'no-permission' },
        asked,
        `\`${field}\` is a GitHub Actions credential and this job has none to ask for. ` +
          "Add `id-token: write` to the workflow's `permissions`",
      );
    }

    const url = new URL(address);
    url.searchParams.set('audience', audience);
    let response: Response;
    let body: string | undefined;
    try {
      response = await fetch(url, { headers: { authorization: `Bearer ${bearer}` }, ...(signal !== undefined ? { signal } : {}) });
      if (response.ok) body = await response.text();
    } catch (error) {
      const why = error instanceof Error ? error.message : String(error);
      throw new TokenMiss({ kind: 'failed', error }, asked, `${asked}: ${why}`, { cause: error });
    }
    if (body === undefined) {
      throw new TokenMiss({ kind: 'answered', response }, asked, `${asked}: HTTP ${response.status}`);
    }

    try {
      const { value } = JSON.parse(body) as { readonly value: string };
      held = { value, until: expiryOf(value) };
    } catch (error) {
      throw new TokenMiss({ kind: 'unreadable' }, asked, `${asked}: the answer holds no token that reads`, { cause: error });
    }
    return held.value;
  };
}

function expiryOf(token: string): number {
  const payload = token.split('.')[1] ?? '';
  const { exp } = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as { readonly exp: number };
  return exp * 1000;
}
