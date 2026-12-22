import { describe, expect, it } from 'vitest';
import { verdictOf, type SeenRequest } from './journey-verdict.js';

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
