import type { BrowserContext, TestInfo } from '@playwright/test';
import { describe, expect, it } from 'vitest';
import { attemptJourney, type Asker, type AttemptJourney } from './attempt-journey.js';
import { varianceEventFixtures } from './events.js';
import type { ExecutionRecorder } from './execution-recorder.js';
import { betweenTests } from './worker-journey.js';

interface Calls {
  onApiCallBegin(call: object, channel: { type?: string; method: string }): void;
  onApiCallEnd(call: object): void;
}

/** What the browser says of a request once it is answered; `sent` is the address a route sent it on to. */
interface Answered {
  readonly sent?: string;
  readonly served?: { readonly address: object | null; readonly worker?: boolean } | null;
  readonly started?: number;
  readonly bytes?: number;
  readonly status?: number;
}

/** A context whose jar and client a test drives by hand */
function contextWithJar() {
  const jar = new Set<string>();
  const values = new Map<string, string>();
  const written: string[] = [];
  const listeners: Calls[] = [];
  const hearing = new Set<(request: object) => void>();
  const closing = new Set<(context: object) => void>();
  const workers: object[] = [];
  let closed = false;
  let tell = (): void => {};
  const told = new Promise<void>((resolve) => (tell = resolve));
  const context = {
    serviceWorkers: () => workers,
    on: (event: string, hear: (request: object) => void) => void (event === 'close' ? closing : hearing).add(hear),
    off: (event: string, hear: (request: object) => void) => void (event === 'close' ? closing : hearing).delete(hear),
    addCookies: async (cookies: readonly { name: string; value: string; url: string; expires?: number }[]) =>
      cookies.forEach(({ name, value, url, expires }) => {
        written.push(expires === 0 ? `${name} off` : `${name}=${value} on ${url}`);
        values.set(name, value);
        return expires === 0 ? jar.delete(name) : jar.add(name);
      }),
    cookies: async () => [...jar].map((name) => ({ name, value: values.get(name) })),
    _instrumentation: {
      addListener: (listener: Calls) => listeners.push(listener),
      removeListener: (listener: Calls) => listeners.splice(listeners.indexOf(listener), 1),
    },
  } as unknown as BrowserContext;
  /** One API call of the test's; returns what ends it. */
  const call = (method: string, does: () => void = () => {}, type?: string): (() => void) => {
    const made = {};
    for (const listener of listeners) listener.onApiCallBegin(made, { type, method });
    does();
    return () => {
      for (const listener of listeners) listener.onApiCallEnd(made);
    };
  };
  /** One request a page sends, with what is in the jar; `answer` is what the browser says when asked for its headers, `late` once `tell` is called. */
  const request = async (url: string, answer: 'headers' | 'nothing' | 'refusal' | 'late' = 'headers', answered: Answered = {}): Promise<void> => {
    const { sent = url, served = null, started = -1, bytes = 0, status = 200 } = answered;
    const headers = { cookie: [...jar].map((name) => `${name}=${values.get(name) ?? ''}`).join('; ') };
    const answers = {
      headers: async () => headers,
      late: () => told.then(() => (closed ? Promise.reject(new Error('closed')) : headers)),
      nothing: () => new Promise(() => {}),
      refusal: () => Promise.reject(new Error('Target page, context or browser has been closed')),
    };
    let address = url;
    const made: object = {
      url: () => address,
      allHeaders: answers[answer],
      method: () => 'GET',
      response: async () => served && { request: () => made, status: () => status, serverAddr: async () => served.address, fromServiceWorker: () => served.worker === true },
      timing: () => ({ requestStart: started, responseEnd: answer === 'nothing' ? -1 : 9 }),
      // A cached answer counts the headers it read, and no byte moved.
      sizes: async () => ({ responseHeadersSize: 120, responseBodySize: bytes - 120 }),
    };
    hearing.forEach((hear) => hear(made));
    // A route runs after the request is announced.
    address = sent;
    await new Promise((resolve) => setImmediate(resolve));
  };
  const close = (): void => {
    closed = true;
    closing.forEach((hear) => hear(context));
  };
  return { context, jar, written, listeners, closing, hearing, workers, call, request, tell, close };
}

const cookie = (value: string) => async () => ({ journey: value, cookies: [{ name: 'journey', value, url: 'http://shop.test' }] });
const attempt = (lose = () => {}) => attemptJourney(cookie('j1'), lose);
const none = () => false;

/** The worker, which asks for something while `asks` says so. */
const asker = (asks: () => boolean, lose = () => {}) => {
  const { mint, held } = attemptJourney(cookie('worker'), () => {});
  return { asks, owns: none, mint, held, lose };
};

describe('an attempt\'s journey', () => {
  it('is off a context while its cookies are read, and back after the last read', async () => {
    const { context, jar, call } = contextWithJar();
    await attempt().carry(context);
    call('click');
    expect(jar.has('journey')).toBe(true);
    const first = call('storageState');
    const second = call('cookies');
    expect(jar.has('journey')).toBe(false);
    first();
    expect(jar.has('journey')).toBe(false);
    second();
    expect(jar.has('journey')).toBe(true);
  });

  // Playwright 1.55 announces no request of a service worker.
  it.each([
    ['was there', ['before'], 1],
    ['came during it', ['during'], 1],
    ['came during it, and the context closed before it was over', ['during', 'closes'], 1],
    ['is not there', [], 0],
  ])('loses the attempt over a read of its cookies where a service worker %s', async (_, when, times) => {
    const { context, workers, call, close } = contextWithJar();
    let lost = 0;
    const journey = attempt(() => void (lost = 1));
    await journey.carry(context);
    if (when.includes('before')) workers.push({});
    call('click')();
    expect(lost).toBe(0);
    const read = call('storageState');
    if (when.includes('during')) workers.push({});
    if (when.includes('closes')) await journey.leave(context).then(close);
    read();
    await new Promise((resolve) => setImmediate(resolve));
    expect(lost).toBe(times);
  });

  it('gives way to the worker\'s while a fixture the worker shares is set up, and is back for the first call after it', async () => {
    const first = contextWithJar();
    const lost: string[] = [];
    let shared = true;
    const journey = attemptJourney(cookie('mine'), () => void lost.push('mine'), asker(() => shared, () => void lost.push('worker')));
    await journey.carry(first.context);
    first.call('goto')();
    expect(first.written).toEqual(['journey=worker on http://shop.test']);
    shared = false;
    first.call('goto');
    // Before the call is sent, so what the call asks for is the test's.
    expect(first.written.at(-1)).toBe('journey=mine on http://shop.test');
    // Another is set up later in the same test, and drives the page that was open.
    shared = true;
    first.call('goto');
    expect(first.written.at(-1)).toBe('journey=worker on http://shop.test');
    first.jar.clear();
    await journey.leave(first.context);
    expect(lost).toEqual(['worker']);
    // Either may have asked for one that left without it.
    await first.request('http://shop.test/api/price');
    expect(lost).toEqual(['worker', 'mine', 'worker']);
  });

  it('gives way on a page that was open before such a fixture is set up', async () => {
    const { context, call, written } = contextWithJar();
    let shared = false;
    const worker = asker(() => shared);
    // As it is once a page outlived the test before.
    await worker.mint();
    await attemptJourney(cookie('mine'), () => {}, worker).carry(context);
    shared = true;
    call('goto');
    expect(written).toEqual(['journey=mine on http://shop.test', 'journey=worker on http://shop.test']);
  });

  it('is never on a context the worker opened, whose requests stay the worker\'s through every test', async () => {
    const theirs = contextWithJar();
    const own = contextWithJar();
    const lost: string[] = [];
    const worker: Asker = {
      asks: none,
      owns: (context) => context === theirs.context,
      mint: () => between.mint(),
      held: () => between.held(),
      lose: () => void lost.push('worker'),
    };
    const between = attemptJourney(cookie('worker'), worker.lose, worker);
    await between.carry(theirs.context);
    const journey = attemptJourney(cookie('mine'), () => void lost.push('mine'), worker);
    await between.end(journey.mint);
    // The id it holds, so what the service announces under it finds the test that runs.
    expect(await journey.carry(theirs.context)).toBe('worker');
    expect(await journey.carry(own.context)).toBe('mine');
    theirs.call('storageState')();
    expect(new Set(theirs.written)).toEqual(new Set(['journey=worker on http://shop.test', 'journey off']));
    expect(own.written.at(-1)).toBe('journey=mine on http://shop.test');
    // Until the journey is back, its requests are heard in place of a look.
    await new Promise((resolve) => setImmediate(resolve));
    theirs.jar.clear();
    await journey.leave(theirs.context);
    expect(lost).toEqual(['worker']);
    await journey.end(cookie('next'));
    expect(theirs.written).not.toContain('journey=mine on http://shop.test');
  });

  it('hands on a context the worker opened with no cookie where the worker has no journey', async () => {
    const { context, written } = contextWithJar();
    const nobody = { asks: none, owns: () => true, mint: async () => undefined, held: () => undefined, lose: () => {} };
    expect(await attemptJourney(cookie('mine'), () => {}, nobody).carry(context)).toBeUndefined();
    expect(written).toEqual([]);
  });

  it('is off while the first call after such a fixture reads the cookies', async () => {
    const { context, jar, call, written } = contextWithJar();
    let shared = true;
    await attemptJourney(cookie('mine'), () => {}, asker(() => shared)).carry(context);
    shared = false;
    const read = call('storageState');
    expect([...jar]).toEqual([]);
    read();
    expect(written.at(-1)).toBe('journey=mine on http://shop.test');
  });

  it('believes a request that left with the worker\'s journey, while a fixture the worker shares reads the cookies', async () => {
    const { context, call, request } = contextWithJar();
    let lost = 0;
    const journey = attemptJourney(cookie('mine'), () => void (lost += 1), asker(() => true));
    await journey.carry(context);
    call('storageState')();
    await request('http://shop.test/api/price');
    await journey.end();
    expect(lost).toBe(0);
  });

  it.each(['clearCookies', 'setStorageState'])('is back after the test empties the jar with `%s`', async (method) => {
    const { context, jar, call } = contextWithJar();
    await attempt().carry(context);
    call(method, () => jar.clear())();
    expect([...jar]).toEqual(['journey']);
  });

  it.each([
    ['none that carried it, though the call had only just ended', true, 'headers', 0],
    ['one that left without it', false, 'headers', 1],
    ['one that left with only a cookie whose name ends as ours does', false, 'headers', 1, { name: 'old-journey', value: 'j0' }],
    ['one that left with the journey emptied, which a service reads as none', false, 'headers', 1, { name: 'journey', value: '' }],
    ['one that left with a journey neither the test nor the worker has', false, 'headers', 1, { name: 'journey', value: 'j9' }],
    ['one whose headers the browser never told', true, 'nothing', 1],
    ['one whose headers the browser refused to tell', true, 'refusal', 1],
  ] as const)('loses, of the requests around a read, %s', async (_, ended, answer, expected, theirs?: { name: string; value: string }) => {
    const { context, call, request } = contextWithJar();
    let lost = 0;
    const journey = attempt(() => void (lost += 1));
    await journey.carry(context);
    const read = call('storageState');
    if (ended) read();
    if (theirs !== undefined) await context.addCookies([{ ...theirs, url: 'http://shop.test' }]);
    const sent = request('http://shop.test/api/price', answer);
    if (!ended) read();
    await sent;
    await journey.end();
    expect(lost).toBe(expected);
  });

  // The jar holds the journey throughout: the request chose to leave it, and no read is near.
  const address = { ipAddress: '::1', port: 80 };
  it.each<[string, number, Answered, string?]>([
    ['reached the service', 1, { served: { address }, bytes: 120 }],
    ['went to another host', 0, { served: { address }, bytes: 120 }, 'http://cdn.test/logo.png'],
    ['a route sent on from another host to the service', 1, { sent: 'http://shop.test/api/price', served: { address }, bytes: 120 }, 'http://api.test/price'],
    ['a route sent on from the service to another host', 0, { sent: 'http://api.test/price', served: { address }, bytes: 120 }],
    ['the test answered itself', 0, { served: { address: null } }],
    ['the browser answered from its cache', 0, { served: { address } }],
    ['the service redirected, where the browser says nothing else of it and the page does not follow', 1, { served: { address: null }, status: 302 }],
    ['left and was cut off', 1, { served: { address: null }, started: 3 }],
    ['a service worker answered', 1, { served: { address: null, worker: true } }],
    ['got no answer', 1, {}],
  ])('judges a request with no cookies that %s', async (_, expected, answered, url = 'http://shop.test/api/price') => {
    const { context, jar, request } = contextWithJar();
    let lost = 0;
    const journey = attempt(() => void (lost += 1));
    await journey.carry(context);
    jar.clear();
    const sent = request(url, 'headers', answered);
    jar.add('journey');
    await sent;
    await journey.end();
    expect(lost).toBe(expected);
  });

  it.each([
    ['waits for what the browser is about to tell of one that is over, when a context closes', 'late', true, 0],
    ['waits for the same when the attempt ends', 'late', false, 0],
    ['loses a request still unanswered when a context closes', 'nothing', true, 1],
    ['loses none to another host still unanswered then', 'nothing', true, 0, 'http://cdn.test/poll'],
  ] as const)('%s', async (_, answer, closes, expected, url = 'http://shop.test/api/price') => {
    const { context, request, tell, close } = contextWithJar();
    let lost = 0;
    const journey = attempt(() => void (lost += 1));
    await journey.carry(context);
    await request(url, answer);
    const over = closes ? journey.leave(context).then(close).then(() => journey.end()) : journey.end();
    await new Promise((resolve) => setImmediate(resolve));
    tell();
    await over;
    expect(lost).toBe(expected);
  });

  it.each([
    ['when the attempt ends', async (journey: AttemptJourney) => void (await journey.end())],
    ['before a context closes', async (journey: AttemptJourney, context: BrowserContext) => journey.leave(context)],
  ])('loses what a page asked for once it dropped its own cookies, seen %s', async (_, look) => {
    for (const drops of [false, true]) {
      const { context, jar } = contextWithJar();
      let lost = 0;
      const journey = attempt(() => void (lost += 1));
      await journey.carry(context);
      if (drops) jar.clear();
      await look(journey, context);
      expect(lost).toBe(drops ? 1 : 0);
    }
  });

  it.each([
    ['held them until its browser closed', { drops: false, announced: true }, 0],
    ['dropped them before its browser closed', { drops: true, announced: true }, 1],
    ['went away with a browser nobody closed', { drops: false, announced: false }, 1],
  ])('loses what it can on a context that closes unannounced: one that %s', async (_, { drops, announced }, expected) => {
    const { context, jar, call, close } = contextWithJar();
    let lost = 0;
    const journey = attempt(() => void (lost += 1));
    await journey.carry(context);
    if (drops) jar.clear();
    if (announced) call('close', () => {}, 'Browser');
    await new Promise((resolve) => setImmediate(resolve));
    close();
    await journey.end();
    expect(lost).toBe(expected);
  });

  it('loses nothing where a context it never carried closes', async () => {
    let lost = 0;
    const journey = attempt(() => void (lost += 1));
    await journey.carry(contextWithJar().context);
    await journey.leave(contextWithJar().context);
    await journey.end();
    expect(lost).toBe(0);
  });

  it('is lost on a context that closes before it says what it holds', async () => {
    const { context, close } = contextWithJar();
    context.cookies = () => Promise.reject(new Error('Target page, context or browser has been closed'));
    let lost = 0;
    const journey = attempt(() => void (lost += 1));
    await journey.carry(context);
    await journey.leave(context);
    expect(lost).toBe(0);
    close();
    expect(lost).toBe(1);
  });

  it('is on no context whose attempt ended while the worker\'s was minted', async () => {
    const { context, written } = contextWithJar();
    let minted!: () => void;
    const mint = () => new Promise<undefined>((resolve) => (minted = () => resolve(undefined)));
    const journey = attemptJourney(cookie('mine'), () => {}, { asks: () => true, owns: none, mint, held: () => undefined, lose: () => {} });
    const carried = journey.carry(context);
    await new Promise((resolve) => setImmediate(resolve));
    await journey.end();
    minted();
    expect(await carried).toBeUndefined();
    expect(written).toEqual([]);
  });

  it('sees that a page dropped them though a read put them back since', async () => {
    const { context, jar, call } = contextWithJar();
    const cookies = context.cookies.bind(context);
    context.cookies = async () => cookies().then((held) => new Promise((answer) => setImmediate(answer, held)));
    let lost = 0;
    const journey = attempt(() => void (lost += 1));
    await journey.carry(context);
    jar.clear();
    call('storageState')();
    expect([...jar]).toEqual(['journey']);
    await journey.end();
    expect(lost).toBe(1);
  });

  it.each([
    ['during a read', ['storageState', 'fetch'], 1],
    ['a read starts during', ['fetch', 'storageState'], 1],
    ['with no read', ['fetch', 'click'], 0],
  ])('loses a call `context.request` makes %s, which no page announces', async (_, methods, expected) => {
    const { context, call } = contextWithJar();
    let lost = 0;
    const journey = attempt(() => void (lost += 1));
    await journey.carry(context);
    for (const done of methods.map((method) => call(method))) done();
    await journey.end();
    expect(lost).toBe(expected);
  });

  it.each([
    ['nothing of one that asks for nothing more', [], 0],
    ['what one still asks for', ['http://shop.test/api/price'], 1],
  ])('takes a context that refuses it as closing, and loses %s', async (_, urls, expected) => {
    const { context, request } = contextWithJar();
    context.addCookies = () => Promise.reject(new Error('Target page, context or browser has been closed'));
    let lost = 0;
    const journey = attempt(() => void (lost += 1));
    await journey.carry(context);
    for (const url of urls) await request(url);
    await journey.end();
    expect(lost).toBe(expected);
  });

  it('waits for no context that closes before it answers', async () => {
    const { context, close } = contextWithJar();
    context.addCookies = () => new Promise(() => {});
    const journey = attempt();
    const carried = journey.carry(context);
    await new Promise((resolve) => setImmediate(resolve));
    close();
    expect(await carried).toBe('j1');
    expect(await journey.end()).toEqual([]);
  });

  it('leaves nothing listening on a context that outlives it', async () => {
    const { context, closing, hearing } = contextWithJar();
    const journey = attempt();
    await journey.carry(context);
    await journey.end();
    expect({ closing: closing.size, hearing: hearing.size }).toEqual({ closing: 0, hearing: 0 });
  });

  it('is in no read made while the attempt ends, and never back after it', async () => {
    const { context, jar, listeners, call } = contextWithJar();
    const journey = attempt();
    await journey.carry(context);
    const before = call('storageState');
    const ending = journey.end();
    let seen: boolean | undefined;
    const during = call('storageState', () => void (seen = jar.has('journey')));
    before();
    during();
    await ending;
    await journey.carry(context);
    expect({ seen, left: [...jar], listeners }).toEqual({ seen: false, left: [], listeners: [] });
  });

  it('is followed by the worker\'s, which a read hides and a request without it reports', async () => {
    const { context, jar, call, request } = contextWithJar();
    const marked: unknown[] = [];
    const recorder = {
      join: async () => ({ journey: 'w1', cookies: [{ name: 'journey', value: 'w1', url: 'http://shop.test' }] }),
      uncarried: () => marked.push('the worker'),
    } as unknown as ExecutionRecorder;
    const journey = attempt();
    await journey.carry(context);
    await betweenTests(recorder, 'http://shop.test', journey);
    expect([...jar]).toEqual(['journey']);

    const read = call('storageState');
    expect([...jar]).toEqual([]);
    await request('http://cdn.test/logo.png');
    expect(marked).toEqual([]);
    await request('http://shop.test/api/price');
    expect(marked).toEqual(['the worker']);
    read();
    expect([...jar]).toEqual(['journey']);
  });

  it.each([
    ['', false],
    [', though the page dropped it', true],
  ])('comes off when the test ends where services announce and nothing records them%s', async (_, drops) => {
    const { context, jar, written, call } = contextWithJar();
    const varianceJourney = varianceEventFixtures.varianceJourney as unknown as (
      args: object,
      use: (journey: string | undefined) => Promise<void>,
      testInfo: TestInfo,
    ) => Promise<void>;
    const seen: number[] = [];
    await varianceJourney(
      {
        page: { context: () => context },
        varianceEvents: { heads: true, origin: 'http://shop.test/app/' },
        varianceEventDesk: { addressFor: () => 'http://desk.test' },
      },
      async () => {
        seen.push(jar.size);
        call('storageState', () => seen.push(jar.size))();
        seen.push(jar.size);
        if (drops) jar.clear();
      },
      { project: { use: {} } } as unknown as TestInfo,
    );
    expect([...seen, jar.size]).toEqual([2, 0, 2, 0]);
    expect(written[0]).toMatch(/ on http:\/\/shop\.test$/);
    expect(written.at(-1)).toMatch(/ off$/);
  });
});
