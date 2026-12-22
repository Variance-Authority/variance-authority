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

import type { BrowserContext, Page, Request, WebSocket } from '@playwright/test';
import type { MintedJourney } from '@variance-authority/sense/journal';
import { verdictOf, type SeenRequest } from './journey-verdict.js';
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

/** One context the journey is on: what stops hearing its requests, its first write, whether its last look was answered, and its close, which `gone` announces. */
interface Carried {
  readonly unhear: () => void;
  put: Promise<void>;
  on: boolean;
  seen: boolean;
  readonly closed: Promise<void>;
  readonly gone: () => void;
}

/** Whether every frame `page` shows is of the site `address` is, so whichever opened a socket to it had the browser send the cookies along. */
function sameSite(page: Page, address: string): boolean {
  const siteOf = (url: string): string => {
    const { protocol, hostname } = new URL(url);
    return `${protocol.replace('ws', 'http')}//${hostname}`;
  };
  return page.frames().every((frame) => siteOf(frame.url() || 'about:blank') === siteOf(address));
}

/** Who else asks for something while the attempt runs: when, by which journey, and who to tell of a request that left without it. */
export interface Asker extends Pick<AttemptJourney, 'mint' | 'held'> {
  readonly asks: () => boolean;
  /** Whether `context` is theirs, and so carries their journey whoever asks. */
  readonly owns: (context: BrowserContext) => boolean;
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
  let unhearClient: (() => void) | undefined;
  let over = false;
  /** What `context` carries, or will once `next` takes over, and who loses with it. */
  const carriedBy = (context: BrowserContext, next = on): { journey: MintedJourney | undefined; loses: Asker['lose'] } =>
    other?.owns(context) === true ? { journey: other.held(), loses: other.lose } : { journey: next, loses: losing };
  // What takes over is put on while this still hears, and what leaves with it is the next one's.
  let following: MintedJourney | undefined;
  const judge = (seen: SeenRequest) => verdictOf(seen, [minted, other?.held(), following]);
  /** Each request heard, until the browser has said enough of it to be judged. */
  const unjudged = new Map<Request, { readonly judged: Promise<void>; readonly unanswered: () => void }>();
  /** Hear what `context` asks for, telling `loses` of each lost request, until the function returned is called. */
  const hearRequests = (context: BrowserContext, loses: Asker['lose']): (() => void) => {
    const onRequest = (request: Request): void => {
      const settle = (seen: Omit<SeenRequest, 'address'>): void => {
        // A route may send it on, so it is judged at the address it has now.
        if (unjudged.delete(request) && judge({ address: request.url(), ...seen }) === 'lost') loses();
      };
      const read = async (): Promise<void> => {
        const { cookie } = await request.allHeaders();
        // One that carried it waits for no answer, which a long poll may never get.
        if (judge({ address: request.url(), cookie }) === 'carried') return settle({ cookie });
        const response = await request.response();
        settle({ cookie, source: response === null ? undefined : await sourceOf(response) });
      };
      const unanswered = (): void => settle({});
      unjudged.set(request, { judged: quietly(request, read).catch(unanswered), unanswered });
    };
    context.on('request', onRequest);
    return () => void context.off('request', onRequest);
  };
  /** Wait for the judgement of each request that is over; one still running may never say. */
  const judgedAll = async (): Promise<void> => {
    await Promise.all([...unjudged].filter(([request]) => request.timing().responseEnd >= 0).map(([, { judged }]) => judged));
  };

  // Playwright announces a socket and never says which cookies its handshake took, nor when it
  // left: one that left while the journey was off is heard after it is back. So a socket is
  // believed only where the journey had not come off yet, and its handshake was through when it did,
  // and only from a page whose cookies the browser sends: nothing says which of its frames opened it.
  const opening = new Map<WebSocket, () => void>();
  let doubted = false;
  const hearSockets = (context: BrowserContext, loses: Asker['lose']): (() => void) => {
    const heard = new Map<Page, (socket: WebSocket) => void>();
    const onSocket = (page: Page, socket: WebSocket): void => {
      const lost = (): void => void (judge({ address: socket.url() }) === 'lost' && loses());
      if (doubted || !sameSite(page, socket.url())) return lost();
      opening.set(socket, lost);
      // Nothing says a handshake is through but a frame, or the end of the socket.
      for (const event of ['framesent', 'framereceived', 'close'] as const) {
        socket.on(event as 'close', () => void opening.delete(socket));
      }
    };
    const onPage = (page: Page): void => {
      const hear = (socket: WebSocket): void => onSocket(page, socket);
      heard.set(page, hear);
      page.on('websocket', hear);
    };
    context.pages().forEach(onPage);
    context.on('page', onPage);
    return () => {
      context.off('page', onPage);
      for (const [page, hear] of heard) page.off('websocket', hear);
    };
  };
  /** The journey comes off: what is opening, or is heard from here on, may have left without it. */
  const doubtSockets = (): void => {
    doubted = true;
    for (const lost of opening.values()) lost();
    opening.clear();
  };
  // The journey is off for a read, and a jar without it says nothing.
  let hidden = false;
  // Not every Playwright announces what a service worker asks for, so where there is one nobody can say.
  const askedUnheard = (context: BrowserContext): void => void (context.serviceWorkers().length > 0 && loseAll());
  const hide = (): void => {
    hidden = true;
    doubtSockets();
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
   * `context.request` is, or a socket, whose cookies nobody says. After the `last` look it asks for nothing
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
      await judgedAll();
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
        // Heard later than it was made, so whoever asked since the attempt began may have.
        // Before the write: one that refused it and still asks for something is heard asking.
        const loses = theirs === undefined ? loseAll : theirs.lose;
        const unhears = [hearRequests(context, loses), hearSockets(context, loses)];
        const unhear = (): void => unhears.forEach((stop) => stop());
        const entry: Carried = { unhear, closed, gone: announce, put: closed, on: false, seen: false };
        carrying.set(context, (carried = entry));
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
      following = carrying.size > 0 ? await next?.() : undefined;
      if (following === undefined) doubtSockets();
      await (following === undefined ? put(true) : put(false, following));
      await Promise.all(looks);
      await judgedAll();
      show();
      unhearClient?.();
      unhearClient = undefined;
      // By its address alone: nobody waits for what is left any longer.
      for (const { unanswered } of unjudged.values()) unanswered();
      for (const [context, { unhear }] of carrying) {
        unhear();
        context.off('close', gone);
      }
      return [...carrying.keys()];
    },
  };
}
