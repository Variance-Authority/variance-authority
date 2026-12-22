import type { BrowserContext } from '@playwright/test';
import { afterEach, describe, expect, it } from 'vitest';
import type { ExecutionRecorder } from './execution-recorder.js';
import { endAttempt, hearWorker, startWorker } from './worker-journey.js';
import { attemptJourney } from './attempt-journey.js';

const OWNER = 'tests/shop.spec.ts';

type Told = Record<string, (...args: unknown[]) => unknown>;

/** A Playwright client that tells whoever listens, and a recorder that logs what it is told. */
function worker() {
  const listeners = new Set<Told>();
  const told: string[] = [];
  let minted = 0;
  const recorder = {
    owner: () => OWNER,
    join: async () => ({ journey: `j${(minted += 1)}`, cookies: [{ name: 'journey', value: `j${minted}`, url: 'http://shop.test' }] }),
    uncarried: (owner: string) => {
      told.push(`${owner} called`);
      return () => told.push(`${owner} answered`);
    },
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

const stops: (() => Promise<void>)[] = [];
afterEach(async () => {
  for (const stop of stops.splice(0)) await stop();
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
    await endAttempt(attemptJourney(async () => undefined, () => {}), recorder, OWNER, 'http://shop.test');
    const { context, carries } = contextWithJar();
    await tell('runAfterCreateBrowserContext', context);
    expect(carries()).toEqual(['j1']);
  });

  it('tells the recorder of a call a `request` context makes, charged to the last test once none runs', async () => {
    const { recorder, playwright, tell, told } = worker();
    stops.push(startWorker(recorder, playwright, 'http://shop.test'));
    await endAttempt(attemptJourney(async () => undefined, () => {}), recorder, OWNER, 'http://shop.test');
    const call = {};
    const fetch = { type: 'APIRequestContext', method: 'fetch' };
    await tell('onApiCallBegin', call, fetch);
    await tell('onApiCallEnd', call);
    // With no context of its own open, the call is `context.request`'s, which carries the journey.
    expect(told).toEqual([]);

    const request = {};
    await tell('runAfterCreateRequestContext', request);
    await tell('onApiCallBegin', call, fetch);
    expect(told).toEqual([`${OWNER} called`]);
    await tell('onApiCallEnd', call);
    await tell('runBeforeCloseRequestContext', request);
    await tell('onApiCallBegin', call, fetch);
    expect(told).toEqual([`${OWNER} called`, `${OWNER} answered`]);
  });

  it.each(['runAfterCreateBrowserContext', 'runAfterCreateRequestContext'])('counts no spec of the worker whole once one was opened before it started: %s', async (event) => {
    const { recorder, playwright, tell, told, listeners } = worker();
    hearWorker(playwright);
    await tell(event, contextWithJar().context);
    stops.push(startWorker(recorder, playwright, 'http://shop.test'));
    // Only the worker's own listener is left.
    expect(listeners.size).toBe(1);
    await endAttempt(attemptJourney(async () => undefined, () => {}), recorder, OWNER, 'http://shop.test');
    // Never answered: what it asks for at the worker's end comes after everything else.
    expect(told).toEqual([`${OWNER} called`]);
  });

  it('counts a spec whole when nothing was opened before the worker started', async () => {
    const { recorder, playwright, told } = worker();
    hearWorker(playwright);
    stops.push(startWorker(recorder, playwright, 'http://shop.test'));
    await endAttempt(attemptJourney(async () => undefined, () => {}), recorder, OWNER, 'http://shop.test');
    expect(told).toEqual([]);
  });

  it('counts no spec of the worker whole, before or after, once what it asked for between two was lost', async () => {
    const { recorder, playwright, tell, told } = worker();
    stops.push(startWorker(recorder, playwright, 'http://shop.test'));
    const ends = (owner: string) => endAttempt(attemptJourney(async () => undefined, () => {}), recorder, owner, 'http://shop.test');
    await ends('tests/first.spec.ts');
    await ends('tests/second.spec.ts');
    const { context } = contextWithJar();
    await tell('runAfterCreateBrowserContext', context);
    context.cookies = async () => [];
    await tell('runBeforeCloseBrowserContext', context);
    await ends('tests/third.spec.ts');
    await ends('tests/third.spec.ts');
    expect(told).toEqual(['tests/first.spec.ts called', 'tests/second.spec.ts called', 'tests/third.spec.ts called']);
  });
});
