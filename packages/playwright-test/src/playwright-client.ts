// compass: variance-authority.reach.journey
/**
 * Playwright's own client, as its trace recorder hears it.
 *
 * The public `browser.on('context')` is not enough: `newContext` resolves
 * without waiting for it, so whatever it starts races the context's first page,
 * and nothing is heard before a context closes. One client serves every browser
 * type, context and `request` of a Playwright, so whichever of them is asked,
 * the same one answers.
 */

import type { BrowserContext } from '@playwright/test';

type Headers = readonly { readonly name: string; readonly value: string }[];

/** One API call as it is sent: the kind of object it is made on, its method, and what a `fetch` or a `setExtraHTTPHeaders` says. */
export interface ApiCall {
  readonly type?: string;
  readonly method: string;
  readonly params?: { readonly url?: string; readonly headers?: Headers };
}

/** What a listener is told. Playwright waits for what a `run` returns, and for nothing of what an `on` does. */
export interface ClientListener {
  readonly runAfterCreateBrowserContext?: (context: BrowserContext) => Promise<void>;
  readonly runBeforeCloseBrowserContext?: (context: BrowserContext) => Promise<void>;
  readonly runAfterCreateRequestContext?: (context: object) => Promise<void>;
  readonly runBeforeCloseRequestContext?: (context: object) => Promise<void>;
  /** Before the call is sent. */
  readonly onApiCallBegin?: (call: object, sent: ApiCall) => void;
  /** Once it settled. */
  readonly onApiCallEnd?: (call: object) => void;
}

export interface Client {
  readonly addListener: (listener: ClientListener) => void;
  readonly removeListener: (listener: ClientListener) => void;
}

/** The client behind `owner`, a `playwright`, a browser type or a context, or none where it lets nobody listen, as a test's stand-in. */
export function clientOf(owner: object): Client | undefined {
  return (owner as { readonly _instrumentation?: Client })._instrumentation;
}

/** The headers `context` was opened with, which its pages' requests and its API calls get. */
export function headersOf(context: BrowserContext): Headers {
  return (context as { readonly _options?: { readonly extraHTTPHeaders?: Headers } })._options?.extraHTTPHeaders ?? [];
}

/** Have `client` tell `listener`, where there is one, until the function returned is called. */
export function hear(client: Client | undefined, listener: ClientListener): () => void {
  client?.addListener(listener);
  return () => client?.removeListener(listener);
}
