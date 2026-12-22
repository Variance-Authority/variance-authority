// compass: variance-authority.reach.journey
/** How a project says which services hear of a journey, and the address its cookies are scoped to. */

import type { TestInfo } from '@playwright/test';

export interface VarianceEventsOptions {
  /**
   * Whether services announce in this run. Defaults to whether
   * `VARIANCE_AUTHORITY_EVENTS` is set, which is also how a service was told, so
   * one line in `webServer.env` configures both ends.
   *
   * False costs nothing at all: no listener, no cookie, and a page that still
   * answers for itself.
   */
  readonly heads?: boolean;
  /**
   * The origin the cookies are scoped to. Defaults to the project's `baseURL`.
   * Same-origin is the filter, so this is also the whole of the decision about
   * which services are ever asked to announce.
   */
  readonly origin?: string;
}

/** The worker's option that holds them, as every fixture that puts a journey on a context reads it. */
export interface VarianceEventsFixture {
  /** How this project listens. The defaults need no configuration. */
  readonly varianceEvents: VarianceEventsOptions;
}

/** `address` where a cookie can be scoped to it: not an empty one, nor `localhost:3000`, whose scheme is `localhost:`. */
export function addressable(address: string | undefined): string | undefined {
  return address !== undefined && URL.canParse(address) && /^https?:$/.test(new URL(address).protocol) ? address : undefined;
}

/** The address a test's or a worker's journey is given, for whoever mints it to judge by {@link addressable}. */
export function journeyOrigin(events: VarianceEventsOptions, { project }: Pick<TestInfo, 'project'>): string | undefined {
  return events.origin ?? project.use.baseURL;
}
