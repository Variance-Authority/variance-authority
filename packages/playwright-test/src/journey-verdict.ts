// compass: variance-authority.reach.journey
/**
 * When a spec's record can be believed whole: the one place that says it. The
 * listeners hand over what they saw, and say nothing of what it means.
 *
 * An adopter's page decides whether the journey goes along, and not its jar:
 * `credentials: 'omit'` leaves it behind, and so does a plain `fetch` to the
 * service from another port. A route may put back an id it kept from another
 * spec's test, so each is compared by value. What no request tells is a `Seen`,
 * believed only where it proves that nothing left without the journey.
 */

import type { MintedJourney } from '@variance-authority/sense/journal';
import { cookieIn } from '@variance-authority/wire';
import type { sourceOf } from './requests.js';

/** What is known of a request so far; what the browser has not said is absent. */
export interface SeenRequest {
  readonly address: string;
  readonly cookie?: string | undefined;
  readonly source?: Awaited<ReturnType<typeof sourceOf>>;
}

/**
 * `carried` one of `journeys`, `unowed` where it went to no host of theirs, or
 * `unsent`. All else is `lost`: only proof that nothing left clears a request
 * without the journey, and a header kept back, a service worker's answer and no
 * answer prove nothing.
 */
export function verdictOf({ address, cookie, source }: SeenRequest, journeys: readonly (MintedJourney | undefined)[]): 'carried' | 'unowed' | 'unsent' | 'lost' {
  const { hostname } = new URL(address);
  const owed = journeys
    .map((journey) => journey?.cookies.filter(({ url }) => new URL(url).hostname === hostname) ?? [])
    .filter((cookies) => cookies.length > 0);
  if (owed.length === 0) return 'unowed';
  // Read as the service reads it, so both agree on whether it was carried.
  if (owed.some((cookies) => cookies.every(({ name, value }) => cookieIn(cookie, name) === value))) return 'carried';
  return source === 'unsent' || source === 'cached' ? 'unsent' : 'lost';
}

type Cookies = readonly { readonly name: string; readonly value: string }[];

/** What a listener saw beside the requests, any of which can hide one that left without the journey. */
export type Seen =
  /** A WebSocket to `address` from a page showing `frames`; `off` where the journey came off before its handshake was known to be through. */
  | { readonly of: 'socket'; readonly address: string; readonly frames: readonly string[]; readonly off: boolean; readonly journeys: readonly (MintedJourney | undefined)[] }
  /** The service workers of a context the journey is off. */
  | { readonly of: 'service workers'; readonly count: number }
  /** How many calls now read a jar, which takes the journey off, and how many send what it holds. */
  | { readonly of: 'calls'; readonly reading: number; readonly sending: number }
  /** What was put in a jar, and what it holds. */
  | { readonly of: 'jar'; readonly put: Cookies; readonly held: Cookies }
  /** A context that closed: whether the journey was on it, and whether its jar was read last thing. */
  | { readonly of: 'close'; readonly on: boolean; readonly read: boolean }
  /** The specs whose contexts are still open while `owner` runs. */
  | { readonly of: 'open pages'; readonly openers: readonly string[]; readonly owner: string }
  /** A `fetch` through a `request` object, with so many `request` contexts open. */
  | { readonly of: 'request call'; readonly contexts: number }
  /** Whether Playwright told of every context as it was opened. */
  | { readonly of: 'contexts'; readonly told: boolean };

/** A page's site, or a socket's as the page that may open it spells it. */
function siteOf(address: string): string {
  const { protocol, hostname } = new URL(address || 'about:blank');
  return `${protocol.replace('ws', 'http')}//${hostname}`;
}

/** Whether `seen` proves that nothing left without the journey. */
export function believed(seen: Seen): boolean {
  switch (seen.of) {
    case 'socket':
      // Nothing says which cookies a handshake took, nor which frame opened it: the browser
      // sends them along for certain only where every frame is of the socket's own site.
      return verdictOf(seen, seen.journeys) !== 'lost' || (!seen.off && seen.frames.every((frame) => siteOf(frame) === siteOf(seen.address)));
    case 'service workers':
      // Not every Playwright announces what one asks for.
      return seen.count === 0;
    case 'calls':
      // `context.request` sends what the jar holds, and no page announces it.
      return seen.reading === 0 || seen.sending === 0;
    case 'jar':
      // An application that clears its cookies at logout drops the journey, and a call
      // of `context.request` or a socket that leaves then is announced without its cookies.
      return seen.put.every(({ name, value }) => seen.held.some((held) => held.name === name && held.value === value));
    case 'close':
      return !seen.on || seen.read;
    case 'open pages':
      // Such a page shows what its opener asked for, and nothing says whether `owner` reads it.
      return seen.openers.every((opener) => opener === seen.owner);
    case 'request call':
      // `context.request` makes the same call and is not told apart: with none
      // of the other kind open it is the only one there is.
      return seen.contexts === 0;
    case 'contexts':
      return seen.told;
  }
}
