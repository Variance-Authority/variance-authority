import { test, type BrowserContext, type TestInfo } from '@playwright/test';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ExecutionRecorder } from './execution-recorder.js';
import { betweenTests, endBetweenTests, startWorker, workerAsking } from './worker-journey.js';
import { attemptJourney } from './attempt-journey.js';
import { runsForWorker } from './preconditions.js';

const OWNER = 'tests/shop.spec.ts';

type Told = Record<string, (...args: unknown[]) => unknown>;

/** A Playwright client that tells whoever listens, and a recorder that logs what it is told. */
function worker(heads: readonly string[] = ['api']) {
  const listeners = new Set<Told>();
  const told: string[] = [];
  let minted = 0;
  const recorder = {
    heads,
    owner: () => OWNER,
    join: async () => ({ journey: `j${(minted += 1)}`, cookies: [{ name: 'journey', value: `j${minted}`, url: 'http://shop.test' }] }),
    mark: (owner: string, complete: boolean) => void told.push(`${owner} ${complete ? 'whole' : 'incomplete'}`),
    uncarried: () => void told.push('the worker called'),
  } as unknown as ExecutionRecorder;
  const playwright = { _instrumentation: { addListener: (it: Told) => listeners.add(it), removeListener: (it: Told) => listeners.delete(it) } };
  const tell = async (event: string, ...args: unknown[]): Promise<void> => {
    for (const listener of listeners) await listener[event]?.(...args);
  };
  return { recorder, playwright, tell, told, listeners };
}

function contextWithJar() {
  const jar: { value: string; expires?: number }[] = [];
  const context = { addCookies: async (cookies: typeof jar) => void jar.push(...cookies), cookies: async () => jar, on: () => {}, off: () => {} } as unknown as BrowserContext;
  return { context, carries: () => jar.filter(({ expires }) => expires !== 0).map(({ value }) => value), last: () => jar.at(-1) };
}

/** The module as a spec loads it, before the runner sets up any fixture, over a runner whose client is `playwright`'s. */
async function loaded(playwright: object): Promise<typeof import('./worker-journey.js')> {
  vi.resetModules();
  vi.doMock('@playwright/test', () => ({ test, chromium: playwright }));
  return import('./worker-journey.js');
}

const stops: (() => Promise<void>)[] = [];
afterEach(async () => {
  for (const stop of stops.splice(0)) await stop();
  vi.doUnmock('@playwright/test');
});

describe('a worker, while no test runs', () => {
  it('puts its journey on a context a hook opens, and takes it off and stops listening at its end', async () => {
    const { recorder, playwright, tell, listeners } = worker();
    const stop = startWorker(recorder, playwright, 'http://shop.test');
    const { context, carries, last } = contextWithJar();
    await tell('runAfterCreateBrowserContext', context);
    expect(carries()).toEqual(['j1']);
    await stop();
    expect(last()).toMatchObject({ expires: 0 });
    expect(listeners.size).toBe(0);
  });

  it('puts its journey on a context a hook opens after the last test', async () => {
    const { recorder, playwright, tell } = worker();
    stops.push(startWorker(recorder, playwright, 'http://shop.test'));
    await betweenTests(recorder, 'http://shop.test', attemptJourney(async () => undefined, () => {}));
    const { context, carries } = contextWithJar();
    await tell('runAfterCreateBrowserContext', context);
    expect(carries()).toEqual(['j1']);
  });

  it('tells the recorder of a call a `request` context makes, charged to every spec of the worker once no test runs', async () => {
    const { recorder, playwright, tell, told } = worker();
    stops.push(startWorker(recorder, playwright, 'http://shop.test'));
    await betweenTests(recorder, 'http://shop.test', attemptJourney(async () => undefined, () => {}));
    const call = {};
    const fetch = { type: 'APIRequestContext', method: 'fetch' };
    await tell('onApiCallBegin', call, fetch);
    // With no context of its own open, the call is `context.request`'s, which carries the journey.
    expect(told).toEqual([]);

    const request = {};
    await tell('runAfterCreateRequestContext', request);
    await tell('onApiCallBegin', call, fetch);
    expect(told).toEqual(['the worker called']);
    await tell('runBeforeCloseRequestContext', request);
    await tell('onApiCallBegin', call, fetch);
    expect(told).toEqual(['the worker called']);
  });

  it.each([
    ['the spec of the test that runs', undefined, `${OWNER} incomplete`],
    // No suite tree is loaded here to say its scope, so it counts as the worker's.
    ['the worker, by a fixture it sets up while a test runs', { title: 'rate', phase: 'setup' }, 'the worker called'],
  ])('charges a call a `request` context makes to %s', async (_, fixture, says) => {
    const { recorder, playwright, tell, told } = worker();
    stops.push(startWorker(recorder, playwright, 'http://shop.test'));
    const info = vi.spyOn(test, 'info').mockReturnValue({ _timeoutManager: { _running: { runnable: { fixture } } } } as unknown as TestInfo);
    await tell('runAfterCreateRequestContext', {});
    await tell('onApiCallBegin', {}, { type: 'APIRequestContext', method: 'fetch' });
    info.mockRestore();
    expect(told).toEqual([says]);
  });

  it.each([
    ['is not whole where another spec left its page open', 'tests/cart.spec.ts', ['tests/cart.spec.ts incomplete']],
    ['is whole where the page is its own', OWNER, []],
  ])('says a spec %s', async (_, next, says) => {
    const { recorder, playwright, tell, told } = worker();
    stops.push(startWorker(recorder, playwright, 'http://shop.test'));
    const info = vi.spyOn(test, 'info').mockReturnValue({} as TestInfo);
    const { context } = contextWithJar();
    await tell('runAfterCreateBrowserContext', context);
    info.mockRestore();
    await endBetweenTests(recorder, async () => undefined, next);
    expect(told).toEqual(says);
  });

  it.each([
    ['its own, by a fixture it sets up', { title: 'rate', phase: 'setup' }, true],
    ['the test\'s, which runs', undefined, false],
  ])('counts a context opened while a test runs as %s', async (_, fixture, own) => {
    const { recorder, playwright, tell } = worker();
    stops.push(startWorker(recorder, playwright, 'http://shop.test'));
    const info = vi.spyOn(test, 'info').mockReturnValue({ _timeoutManager: { _running: { runnable: { fixture } } } } as unknown as TestInfo);
    const { context } = contextWithJar();
    await tell('runAfterCreateBrowserContext', context);
    info.mockRestore();
    expect(workerAsking(recorder, () => false).owns(context)).toBe(own);
  });

  it.each(['runAfterCreateBrowserContext', 'runAfterCreateRequestContext'])('counts no spec of the worker whole once one was opened before it started: %s', async (event) => {
    const { recorder, playwright, tell, told, listeners } = worker();
    const { startWorker, betweenTests } = await loaded(playwright);
    await tell(event, contextWithJar().context);
    stops.push(startWorker(recorder, playwright, 'http://shop.test'));
    // Only the worker's own listener is left.
    expect(listeners.size).toBe(1);
    await betweenTests(recorder, 'http://shop.test', attemptJourney(async () => undefined, () => {}));
    // Never answered: what it asks for at the worker's end comes after everything else.
    expect(told).toEqual(['the worker called']);
  });

  it.each(['names no heads', 'records nothing'])('listens to nothing in a run that %s, whatever was opened before it started', async (run) => {
    const { recorder, playwright, tell, told, listeners } = worker([]);
    const { startWorker } = await loaded(playwright);
    await tell('runAfterCreateRequestContext', {});
    stops.push(startWorker(run === 'records nothing' ? undefined : recorder, playwright, 'http://shop.test'));
    expect({ listening: listeners.size, told }).toEqual({ listening: 0, told: [] });
  });

  it('counts a spec whole when nothing was opened before the worker started', async () => {
    const { recorder, playwright, told } = worker();
    const { startWorker, betweenTests } = await loaded(playwright);
    stops.push(startWorker(recorder, playwright, 'http://shop.test'));
    await betweenTests(recorder, 'http://shop.test', attemptJourney(async () => undefined, () => {}));
    expect(told).toEqual([]);
  });

  it('counts a spec whole over a client that tells nothing of what it opens', async () => {
    const { recorder, told } = worker();
    const { startWorker, betweenTests } = await loaded({});
    stops.push(startWorker(recorder, {}, 'http://shop.test'));
    await betweenTests(recorder, 'http://shop.test', attemptJourney(async () => undefined, () => {}));
    expect(told).toEqual([]);
  });

  it('carries and loses, on a context the test drives, what a fixture it sets up asks for', async () => {
    const { recorder, playwright, told } = worker();
    stops.push(startWorker(recorder, playwright, 'http://shop.test'));
    const setsUp = { _timeoutManager: { _running: { runnable: { fixture: { title: 'rate', phase: 'setup' } } } } } as unknown as TestInfo;
    const mine = async () => ({ journey: 'mine', cookies: [{ name: 'journey', value: 'mine', url: 'http://shop.test' }] });
    const journey = attemptJourney(mine, () => void told.push('the test called'), workerAsking(recorder, () => runsForWorker(setsUp)));
    const { context, carries } = contextWithJar();
    await journey.carry(context);
    expect(carries()).toEqual(['j1']);
    context.cookies = async () => [];
    await journey.leave(context);
    expect(told).toEqual(['the worker called']);
  });

  it('counts no spec of the worker whole once what it asked for between two was lost', async () => {
    const { recorder, playwright, tell, told } = worker();
    stops.push(startWorker(recorder, playwright, 'http://shop.test'));
    const { context } = contextWithJar();
    await tell('runAfterCreateBrowserContext', context);
    context.cookies = async () => [];
    await tell('runBeforeCloseBrowserContext', context);
    expect(told).toEqual(['the worker called']);
  });
});
