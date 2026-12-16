// compass: variance-authority.reach.crossings
/**
 * The endpoints of the application's own origin each case's pages asked by
 * `fetch` or XHR, and who answered each.
 *
 * The browser knows who answered, and Playwright has it in hand: an answer with
 * no server address was handed to the page by the test or its driver, which may
 * have asked a server itself first, and an answer with one that moved no byte over the network came from the
 * browser's cache. Nothing is patched or routed, since a route turns the cache off.
 *
 * Where an answer does not say, the endpoint is kept without one. A service
 * worker's is one of those. So is an answer with no address for a redirect, or
 * in any engine but Chromium: WebKit gives none for what its cache held.
 *
 * Nothing here waits for an answer, and nothing it does can fail a test.
 */

import type { BrowserContext, Request, Response } from '@playwright/test';
import type { ObservedCase } from '@variance-authority/sense/journal';
import { nameOf } from './requests.js';

type AskedEndpoint = NonNullable<ObservedCase['endpoints']>[number];

export interface AskedEndpoints {
  /** Hear what the pages of `context` ask, for the case `key`, until the function returned is called. */
  readonly follow: (key: string, context: BrowserContext) => () => void;
  /** What {@link ObservedCase.endpoints} carries of a case; absent for one no context was followed for. */
  readonly of: (key: string) => ObservedCase['endpoints'];
}

/** One request, and who answered it once that is known. */
interface Asked {
  readonly method: string;
  readonly path: string;
  answer?: Required<AskedEndpoint>['answer'];
}

/** The endpoints of every case one worker drives, by the key its cases are held under. */
export function askedEndpoints(): AskedEndpoints {
  const cases = new Map<string, Asked[]>();
  return {
    follow: (key, context) => {
      const held = cases.get(key) ?? [];
      cases.set(key, held);
      const out = new WeakMap<Request, Asked>();
      let following = true;
      const onRequest = (request: Request): void => {
        const asked = ownEndpoint(request);
        if (asked === undefined) return;
        out.set(request, asked);
        held.push(asked);
      };
      const onResponse = (response: Response): void => {
        const asked = out.get(response.request());
        if (asked === undefined) return;
        // A case that ended, or a context closed, before it was said who answered leaves that not known.
        answerOf(response, context).then((answer) => { if (following && answer !== undefined) asked.answer = answer; }, () => {});
      };
      context.on('request', onRequest);
      context.on('response', onResponse);
      return () => {
        following = false;
        context.off('request', onRequest);
        context.off('response', onResponse);
      };
    },
    of: (key) => {
      const held = cases.get(key);
      if (held === undefined) return undefined;
      const spelled = ({ method, path }: Asked) => `${method} ${path}`;
      const known = new Set(held.filter(({ answer }) => answer !== undefined).map(spelled));
      // One row for each who answered it, and one with nobody only where nobody is known to have.
      const rows = new Map(held.filter((asked) => asked.answer !== undefined || !known.has(spelled(asked))).map((asked) => [`${asked.answer} ${spelled(asked)}`, asked]));
      return [...rows.values()].map((asked) => ({ ...asked }));
    },
  };
}

/** What a page asked its own origin for, nothing for any other request. */
function ownEndpoint(request: Request): Asked | undefined {
  if (request.resourceType() !== 'fetch' && request.resourceType() !== 'xhr') return undefined;
  try {
    // Throws for a request no page made, as a service worker's own, and before a new window has its page.
    const page = new URL(request.frame().page().mainFrame().url());
    const named = nameOf(request);
    return named?.origin === page.origin ? { method: named.method, path: named.path } : undefined;
  } catch {
    return undefined;
  }
}

/** Who gave `response`, or nothing where the browser does not say. */
async function answerOf(response: Response, context: BrowserContext): Promise<AskedEndpoint['answer']> {
  if (response.fromServiceWorker()) return undefined;
  if (await response.serverAddr() === null) {
    const redirect = response.status() >= 300 && response.status() < 400;
    return !redirect && context.browser()?.browserType().name() === 'chromium' ? 'mocked' : undefined;
  }
  // Only a read is answered from a cache, so a page that posts and leaves before the answer is whole was still served.
  if (!['GET', 'HEAD'].includes(response.request().method())) return 'server';
  // Known once the whole answer arrived. A cached one counts headers it read and no byte it moved.
  const { responseHeadersSize, responseBodySize } = await response.request().sizes();
  return responseHeadersSize > 0 && responseHeadersSize + responseBodySize === 0 ? 'cached' : 'server';
}
