// compass: variance-authority.reach.journey
/**
 * What became of the journey a request owed the service, from what the browser
 * said of it.
 *
 * An adopter's page decides whether the journey goes along, and not its jar:
 * `credentials: 'omit'` leaves it behind, and so does a plain `fetch` to the
 * service from another port. A route may put back an id it kept from another
 * spec's test, so each is compared by value.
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
