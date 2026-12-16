// compass: variance-authority.reach.crossings
/**
 * The endpoints of the application's own origin each case's pages asked by
 * `fetch` or XHR, and who answered each.
 *
 * The browser knows who answered, and Playwright has it in hand: an answer with
 * no server address never reached a server, so the test or its driver gave it,
 * and an answer with one that moved no byte over the network came from the
 * browser's cache. Nothing is patched or routed, since a route turns the cache off.
 *
 * Where an answer does not say, the endpoint is kept without one. A service
 * worker's is one of those. So is an answer with no address in an engine not
 * known to keep the address of what it cached, or for a redirect, where WebKit
 * gives none though a server answered.
 *
 * Nothing here waits for an answer, and nothing it does can fail a test.
 */

import type { BrowserContext, Request, Response } from '@playwright/test';
import type { ObservedCase } from '@variance-authority/sense/journal';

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

/** The engines that give the address of every server that answered, cached answers among them. */
const ADDRESSED: readonly (string | undefined)[] = ['chromium', 'webkit'];

/** The endpoints of every case one worker drives, by the key its cases are held under. */
export function askedEndpoints(): AskedEndpoints {
  const cases = new Map<string, Asked[]>();
  return {
    follow: (key, context) => {
      const held = cases.get(key) ?? [];
      cases.set(key, held);
      const out = new WeakMap<Request, Asked>();
      const onRequest = (request: Request): void => {
        const asked = ownEndpoint(request);
        if (asked === undefined) return;
        out.set(request, asked);
        held.push(asked);
      };
      const onResponse = (response: Response): void => {
        const asked = out.get(response.request());
        if (asked === undefined) return;
        // A context closed before it said who answered leaves that not known.
        answerOf(response, context).then((answer) => { if (answer !== undefined) asked.answer = answer; }, () => {});
      };
      context.on('request', onRequest);
      context.on('response', onResponse);
      return () => {
        context.off('request', onRequest);
        context.off('response', onResponse);
      };
    },
    of: (key) => {
      const held = cases.get(key);
      if (held === undefined) return undefined;
      const nameOf = ({ method, path }: Asked) => `${method} ${path}`;
      const known = new Set(held.filter(({ answer }) => answer !== undefined).map(nameOf));
      // One row for each who answered it, and one with nobody only where nobody is known to have.
      const rows = new Map(held.filter((asked) => asked.answer !== undefined || !known.has(nameOf(asked))).map((asked) => [`${asked.answer} ${nameOf(asked)}`, asked]));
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
    const { protocol, origin, pathname } = new URL(request.url());
    // A `data:` or `blob:` address has no site, whoever asks it.
    if (!/^https?:$/u.test(protocol) || origin !== page.origin) return undefined;
    return { method: request.method(), path: pathname };
  } catch {
    return undefined;
  }
}

/** Who gave `response`, or nothing where the browser does not say. */
async function answerOf(response: Response, context: BrowserContext): Promise<AskedEndpoint['answer']> {
  if (response.fromServiceWorker()) return undefined;
  if (await response.serverAddr() === null) {
    const redirect = response.status() >= 300 && response.status() < 400;
    return !redirect && ADDRESSED.includes(context.browser()?.browserType().name()) ? 'mocked' : undefined;
  }
  // Known once the whole answer arrived. A cached one counts headers it read and no byte it moved.
  const { responseHeadersSize, responseBodySize } = await response.request().sizes();
  return responseHeadersSize > 0 && responseHeadersSize + responseBodySize === 0 ? 'cached' : 'server';
}
