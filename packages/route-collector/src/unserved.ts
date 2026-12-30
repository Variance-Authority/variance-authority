import { operatorError } from './operator.js';

/**
 * The application is not running at the address the run opened.
 *
 * The browser reports the address it was sent to and not the one a redirect
 * led to, so the message allows for both.
 */
export function unserved(url: string, cause: Error): Error {
  return operatorError(
    `nothing is listening at ${new URL(url).origin}, or at the address it redirects to: the ` +
      `browser was refused the connection to ${url}. Start the application, then run this again`,
    { cause },
  );
}

/** Whether every one of these addresses is on the server that `url` is on. */
export function onOneServer(url: string, addresses: readonly string[]): boolean {
  const { origin } = new URL(url);
  return addresses.every((address) => URL.canParse(address) && new URL(address).origin === origin);
}
