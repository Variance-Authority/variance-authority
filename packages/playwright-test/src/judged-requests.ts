// compass: variance-authority.reach.journey
/**
 * The requests of the contexts an attempt can reach, each held until the browser
 * has said enough of it to be judged. What the verdict is belongs to `judge`.
 */

import type { BrowserContext, Request } from '@playwright/test';
import type { SeenRequest, verdictOf } from './journey-verdict.js';
import { quietly } from './quiet.js';
import { sourceOf } from './requests.js';

export interface JudgedRequests {
  /** Judge what `context` asks for, telling `lose` of each lost one, until the function returned is called. */
  readonly hear: (context: BrowserContext, lose: () => void) => () => void;
  /** Wait for the judgement of each request that is over; one still running may never say. */
  readonly ended: () => Promise<void>;
  /** Judge what is left by its address alone: nobody waits for it any longer. */
  readonly settle: () => void;
}

export function judgedRequests(judge: (seen: SeenRequest) => ReturnType<typeof verdictOf>): JudgedRequests {
  const unjudged = new Map<Request, { readonly judged: Promise<void>; readonly unanswered: () => void }>();
  return {
    hear: (context, lose) => {
      const onRequest = (request: Request): void => {
        const settle = (seen: Omit<SeenRequest, 'address'>): void => {
          // A route may send it on, so it is judged at the address it has now.
          if (unjudged.delete(request) && judge({ address: request.url(), ...seen }) === 'lost') lose();
        };
        const look = async (): Promise<void> => {
          const { cookie } = await request.allHeaders();
          // One that carried it waits for no answer, which a long poll may never get.
          if (judge({ address: request.url(), cookie }) === 'carried') return settle({ cookie });
          const response = await request.response();
          settle({ cookie, source: response === null ? undefined : await sourceOf(response) });
        };
        const unanswered = (): void => settle({});
        unjudged.set(request, { judged: quietly(request, look).catch(unanswered), unanswered });
      };
      context.on('request', onRequest);
      return () => void context.off('request', onRequest);
    },
    ended: async () => {
      await Promise.all([...unjudged].filter(([request]) => request.timing().responseEnd >= 0).map(([, { judged }]) => judged));
    },
    settle: () => {
      for (const { unanswered } of unjudged.values()) unanswered();
    },
  };
}
