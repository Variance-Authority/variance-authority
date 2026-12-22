// compass: variance-authority.reach.journey
/**
 * Whether something may have left without the journey, and in which words the
 * run says so. The listeners hand over what they saw, and nothing of what it
 * means.
 *
 * An adopter's page decides whether the journey goes along, and not its jar:
 * `credentials: 'omit'` leaves it behind, and so does a plain `fetch` to the
 * service from another port. A route may put back an id it kept from another
 * spec's test, so each is compared by value. Whatever does not prove that
 * nothing left without the journey is a doubt.
 */

// TODO: a visual run's recorder (packages/route-collector/src/execution.ts) asks none of this, so it
// believes a subject whose page called the service without the journey.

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

type Journeys = readonly (MintedJourney | undefined)[];
type Pairs = readonly { readonly name: string; readonly value: string }[];

/** What a listener saw, any of which can be, or hide, a request that left without the journey. */
export type Seen =
  /** A request a page or a worker of its sent, and all the browser says of it. */
  | ({ readonly of: 'request'; readonly journeys: Journeys } & SeenRequest)
  /** The headers an API call to `address` sets itself, or those its context gives to each, `undefined` where Playwright does not say them. A relative address is the service's. */
  | { readonly of: 'own cookies'; readonly address?: string | undefined; readonly headers: Pairs | undefined; readonly journeys: Journeys }
  /** A WebSocket to `address` from a page showing `frames`; `off` where the journey came off before its handshake was known to be through. */
  | { readonly of: 'socket'; readonly address: string; readonly frames: readonly string[]; readonly off: boolean; readonly journeys: Journeys }
  /** The service workers of a context the journey is off. */
  | { readonly of: 'service workers'; readonly count: number }
  /** How many calls now read a jar, which takes the journey off, and how many send what it holds. */
  | { readonly of: 'calls'; readonly reading: number; readonly sending: number }
  /** What was put in a jar, and what it holds. */
  | { readonly of: 'jar'; readonly put: Pairs; readonly held: Pairs }
  /** A context that closed: whether the journey was on it, and whether its jar was read last thing. */
  | { readonly of: 'close'; readonly on: boolean; readonly read: boolean }
  /** The specs whose contexts are still open while `owner` runs. */
  | { readonly of: 'open pages'; readonly openers: readonly string[]; readonly owner: string }
  /** A `fetch` through a `request` object, with so many `request` contexts open. */
  | { readonly of: 'request call'; readonly contexts: number }
  /** Whether Playwright told of every context as it was opened. */
  | { readonly of: 'contexts'; readonly told: boolean }
  /** Whether Playwright named the fixture that runs, asked while one of ours did. */
  | { readonly of: 'running fixture'; readonly named: boolean }
  /** Whether a worker opened a page for no test, and a test of the spec one of its `own` there. */
  | { readonly of: 'worker page'; readonly opened: boolean; readonly own: boolean };

/**
 * A page's site, or a socket's as the page that may open it spells it. Playwright is not
 * asked: `context.cookies` names the cookie for a socket Chromium sends none with, one
 * opened by a page of another site.
 */
function siteOf(address: string): string {
  const { protocol, hostname } = new URL(address || 'about:blank');
  return `${protocol.replace('ws', 'http')}//${hostname}`;
}

/** An address as the run's output names it: without its query, which may hold a secret. */
function placeOf(address: string): string {
  const { protocol, host, pathname } = new URL(address);
  return `${protocol}//${host}${pathname}`;
}

/** Why `seen` leaves it open that something left without the journey, or nothing where it proves that nothing did. */
export function doubtOf(seen: Seen): string | undefined {
  switch (seen.of) {
    case 'request':
      return verdictOf(seen, seen.journeys) === 'lost' ? `a request to ${placeOf(seen.address)} left without the journey, or nothing says that it carried it` : undefined;
    case 'own cookies': {
      // Playwright adds none of the jar's to a call that has a `Cookie` header.
      const cookie = seen.headers === undefined ? '' : seen.headers.find(({ name }) => name.toLowerCase() === 'cookie')?.value;
      const service = seen.journeys.flatMap((journey) => journey?.cookies ?? [])[0]?.url;
      const address = seen.address ?? '';
      if (cookie === undefined || service === undefined || !URL.canParse(address, service)) return undefined;
      if (verdictOf({ address: new URL(address, service).href, cookie }, seen.journeys) !== 'lost') return undefined;
      return seen.headers === undefined
        ? 'Playwright does not say which headers a context gives an API call, and one may be a `Cookie` header'
        : 'an API call sends its own `Cookie` header, which leaves the journey out';
    }
    case 'socket':
      // Nothing says which cookies a handshake took, nor which frame opened it: the browser
      // sends them along for certain only where every frame is of the socket's own site.
      return verdictOf(seen, seen.journeys) !== 'lost' || (!seen.off && seen.frames.every((frame) => siteOf(frame) === siteOf(seen.address)))
        ? undefined
        : `nothing says that the WebSocket to ${placeOf(seen.address)} carried the journey`;
    case 'service workers':
      // Not every Playwright announces what one asks for.
      return seen.count === 0 ? undefined : 'a service worker may have asked for something while the test read or cleared the cookies';
    case 'calls':
      // It sends what the jar holds, and no page announces it.
      return seen.reading === 0 || seen.sending === 0 ? undefined : 'a call of `context.request` overlapped one that read or cleared the cookies';
    case 'jar':
      // An application that clears its cookies at logout drops the journey, and a call
      // of `context.request` or a socket that leaves then is announced without its cookies.
      return seen.put.every(({ name, value }) => seen.held.some((held) => held.name === name && held.value === value))
        ? undefined
        : 'the journey\'s cookies were removed or replaced';
    case 'close':
      return !seen.on || seen.read ? undefined : 'a browser context closed before its cookies could be checked';
    case 'open pages': {
      // Such a page shows what its opener asked for, and nothing says whether `owner` reads it.
      const others = [...new Set(seen.openers.filter((opener) => opener !== seen.owner))];
      return others.length === 0 ? undefined : `a page opened by ${others.join(', ')} was still open`;
    }
    case 'request call':
      // `context.request` makes the same call and is not told apart: with none
      // of the other kind open it is the only one there is.
      return seen.contexts === 0 ? undefined : 'a call of a `request` context carries no journey';
    case 'contexts':
      return seen.told ? undefined : 'a context may have been opened that Playwright did not tell of';
    case 'running fixture':
      // A worker fixture's request would then be taken for the test's, and only its spec kept for it.
      return seen.named ? undefined : 'Playwright does not say which fixture runs, so a worker fixture\'s requests cannot be told from a test\'s';
    case 'worker page':
      // What the worker's page ran is folded into the specs that minted a journey there. One that
      // minted none has no row to fold it into, and another worker's may speak for it.
      return !seen.opened || seen.own ? undefined : 'its worker opened a page for no test, and no test of the spec opened one there';
  }
}
