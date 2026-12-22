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

import type { BrowserContext, Request } from '@playwright/test';
import type { MintedJourney } from '@variance-authority/sense/journal';
import { cookieIn } from '@variance-authority/wire';
import { clientOf, hear as hearClient, type ClientListener } from './playwright-client.js';
import { quietly } from './quiet.js';
import { sourceOf } from './requests.js';

export interface AttemptJourney {
  /** The journey, minted once, for whoever it takes over from. */
  readonly mint: () => Promise<MintedJourney | undefined>;
  /** The journey, where it was minted. */
  readonly held: () => MintedJourney | undefined;
  /**
   * Put the journey on `context`, once, minting it for the first. Resolves to
   * its id, or the worker's for a context it {@link Asker.owns}, or nothing
   * where no head is recorded.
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

/** One context the journey is on: who hears its requests, its first write, whether its last look was answered, and its close, which `gone` announces. */
interface Carried {
  readonly asked: (request: Request) => void;
  put: Promise<void>;
  on: boolean;
  seen: boolean;
  readonly closed: Promise<void>;
  readonly gone: () => void;
}

/** Who else asks for something while the attempt runs: when, by which journey, and who to tell of a request that left without it. */
export interface Asker extends Pick<AttemptJourney, 'mint' | 'held'> {
  readonly asks: () => boolean;
  /** Whether `context` is theirs, and so carries their journey whoever asks. */
  readonly owns: (context: BrowserContext) => boolean;
  readonly lose: () => void;
}

/**
 * Whether `request` left the browser with the cookies of none of the journeys
 * `due` answers. An adopter's page decides that and not its jar: `credentials:
 * 'omit'` leaves them behind, and so does a plain `fetch` to the service from
 * another port. A route may put back an id it kept from another spec's test.
 *
 * Without them, only proof that nothing left clears it: the test answered it, or
 * the browser did from its cache. A header a browser or a route keeps back, a
 * service worker's answer and no answer prove nothing.
 */
async function leftWithout(request: Request, due: () => readonly MintedJourney['cookies'][]): Promise<boolean> {
  const headers = await request.allHeaders();
  // Read as the service reads it, so both agree on whether it was carried.
  if (due().some((cookies) => cookies.every(({ name, value }) => cookieIn(headers['cookie'], name) === value))) return false;
  const response = await request.response();
  const source = response === null ? undefined : await sourceOf(response);
  return source !== 'unsent' && source !== 'cached';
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
  let unhearClient: (() => void) | undefined;
  let over = false;
  /** What `context` carries, or will once `next` takes over, and who loses with it. */
  const carriedBy = (context: BrowserContext, next = on): { journey: MintedJourney | undefined; loses: Asker['lose'] } =>
    other?.owns(context) === true ? { journey: other.held(), loses: other.lose } : { journey: next, loses: losing };
  // The requests nobody has judged yet, and what counts each as lost.
  const unjudged = new Map<Request, { readonly judged: Promise<void>; readonly lost: () => void }>();
  // The journey is off for a read, and a jar without it says nothing.
  let hidden = false;
  // Not every Playwright announces what a service worker asks for, so where there is one nobody can say.
  const askedUnheard = (context: BrowserContext): void => void (context.serviceWorkers().length > 0 && loseAll());
  const hide = (): void => {
    hidden = true;
    for (const context of carrying.keys()) askedUnheard(context);
  };
  const show = (): void => {
    if (hidden) for (const context of carrying.keys()) askedUnheard(context);
    hidden = false;
  };
  const gone = (context: BrowserContext): void => {
    const carried = carrying.get(context);
    carrying.delete(context);
    carried?.gone();
    if (hidden) askedUnheard(context);
    // Nobody can say any more what its last requests carried.
    if (carried?.on === true && !carried.seen) loseAll();
  };

  /**
   * The cookies of each journey `request` may carry to the service, the test's or
   * the worker's: none on its way to another host. A route may yet send it on, so
   * it is asked of the address it has now.
   */
  const due = (request: Request): readonly MintedJourney['cookies'][] => {
    const { hostname } = new URL(request.url());
    return [minted, other?.held()]
      .map((journey) => journey?.cookies.filter(({ url }) => new URL(url).hostname === hostname) ?? [])
      .filter((cookies) => cookies.length > 0);
  };
  const asked = (context: BrowserContext, request: Request): void => {
    // Heard later than it was made, so whoever asked since the attempt began may have.
    const loses = other?.owns(context) === true ? other.lose : loseAll;
    const lost = (): void => void (unjudged.delete(request) && due(request).length > 0 && loses());
    const judged = quietly(request, () => leftWithout(request, () => due(request))).then((left) => (left ? lost() : void unjudged.delete(request)), lost);
    unjudged.set(request, { judged, lost });
  };
  /** Wait for the judgement of each request that is over; one still running may never say. */
  const judgeEnded = async (): Promise<void> => {
    await Promise.all([...unjudged].filter(([request]) => request.timing().responseEnd >= 0).map(([, { judged }]) => judged));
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
      const cookies = carriedBy(context, next).journey?.cookies ?? [];
      return write(context, carried, cookies.map((cookie) => (expired ? { ...cookie, expires: 0 } : cookie)));
    });
    // A browser that went away took the cookies with it.
    await Promise.allSettled(writes);
  };

  /**
   * Lose the attempt where `context` no longer holds what was put on it: an
   * application that clears its cookies at logout drops the journey, and what
   * leaves without it then can be a call no context announces, as one of
   * `context.request` or a socket is. After the `last` look it asks for nothing
   * more.
   */
  const look = async (context: BrowserContext, last: boolean): Promise<void> => {
    const carried = carrying.get(context);
    const { journey, loses } = carriedBy(context);
    if (carried === undefined || journey === undefined) return;
    if (hidden || !carried.on) {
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

  const calls: ClientListener = {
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
      hide();
      void put(true);
    },
    onApiCallEnd: (call) => {
      fetching.delete(call);
      if (!open.delete(call) || open.size > 0 || over) return;
      void put(false).then(() => {
        if (open.size === 0) show();
      });
    },
  };

  const mintOnce = () => (minting ??= mint().then((journey) => (minted = journey)));
  return {
    mint: mintOnce,
    held: () => minted,
    leave: async (context) => {
      await look(context, true);
      await judgeEnded();
    },
    carry: async (context) => {
      await mintOnce();
      if (minted === undefined || over) return undefined;
      // Both in hand before a call needs either: one about to be sent waits for nothing.
      const theirs = other?.owns(context) === true ? other : undefined;
      if (theirs !== undefined || other?.asks() === true) await other!.mint();
      if (over) return undefined;
      if (theirs !== undefined) losers.add(theirs.lose);
      turn();
      const { journey } = carriedBy(context);
      if (journey === undefined) return undefined;
      unhearClient ??= hearClient(clientOf(context), calls);
      let carried = carrying.get(context);
      if (carried === undefined) {
        let announce!: () => void;
        const closed = new Promise<void>((resolve) => (announce = resolve));
        const entry: Carried = { asked: (request) => asked(context, request), closed, gone: announce, put: closed, on: false, seen: false };
        carrying.set(context, (carried = entry));
        // Before the write: one that refused it and still asks for something is heard asking.
        context.on('request', entry.asked);
        entry.put = write(context, entry, journey.cookies).then(
          () => void (entry.on = carrying.has(context)),
          () => {},
        );
        // Not before: a state read while it closes is read without the journey too.
        context.on('close', gone);
      }
      await carried.put;
      return (theirs === undefined ? minted : journey).journey;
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
      await judgeEnded();
      show();
      unhearClient?.();
      unhearClient = undefined;
      for (const { lost } of unjudged.values()) lost();
      for (const [context, { asked }] of carrying) {
        context.off('request', asked);
        context.off('close', gone);
      }
      return [...carrying.keys()];
    },
  };
}
