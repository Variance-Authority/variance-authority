// compass: variance-authority.reach.crossings
import { EventEmitter } from 'node:events';
import type { BrowserContext } from '@playwright/test';
import { expect, it } from 'vitest';
import { askedEndpoints } from './asked-endpoints.js';

const SERVED = { address: { ipAddress: '127.0.0.1', port: 80 }, headers: 120, body: 40 };
const CACHED = { ...SERVED, body: -120 };
const MOCKED = { ...SERVED, address: null };

/** What a browser says of one answer. */
interface Answer {
  readonly address: object | null;
  readonly headers: number;
  readonly body: number;
  readonly status?: number;
  readonly worker?: boolean;
  /** When it was sent, where it was. */
  readonly started?: number;
  /** The page left before the whole answer arrived. */
  readonly cut?: boolean;
  /** The whole answer arrives once this is done. */
  readonly whole?: Promise<void>;
}

/** One case over a context of `engine`, whose page stands at `at`. */
function caseIn(engine = 'chromium', at = 'http://shop.test/cart?token=secret') {
  const endpoints = askedEndpoints();
  const context = Object.assign(new EventEmitter(), { browser: () => ({ browserType: () => ({ name: () => engine }) }) });
  const stop = endpoints.follow('case', context as unknown as BrowserContext);
  const page = { mainFrame: () => ({ url: () => at }) };
  return {
    stop,
    /** Asks `url`, and gives back what answers it. */
    asks: (url: string, { method = 'GET', type = 'fetch', frame = () => ({ page: () => page }) as object } = {}) => {
      let requestStart = -1;
      let sizes: () => Promise<object> = () => Promise.reject(new Error('closed'));
      const request = { resourceType: () => type, url: () => url, method: () => method, frame, sizes: () => sizes(), timing: () => ({ requestStart }) };
      context.emit('request', request);
      return async (answer: Answer) => {
        requestStart = answer.started ?? -1;
        if (answer.cut !== true) sizes = async () => { await answer.whole; return { responseHeadersSize: answer.headers, responseBodySize: answer.body }; };
        context.emit('response', {
          request: () => request, status: () => answer.status ?? 200, fromServiceWorker: () => answer.worker === true, serverAddr: async () => answer.address,
        });
        await new Promise(setImmediate);
      };
    },
    read: () => endpoints.of('case')?.map(({ method, path, answer }) => [`${method} ${path}`, answer]),
  };
}

it('says who answered each endpoint, once for each who did, in the order first asked', async () => {
  const { asks, read } = caseIn();
  const slow = asks('http://shop.test/api/slow?id=7');
  await asks('http://shop.test/api/cart', { type: 'xhr', method: 'POST' })(MOCKED);
  await asks('http://shop.test/api/price#now')(SERVED);
  await asks('http://shop.test/api/price')(CACHED);
  await asks('http://shop.test/api/price')(SERVED);
  await slow(SERVED);

  expect(read()).toEqual([['GET /api/slow', 'server'], ['POST /api/cart', 'mocked'], ['GET /api/price', 'server'], ['GET /api/price', 'cached']]);
});

it('keeps an endpoint nobody is known to have answered, and drops the doubt once somebody has', async () => {
  const { asks, read } = caseIn();
  asks('http://shop.test/api/out');
  await asks('http://shop.test/api/offline')({ ...SERVED, worker: true });
  await asks('http://shop.test/api/moved')({ ...MOCKED, status: 302 });
  await asks('http://shop.test/api/left')({ ...MOCKED, started: 3 });
  asks('http://shop.test/api/price');
  await asks('http://shop.test/api/price')(SERVED);

  expect(read()).toEqual([['GET /api/out', undefined], ['GET /api/offline', undefined], ['GET /api/moved', undefined], ['GET /api/left', undefined], ['GET /api/price', 'server']]);
});

it('says the server answered a request no cache answers, though the page left before the whole answer arrived', async () => {
  const { asks, read } = caseIn();
  await asks('http://shop.test/api/login', { method: 'POST' })({ ...SERVED, cut: true });
  await asks('http://shop.test/api/price')({ ...SERVED, cut: true });

  expect(read()).toEqual([['POST /api/login', 'server'], ['GET /api/price', undefined]]);
});

// WebKit gives no address for an answer its cache held.
it.each(['firefox', 'webkit'])('does not call an answer with no address mocked in %s, which may give none for a cached one', async (engine) => {
  const { asks, read } = caseIn(engine);
  await asks('http://shop.test/api/cart')(MOCKED);
  await asks('http://shop.test/api/price')(SERVED);

  expect(read()).toEqual([['GET /api/cart', undefined], ['GET /api/price', 'server']]);
});

it('keeps only what a page asked its own origin for by fetch or XHR', async () => {
  const { asks, read } = caseIn();
  await asks('http://shop.test/app.js', { type: 'script' })(SERVED);
  asks('http://api.shop.test/price');
  asks('https://shop.test/api/price');
  asks('data:text/plain,hello');
  asks('blob:http://shop.test/7f3a');
  asks('http://shop.test/api/worker', { frame: () => { throw new Error('Service Worker requests do not have an associated frame.'); } });

  expect(read()).toEqual([]);

  const nowhere = caseIn('chromium', 'about:blank');
  nowhere.asks('http://shop.test/api/price');
  nowhere.asks('about:blank');
  expect(nowhere.read()).toEqual([]);
});

it('hears nothing once it is stopped, and leaves what was still out not known', async () => {
  const { asks, stop, read } = caseIn();
  const out = asks('http://shop.test/api/price');
  stop();
  asks('http://shop.test/api/late');
  await out(SERVED);

  expect(read()).toEqual([['GET /api/price', undefined]]);
});

it('leaves an answer that was not whole when it was stopped not known, though the rest arrived later', async () => {
  const { asks, stop, read } = caseIn();
  let arrived = (): void => {};
  const answering = asks('http://shop.test/api/price')({ ...SERVED, whole: new Promise<void>((resolve) => { arrived = resolve; }) });
  await answering;
  stop();
  arrived();
  await new Promise(setImmediate);

  expect(read()).toEqual([['GET /api/price', undefined]]);
});

it('names no list for a case no context was followed for', () => {
  expect(askedEndpoints().of('case')).toBeUndefined();
});
