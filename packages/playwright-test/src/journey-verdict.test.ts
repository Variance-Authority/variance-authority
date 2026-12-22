import { describe, expect, it } from 'vitest';
import { believed, verdictOf, type Seen, type SeenRequest } from './journey-verdict.js';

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

describe('believed', () => {
  const socket = { of: 'socket', address: 'ws://shop.test:4000/live', frames: ['http://shop.test/'], off: false, journeys: [journey('test')] } as const;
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
  ])('takes a spec for whole over %s', (_, seen) => {
    expect(believed(seen)).toBe(true);
  });

  it.each<[string, Seen]>([
    ['a socket still opening when the journey came off', { ...socket, off: true }],
    ['a socket whose page shows another site too', { ...socket, frames: ['http://shop.test/', 'http://ads.test/'] }],
    ['a socket of another scheme than its page', { ...socket, address: 'wss://shop.test/live' }],
    ['a socket of a page with no address', { ...socket, frames: [''] }],
    ['the journey off a context with a service worker', { of: 'service workers', count: 1 }],
    ['a jar sent while it is read', { of: 'calls', reading: 1, sending: 1 }],
    ['a jar whose journey another replaced', { of: 'jar', put, held: [{ name: 'journey', value: 'old' }] }],
    ['a close before a last look', { of: 'close', on: true, read: false }],
    ['a page another spec left open', { of: 'open pages', openers: ['cart', 'shop'], owner: 'cart' }],
    ['a call a `request` context may have made', { of: 'request call', contexts: 1 }],
    ['a context nobody told of', { of: 'contexts', told: false }],
  ])('does not over %s', (_, seen) => {
    expect(believed(seen)).toBe(false);
  });
});
