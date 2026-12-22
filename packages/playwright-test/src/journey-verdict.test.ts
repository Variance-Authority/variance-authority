import { describe, expect, it } from 'vitest';
import { doubtOf, verdictOf, type Seen, type SeenRequest } from './journey-verdict.js';

const journey = (id: string) => ({ journey: id, cookies: [{ name: 'journey', value: id, url: 'http://shop.test' }] });
const shop = 'http://shop.test:4000/api/price';

describe('verdictOf', () => {
  it.each<[string, SeenRequest, string]>([
    ['the test\'s journey on it', { address: shop, cookie: 'journey=test' }, 'carried'],
    ['the worker\'s', { address: shop, cookie: 'journey=worker' }, 'carried'],
    ['one that is neither\'s', { address: shop, cookie: 'journey=old', source: 'server' }, 'lost'],
    ['another host to go to', { address: 'http://cdn.test/logo.png', source: 'server' }, 'unowed'],
    ['no journey, and an answer from the cache', { address: shop, source: 'cached' }, 'unsent'],
    ['no journey, and nothing said of its answer', { address: shop }, 'lost'],
  ])('judges a request with %s', (_, seen, verdict) => {
    expect(verdictOf(seen, [journey('test'), journey('worker')])).toBe(verdict);
  });

  it('owes nothing before a journey is minted', () => {
    expect(verdictOf({ address: shop }, [undefined, undefined])).toBe('unowed');
  });
});

describe('doubtOf', () => {
  const socket = { of: 'socket', address: 'ws://shop.test:4000/live', frames: ['http://shop.test/'], off: false, journeys: [journey('test')] } as const;
  const request = { of: 'request', address: shop, journeys: [journey('test')] } as const;
  const called = { of: 'own cookies', address: '/api/price', journeys: [journey('test')] } as const;
  const put = [{ name: 'journey', value: 'test' }];

  it.each<[string, Seen]>([
    ['a socket whose page shows its own site alone', socket],
    ['a socket to a host that is owed no journey', { ...socket, address: 'ws://cdn.test/live', off: true }],
    ['the journey off a context with no service worker', { of: 'service workers', count: 0 }],
    ['a jar read while nothing sends it', { of: 'calls', reading: 1, sending: 0 }],
    ['a jar sent while nothing reads it', { of: 'calls', reading: 0, sending: 1 }],
    ['a jar that holds the journey beside the suite\'s own', { of: 'jar', put, held: [{ name: 'session', value: 'kept' }, ...put] }],
    ['a close after a last look', { of: 'close', on: true, read: true }],
    ['a close of a context the journey never reached', { of: 'close', on: false, read: false }],
    ['pages the spec itself left open', { of: 'open pages', openers: ['cart'], owner: 'cart' }],
    ['a call with no `request` context to make it', { of: 'request call', contexts: 0 }],
    ['every context told', { of: 'contexts', told: true }],
    ['a fixture Playwright names', { of: 'running fixture', named: true }],
    ['a worker page beside a page of the spec\'s own', { of: 'worker page', opened: true, own: true }],
    ['no page of the worker\'s', { of: 'worker page', opened: false, own: false }],
    ['a request that carried the journey', { ...request, cookie: 'journey=test' }],
    ['a call with headers of its own and no cookie', { ...called, headers: [{ name: 'Accept', value: '*/*' }] }],
    ['a call whose own cookies hold the journey', { ...called, headers: [{ name: 'Cookie', value: 'a=b; journey=test' }] }],
    ['a call with cookies of its own to another host', { ...called, address: 'http://cdn.test/logo.png', headers: [{ name: 'cookie', value: 'a=b' }] }],
  ])('takes a spec for whole over %s', (_, seen) => {
    expect(doubtOf(seen)).toBeUndefined();
  });

  it.each<[string, Seen, string]>([
    ['a socket still opening when the journey came off', { ...socket, off: true }, 'the WebSocket to ws://shop.test:4000/live'],
    ['a socket whose page shows another site too', { ...socket, frames: ['http://shop.test/', 'http://ads.test/'] }, 'the WebSocket to'],
    ['a socket of another scheme than its page', { ...socket, address: 'wss://shop.test/live' }, 'the WebSocket to'],
    ['a socket of a page with no address', { ...socket, frames: [''] }, 'the WebSocket to'],
    ['the journey off a context with a service worker', { of: 'service workers', count: 1 }, 'a service worker'],
    ['a jar sent while it is read', { of: 'calls', reading: 1, sending: 1 }, '`context.request`'],
    ['a jar whose journey another replaced', { of: 'jar', put, held: [{ name: 'journey', value: 'old' }] }, 'removed or replaced'],
    ['a close before a last look', { of: 'close', on: true, read: false }, 'a browser context closed'],
    ['a page another spec left open', { of: 'open pages', openers: ['cart', 'shop'], owner: 'cart' }, 'opened by shop'],
    ['a call a `request` context may have made', { of: 'request call', contexts: 1 }, '`request`'],
    ['a context nobody told of', { of: 'contexts', told: false }, 'did not tell'],
    ['a fixture Playwright does not name', { of: 'running fixture', named: false }, 'which fixture runs'],
    ['a worker page and none of the spec\'s own', { of: 'worker page', opened: true, own: false }, 'opened a page for no test'],
    ['a request without the journey', { ...request, address: `${shop}?key=secret` }, `a request to ${shop} left`],
    ['a call with cookies of its own', { ...called, headers: [{ name: 'Cookie', value: 'a=b' }] }, 'its own `Cookie` header'],
    ['a call on a context whose headers nobody says', { ...called, headers: undefined }, 'which headers'],
    ['a context that gives each call its cookies', { ...called, address: undefined, headers: [{ name: 'cookie', value: 'a=b' }] }, 'its own `Cookie` header'],
  ])('does not over %s, and says why', (_, seen, why) => {
    expect(doubtOf(seen)).toContain(why);
    expect(doubtOf(seen)).not.toContain('secret');
  });
});
