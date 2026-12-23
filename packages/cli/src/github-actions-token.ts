import { OperatorError } from './exit.js';

/**
 * The credential a GitHub Actions job already has: a token the runner signs for one
 * audience, so a repository stores no secret to push with.
 *
 * Fetched when it is used, because a run that never pushes has no reason to need the
 * permission, and kept until it nears its expiry, because a long run outlives one
 * token. Whether the job may ask at all is the config's to check, as it checks an
 * unset variable, so this starts from what the runner gave the job.
 */

/** A token this close to its expiry could lapse on the wire, so it is replaced first. */
const EXPIRY_MARGIN_MS = 60_000;

/** What the runner gives a job that has `id-token: write`: where to ask, and as whom. */
interface TokenRunner {
  readonly address: string;
  readonly bearer: string;
}

export interface GithubActionsTokenOptions {
  readonly fetch?: typeof globalThis.fetch;
  readonly now?: () => number;
}

export function githubActionsToken(
  audience: string,
  field: string,
  options: GithubActionsTokenOptions = {},
): (runner: TokenRunner) => Promise<string> {
  const { fetch = globalThis.fetch, now = Date.now } = options;
  let held: { readonly value: string; readonly until: number } | undefined;

  return async ({ address, bearer }) => {
    if (held !== undefined && now() < held.until - EXPIRY_MARGIN_MS) return held.value;

    const url = new URL(address);
    url.searchParams.set('audience', audience);
    const response = await fetch(url, { headers: { authorization: `Bearer ${bearer}` } });
    if (!response.ok) {
      throw new OperatorError(`\`${field}\`: the runner answered ${response.status} when asked for a token`);
    }

    const { value } = (await response.json()) as { readonly value: string };
    held = { value, until: expiryOf(value) };
    return value;
  };
}

function expiryOf(token: string): number {
  const payload = token.split('.')[1] ?? '';
  const { exp } = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as { readonly exp: number };
  return exp * 1000;
}
