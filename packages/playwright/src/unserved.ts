import { operatorError } from './operator.js';

/**
 * The error for an address nothing listens at, or `undefined` when the
 * navigation to it failed another way.
 *
 * Playwright gives a failed navigation no code, only Chromium's own name for
 * the failure inside the message. The browser reports the address it was sent
 * to and not the one a redirect led to, so the message allows for both.
 *
 * @param start what the operator has to start, as the message names it
 */
export function unserved(url: string, start: string, error: unknown): Error | undefined {
  if (!(error instanceof Error) || !error.message.includes('net::ERR_CONNECTION_REFUSED')) return undefined;
  return operatorError(
    `nothing is listening at ${new URL(url).origin}, or at the address it redirects to: the ` +
      `browser was refused the connection to ${url}. Start ${start}, then run this again`,
    { cause: error },
  );
}
