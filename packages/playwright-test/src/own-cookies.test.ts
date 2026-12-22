import type { BrowserContext } from '@playwright/test';
import { describe, expect, it } from 'vitest';
import { attemptJourney } from './attempt-journey.js';
import { contextWithJar } from './context-with-jar.fixture.js';

const cookie = (value: string) => async () => ({ journey: value, cookies: [{ name: 'journey', value, url: 'http://shop.test' }] });
const own = [{ name: 'Cookie', value: 'session=kept' }];

/** What an attempt loses, and what the worker does, as a call is made on a context opened with `extra` headers. */
async function lostOver(method: string, type: string, params: object, extra?: readonly object[]): Promise<readonly string[]> {
  const { context, call } = contextWithJar();
  (context as unknown as { _options: object })._options = { extraHTTPHeaders: extra };
  const lost: string[] = [];
  const worker = { ...attemptJourney(cookie('worker'), () => {}), asks: () => false, owns: (_: BrowserContext) => false, lose: () => void lost.push('worker') };
  await attemptJourney(cookie('mine'), () => void lost.push('test'), worker).carry(context);
  call(method, undefined, type, params)();
  return lost;
}

// Playwright adds no cookie of the jar to an API call that has a `Cookie` header.
describe('an API call with cookies of its own', () => {
  it.each([
    ['sets the header', { url: '/api/price', headers: own }, undefined, ['test']],
    ['is made on a context that sets it', { url: '/api/price' }, own, ['test']],
    ['sets it to what holds the journey, as `route.fetch` may', { url: 'http://shop.test/api', headers: [{ name: 'cookie', value: 'journey=mine' }] }, undefined, []],
    ['sets it for another host', { url: 'http://cdn.test/logo.png', headers: own }, undefined, []],
    ['sets another header', { url: '/api/price', headers: [{ name: 'accept', value: '*/*' }] }, undefined, []],
  ])('%s: %j', async (_, params, extra, lost) => {
    expect(await lostOver('fetch', 'APIRequestContext', params, extra)).toEqual(lost);
  });

  it.each([
    // The context may outlive the test, and nothing says later that it has the header.
    ['on a context, which costs the worker', 'BrowserContext', ['worker']],
    ['on a page, whose requests are announced with their cookies', 'Page', []],
  ])('is set %s', async (_, type, lost) => {
    expect(await lostOver('setExtraHTTPHeaders', type, { headers: own })).toEqual(lost);
  });

  it('may be made with cookies a context gives it, where Playwright does not say which', async () => {
    const { context, call } = contextWithJar();
    delete (context as unknown as { _options?: object })._options;
    const lost: string[] = [];
    await attemptJourney(cookie('mine'), (why) => void lost.push(why)).carry(context);
    call('fetch', undefined, 'APIRequestContext', { url: 'http://cdn.test/logo.png' })();
    expect(lost).toEqual([]);
    call('fetch', undefined, 'APIRequestContext', { url: '/api/price' })();
    expect(lost).toEqual([expect.stringContaining('which headers')]);
  });

  it('costs nothing where a context sets the header and makes no call', async () => {
    expect(await lostOver('click', 'Frame', {}, own)).toEqual([]);
  });

  it('is heard where nobody else asks, as in a session of `createVariance`', async () => {
    const { context, call } = contextWithJar();
    const lost: string[] = [];
    await attemptJourney(cookie('mine'), (why) => void lost.push(why)).carry(context);
    call('setExtraHTTPHeaders', undefined, 'BrowserContext', { headers: own })();
    expect(lost).toEqual([expect.stringContaining('`Cookie` header')]);
  });
});
