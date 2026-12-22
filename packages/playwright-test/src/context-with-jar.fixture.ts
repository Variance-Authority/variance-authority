import type { BrowserContext } from '@playwright/test';

interface Calls {
  onApiCallBegin(call: object, channel: { type?: string | undefined; method: string; params?: object | undefined }): void;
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

/** A context whose jar and client a test drives by hand. */
export function contextWithJar() {
  const jar = new Set<string>();
  const values = new Map<string, string>();
  const written: string[] = [];
  const listeners: Calls[] = [];
  const hearing = new Set<(request: object) => void>();
  const closing = new Set<(context: object) => void>();
  const workers: object[] = [];
  const opened = new Set<(page: object) => void>();
  /** The address of each frame a page shows. */
  const frames = ['http://shop.test/cart'];
  const pageOf = (sockets: Set<(socket: object) => void>) => ({
    on: (_: string, hear: (socket: object) => void) => void sockets.add(hear),
    off: (_: string, hear: (socket: object) => void) => void sockets.delete(hear),
    frames: () => frames.map((address) => ({ url: () => address })),
  });
  const sockets = new Set<(socket: object) => void>();
  const page = pageOf(sockets);
  let closed = false;
  let tell!: () => void;
  const told = new Promise<void>((resolve) => (tell = resolve));
  const heardAs = (event: string) => (event === 'close' ? closing : event === 'page' ? opened : hearing);
  const context = {
    _options: {},
    serviceWorkers: () => workers,
    pages: () => [page],
    on: (event: string, hear: (request: object) => void) => void heardAs(event).add(hear),
    off: (event: string, hear: (request: object) => void) => void heardAs(event).delete(hear),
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
  const call = (method: string, does: () => void = () => {}, type?: string, params?: object): (() => void) => {
    const made = {};
    for (const listener of listeners) listener.onApiCallBegin(made, { type, method, params });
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
  /** A socket a page opens, a new one where `on` says so; returns what tells of the first frame or the end of it. */
  const socket = (url: string, on: 'this page' | 'a new page' = 'this page'): ((event: string) => void) => {
    const heard = new Map<string, () => void>();
    const made = { url: () => url, on: (event: string, hear: () => void) => void heard.set(event, hear) };
    if (on === 'a new page') {
      const fresh = new Set<(socket: object) => void>();
      opened.forEach((hear) => hear(pageOf(fresh)));
      fresh.forEach((hear) => hear(made));
    } else sockets.forEach((hear) => hear(made));
    return (event) => heard.get(event)?.();
  };
  const close = (): void => {
    closed = true;
    closing.forEach((hear) => hear(context));
  };
  return { context, jar, written, listeners, closing, hearing, workers, frames, sockets, opened, call, request, socket, tell, close };
}
