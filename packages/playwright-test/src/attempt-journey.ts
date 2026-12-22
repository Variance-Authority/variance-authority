// compass: variance-authority.reach.journey
/**
 * One attempt's journey, on every browser context the attempt can reach.
 *
 * A context and an attempt do not share a lifetime: one a `beforeAll` opened
 * serves several tests. So a cookie set when the context was made would charge
 * what every later test ran to the first. While an attempt runs, each open
 * context carries its journey, but one a worker's fixture opened: what a test
 * left on that page the next one reads, so it is the worker's throughout. Once
 * the attempt is over, a context still open carries a journey no test owns
 * until the next begins: the request a hook makes is nobody's alone, and with
 * no journey at all the service would have no way to tell this worker what it
 * ran.
 *
 * A test can also read the cookies out, as `storageState()` does for the tests
 * that start signed in. What it reads is the suite's, so the journey is off
 * while Playwright reads or empties the jar.
 */

import type { BrowserContext, Request, TestInfo } from '@playwright/test';
import type { MintedJourney } from '@variance-authority/sense/journal';
import { cookieIn } from '@variance-authority/wire';
import type { VarianceEventsOptions } from './events.js';
import { quietly } from './quiet.js';

/** `address` where a cookie can be scoped to it: not an empty one, nor `localhost:3000`, whose scheme is `localhost:`. */
export function addressable(address: string | undefined): string | undefined {
  return address !== undefined && URL.canParse(address) && /^https?:$/.test(new URL(address).protocol) ? address : undefined;
}

/** The origin a test's or a worker's journey is scoped to, and so which services hear of it. */
export function journeyOrigin(events: VarianceEventsOptions, { project }: Pick<TestInfo, 'project'>): string | undefined {
  return addressable(events.origin ?? project.use.baseURL);
}

/** Told of each of Playwright's API calls before it is sent, and once it settled. */
interface ApiCallListener {
  readonly onApiCallBegin: (call: object, channel: { readonly type?: string; readonly method: string }) => void;
  readonly onApiCallEnd: (call: object) => void;
}

/** A context's own client instrumentation, one for every context of its Playwright; a test's stand-in has none. */
interface Instrumented {
  readonly _instrumentation?: {
    readonly addListener: (listener: ApiCallListener) => void;
    readonly removeListener: (listener: ApiCallListener) => void;
  };
}

export interface AttemptJourney {
  /** The journey, minted once, for whoever it takes over from. */
  readonly mint: () => Promise<MintedJourney | undefined>;
  /** The journey, where it was minted. */
  readonly held: () => MintedJourney | undefined;
  /**
   * Put the journey on `context`, once, minting it for the first. Resolves to
   * its id, or the worker's for a context of {@link ofWorker}, or nothing where
   * no head is recorded.
   */
  readonly carry: (context: BrowserContext) => Promise<string | undefined>;
  /** The open contexts the journey is on. */
  readonly carried: () => readonly BrowserContext[];
  /** Look, before `context` closes, whether it still holds the journey. */
  readonly leave: (context: BrowserContext) => Promise<void>;
  /**
   * Take the journey off every context that outlives the attempt, and resolve
   * to those. `next` is minted only when there is one, and replaces the journey
   * in one write, so no request leaves between the two with neither.
   */
  readonly end: (next?: () => Promise<MintedJourney | undefined>) => Promise<readonly BrowserContext[]>;
}

/**
 * The calls that read a context's jar, on the context and on its `request`, or
 * empty it. A journey kept in a saved state would charge what every later test
 * asked for to the one that saved it.
 */
const JAR_CALLS = new Set(['storageState', 'cookies', 'clearCookies', 'setStorageState']);

/** The contexts a worker's fixture opened, which carry the worker's journey whichever test runs. */
export const ofWorker = new WeakSet<BrowserContext>();

/** One context the journey is on: its first write, whether its last look was answered, and its close, which `gone` announces. */
interface Carried {
  put: Promise<void>;
  on: boolean;
  seen: boolean;
  readonly closed: Promise<void>;
  readonly gone: () => void;
}

/** Who else asks for something while the attempt runs: when, by which journey, and who to tell of a request that left without it. */
export interface Asker extends Pick<AttemptJourney, 'mint' | 'held'> {
  readonly asks: () => boolean;
  readonly lose: () => void;
}

/**
 * `lose` is told of a request that left without the journey, or that nobody can
 * say carried it by the time the attempt ends. `other` is asked at each of
 * Playwright's API calls whether the call is its own: a fixture the worker
 * shares is set up while the first test to need it runs, and what it asks for is
 * no more that test's than the next one's.
 */
export function attemptJourney(mint: Asker['mint'], lose: Asker['lose'], other?: Asker): AttemptJourney {
  let minting: Promise<MintedJourney | undefined> | undefined;
  let minted: MintedJourney | undefined;
  // The journey on the contexts now, and who loses with it.
  let on: MintedJourney | undefined;
  let losing = lose;
  const losers = new Set([lose]);
  const loseAll = (): void => losers.forEach((told) => told());
  const carrying = new Map<BrowserContext, Carried>();
  const open = new Set<object>();
  const fetching = new Set<object>();
  const looks: Promise<void>[] = [];
  let heardBy: Instrumented['_instrumentation'];
  let over = false;
  /** What `context` carries, and who loses with it. */
  const carriedBy = (context: BrowserContext): { journey: MintedJourney | undefined; loses: Asker['lose'] } =>
    other !== undefined && ofWorker.has(context) ? { journey: other.held(), loses: other.lose } : { journey: on, loses: losing };
  const heard = new Set<BrowserContext>();
  const unjudged = new Set<Request>();
  const gone = (context: BrowserContext): void => {
    const carried = carrying.get(context);
    carrying.delete(context);
    carried?.gone();
    // Nobody can say any more what its last requests carried.
    if (carried?.on === true && !carried.seen) loseAll();
  };

  const missed = (request: Request): void => {
    const { hostname } = new URL(request.url());
    const cookies = minted?.cookies.filter(({ url }) => new URL(url).hostname === hostname) ?? [];
    if (cookies.length === 0) return;
    // Judged by what it sent, not by when it is heard: one made once the call is
    // over can be announced before Playwright says the journey is back.
    unjudged.add(request);
    void quietly(request, () => request.allHeaders())
      .then(({ cookie }) => {
        // Read as the service reads it, so both agree on whether it was carried.
        const carried = cookies.every(({ name }) => cookieIn(cookie, name) !== undefined);
        if (unjudged.delete(request) && !carried) loseAll();
      })
      .catch(() => unjudged.delete(request) && loseAll());
  };
  const hearOn = (context: BrowserContext): void => {
    if (heard.has(context)) return;
    heard.add(context);
    context.on('request', missed);
  };
  // Not every Playwright announces what a service worker asks for, so where there is one nobody can say.
  const askedUnheard = (context: BrowserContext): void => void (context.serviceWorkers().length > 0 && loseAll());
  const hear = (): void => {
    for (const context of carrying.keys()) {
      hearOn(context);
      askedUnheard(context);
    }
  };
  const unhear = (): void => {
    for (const context of heard) {
      context.off('request', missed);
      askedUnheard(context);
    }
    heard.clear();
  };
  // A context may close under a write, as one an earlier test let go of without
  // waiting does. The write is then refused, or never answered at all, and
  // neither is a failure of the test that runs now.
  const write = (context: BrowserContext, { closed }: Carried, cookies: MintedJourney['cookies']): Promise<void> =>
    Promise.race([closed, quietly(context, () => context.addCookies([...cookies]))]);
  // Expired together, not cleared by name: in Playwright 1.55
  // `clearCookies({ name })` empties the jar and puts the rest back, so two at
  // once restore each other's cookie and the spec's own go missing.
  const put = async (expired: boolean, next?: MintedJourney): Promise<void> => {
    const writes = [...carrying].map(([context, carried]) => {
      const cookies = ((ofWorker.has(context) ? undefined : next) ?? carriedBy(context).journey)?.cookies ?? [];
      return write(context, carried, cookies.map((cookie) => (expired ? { ...cookie, expires: 0 } : cookie)));
    });
    // A browser that went away took the cookies with it.
    await Promise.allSettled(writes);
  };

  /**
   * Lose the attempt where `context` no longer holds what was put on it: an
   * application that clears its cookies at logout drops the journey, and nothing
   * announces that. While the context's requests are heard, they say. After the
   * `last` look it asks for nothing more.
   */
  const look = async (context: BrowserContext, last: boolean): Promise<void> => {
    const carried = carrying.get(context);
    const { journey, loses } = carriedBy(context);
    if (carried === undefined || journey === undefined) return;
    if (heard.has(context)) {
      carried.seen ||= last;
      return;
    }
    const { cookies } = journey;
    const jar = await Promise.race([carried.closed, quietly(context, () => context.cookies(cookies.map(({ url }) => url)))]).catch(() => {});
    if (jar === undefined) return;
    carried.seen ||= last;
    if (!cookies.every(({ name, value }) => jar.some((held) => held.name === name && held.value === value))) loses();
  };

  const lookAll = (last: boolean): void => void looks.push(...[...carrying.keys()].map((context) => look(context, last)));

  /** Have every context carry the journey of whoever asks from here on. */
  const turn = (): void => {
    // One that holds no journey opened no context, and none of these is its own.
    const asker = other?.asks() === true && other.held() !== undefined ? other : undefined;
    const journey = asker === undefined ? minted : asker.held();
    if (over || journey === undefined || journey === on) return;
    lookAll(false);
    on = journey;
    losing = asker?.lose ?? lose;
    losers.add(losing);
    if (open.size === 0) void put(false);
  };

  const calls: ApiCallListener = {
    // One connection keeps its order: what is sent here is done before the call.
    onApiCallBegin: (call, { type, method }) => {
      turn();
      // Its contexts go with it, and none of them is said to close first.
      if (type === 'Browser' && method === 'close') lookAll(true);
      if (method === 'fetch') fetching.add(call);
      const reads = JAR_CALLS.has(method);
      if (reads) open.add(call);
      // `context.request` sends what the jar holds, and no page announces it.
      if ((reads || method === 'fetch') && open.size > 0 && fetching.size > 0) loseAll();
      if (!reads) return;
      lookAll(false);
      hear();
      void put(true);
    },
    onApiCallEnd: (call) => {
      fetching.delete(call);
      if (!open.delete(call) || open.size > 0 || over) return;
      void put(false).then(() => {
        if (open.size === 0) unhear();
      });
    },
  };

  const mintOnce = () => (minting ??= mint().then((journey) => (minted = journey)));
  return {
    mint: mintOnce,
    held: () => minted,
    leave: (context) => look(context, true),
    carry: async (context) => {
      await mintOnce();
      if (minted === undefined || over) return undefined;
      // Both in hand before a call needs either: one about to be sent waits for nothing.
      const theirs = other !== undefined && ofWorker.has(context);
      if (theirs || other?.asks() === true) await other!.mint();
      if (over) return undefined;
      if (theirs) losers.add(other.lose);
      turn();
      const { journey } = carriedBy(context);
      if (journey === undefined) return undefined;
      if (heardBy === undefined) {
        heardBy = (context as Instrumented)._instrumentation;
        heardBy?.addListener(calls);
      }
      let carried = carrying.get(context);
      if (carried === undefined) {
        let announce!: () => void;
        const closed = new Promise<void>((resolve) => (announce = resolve));
        const entry: Carried = { closed, gone: announce, put: closed, on: false, seen: false };
        carrying.set(context, (carried = entry));
        // One that refused it and still asks for something is heard asking.
        entry.put = write(context, entry, journey.cookies).then(
          () => void (entry.on = carrying.has(context)),
          () => hearOn(context),
        );
        // Not before: a state read while it closes is read without the journey too.
        context.on('close', gone);
      }
      await carried.put;
      return (theirs ? journey : minted).journey;
    },
    carried: () => [...carrying.keys()],
    end: async (next) => {
      // A call the test did not wait for may end after this, and puts nothing
      // back; one made while this waits still finds the journey gone.
      over = true;
      await minting;
      lookAll(true);
      const following = carrying.size > 0 ? await next?.() : undefined;
      await (following === undefined ? put(true) : put(false, following));
      await Promise.all(looks);
      unhear();
      heardBy?.removeListener(calls);
      heardBy = undefined;
      if (unjudged.size > 0) loseAll();
      unjudged.clear();
      for (const context of carrying.keys()) context.off('close', gone);
      return [...carrying.keys()];
    },
  };
}
