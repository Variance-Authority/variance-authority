import type { BrowserContext, Frame, Page, TestInfo } from '@playwright/test';
import { claimPageSource } from '@variance-authority/sense/journal';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ExecutionRecorder } from './execution-recorder.js';
import { varianceDocumentFixtures } from './documents.js';
import { startWorker } from './worker-journey.js';

type ContextFixture = (
  args: { readonly context: BrowserContext; readonly varianceDocuments: unknown },
  use: (context: BrowserContext) => Promise<void>,
  testInfo: TestInfo,
) => Promise<void>;
type DocumentsFixture = (
  args: { readonly playwright: object; readonly varianceRecorder: ExecutionRecorder | undefined; readonly varianceEvents: object },
  use: (documents: unknown) => Promise<void>,
  testInfo: TestInfo,
) => Promise<void>;

const SPEC = '/repo/tests/shop.spec.ts';

/** The scripts a context was given to run before each of its pages. */
const installed: string[] = [];
/** What hears the requests a context sends, for a test to send one itself. */
const hearing: Array<(request: unknown) => void> = [];

/** A context of one page with one frame, whose events nothing fires. */
function contextOfOneFrame(navigations = 0): BrowserContext {
  const frame = {} as Frame;
  const page = { frames: () => [frame], mainFrame: () => frame, on: () => page, off: () => page } as unknown as Page;
  const request = { isNavigationRequest: () => true, redirectedFrom: () => null, frame: () => frame };
  const context = {
    addInitScript: async (script: string) => void installed.push(script),
    pages: () => [page],
    on: (event: string, listener: (request: unknown) => void) => {
      if (event === 'request') hearing.push(listener);
      if (event === 'request') for (let count = 0; count < navigations; count += 1) queueMicrotask(() => listener(request));
      return context;
    },
    off: () => context,
  } as unknown as BrowserContext;
  return context;
}

/** A recorder whose every drain is held by the page, as an open `alert` holds it. */
function recorderHeld(): ExecutionRecorder & { readonly marked: boolean[] } {
  const marked: boolean[] = [];
  return {
    marked,
    heads: [],
    owner: () => 'tests/shop.spec.ts',
    follow: () => () => {},
    join: async () => undefined,
    note: () => new Promise<number>(() => {}),
    mark: (_owner: string, complete: boolean) => marked.push(complete),
    doubt: () => marked.push(false),
  } as unknown as ExecutionRecorder & { readonly marked: boolean[] };
}

/** A recorder whose drains each say they carried `carried` replaced documents, telling stories. */
function recorderCarrying(carried: number): ExecutionRecorder & { readonly marked: boolean[]; readonly lost: string[] } {
  const marked: boolean[] = [];
  const lost: string[] = [];
  return {
    marked,
    lost,
    heads: [],
    owner: () => 'tests/shop.spec.ts',
    follow: () => () => {},
    join: async () => undefined,
    note: async () => carried,
    mark: (_owner: string, complete: boolean) => marked.push(complete),
    doubt: () => marked.push(false),
    lose: (_owner: string, subject: { id: string }) => lost.push(subject.id),
  } as unknown as ExecutionRecorder & { readonly marked: boolean[]; readonly lost: string[] };
}

const testInfo = { file: SPEC, titlePath: ['shop.spec.ts', 'buys'], project: { name: '', use: { baseURL: 'http://shop.test' } }, testId: 't1' } as unknown as TestInfo;

/**
 * The `context` fixture with `use`, inside the automatic `varianceDocuments` it
 * asks for, over a client that tells nothing of the contexts it makes.
 */
function contextFixture(recorder: ExecutionRecorder, use: (context: BrowserContext) => Promise<void>, navigations = 0): Promise<void> {
  const [documents] = varianceDocumentFixtures.varianceDocuments as unknown as [DocumentsFixture];
  const context = varianceDocumentFixtures.context as unknown as ContextFixture;
  return documents(
    { playwright: {}, varianceRecorder: recorder, varianceEvents: {} },
    (handed) => context({ context: contextOfOneFrame(navigations), varianceDocuments: handed }, use, testInfo),
    testInfo,
  );
}

afterEach(() => {
  vi.useRealTimers();
  installed.length = 0;
  hearing.length = 0;
});

describe('the `context` fixture', () => {
  it('claims every page of the context before it loads, though the run tells no story and names no head', async () => {
    await contextFixture(recorderCarrying(0), async () => {});
    expect(installed).toEqual([claimPageSource()]);
  });

  it('hears no context, and hands the test\'s own on as it came, in a run that records nothing', async () => {
    const heard: unknown[] = [];
    const playwright = { _instrumentation: { addListener: (listener: unknown) => heard.push(listener), removeListener: () => {} } };
    const [documents] = varianceDocumentFixtures.varianceDocuments as unknown as [DocumentsFixture];
    const context = varianceDocumentFixtures.context as unknown as ContextFixture;
    const own = contextOfOneFrame();
    const used: BrowserContext[] = [];
    await documents(
      { playwright, varianceRecorder: undefined, varianceEvents: {} },
      (handed) => context({ context: own, varianceDocuments: handed }, async (given) => void used.push(given), testInfo),
      testInfo,
    );
    expect({ heard, installed, own: used[0] === own }).toEqual({ heard: [], installed: [], own: true });
  });

  it('puts one journey on every context of a test before it is handed on, and mints none for a test that opens none', async () => {
    const asked: unknown[][] = [];
    const recorder = {
      ...recorderCarrying(0),
      join: async (...args: unknown[]) => {
        asked.push(args);
        return { journey: `j${asked.length}`, cookies: [{ name: 'journey', value: `j${asked.length}`, url: 'http://shop.test' }] };
      },
    } as unknown as ExecutionRecorder;
    const carried: string[] = [];
    const open = (): BrowserContext =>
      Object.assign(contextOfOneFrame(), {
        addCookies: async (cookies: readonly { value: string }[]) => void carried.push(...cookies.map(({ value }) => value)),
        cookies: async () => [],
      });
    const listeners: { runAfterCreateBrowserContext: (context: BrowserContext) => Promise<void> }[] = [];
    const playwright = {
      _instrumentation: { addListener: (listener: (typeof listeners)[number]) => listeners.push(listener), removeListener: () => {} },
    };
    const [documents] = varianceDocumentFixtures.varianceDocuments as unknown as [DocumentsFixture];
    const run = (body: () => Promise<void>) =>
      documents({ playwright, varianceRecorder: recorder, varianceEvents: {} }, body, { ...testInfo });

    await run(async () => {});
    expect(asked).toEqual([]);

    await run(async () => {
      await Promise.all([open(), open()].map((context) => listeners.at(-1)!.runAfterCreateBrowserContext(context)));
      expect(carried).toEqual(['j1', 'j1']);
      expect(asked).toEqual([['tests/shop.spec.ts', 'http://shop.test', expect.objectContaining({ id: 't1' })]]);
    });
  });

  it('gives a context that outlives its test the next test\'s journey, and one no test owns between them', async () => {
    let minted = 0;
    const owners: unknown[] = [];
    const recorder = {
      ...recorderCarrying(0),
      join: async (owner: string | undefined) => {
        minted += 1;
        owners.push(owner);
        return { journey: `j${minted}`, cookies: [{ name: 'journey', value: `j${minted}`, url: 'http://shop.test' }] };
      },
    } as unknown as ExecutionRecorder;
    const jar = new Map<string, string>();
    const shared = Object.assign(contextOfOneFrame(), {
      addCookies: async (cookies: readonly { name: string; value: string; expires?: number }[]) =>
        cookies.forEach(({ name, value, expires }) => (expires === 0 ? jar.delete(name) : jar.set(name, value))),
      cookies: async () => [...jar].map(([name, value]) => ({ name, value })),
    });
    const playwright = { _instrumentation: { addListener: () => {}, removeListener: () => {} }, _allContexts: () => [shared] };
    const [documents] = varianceDocumentFixtures.varianceDocuments as unknown as [DocumentsFixture];
    const seen: unknown[] = [];
    for (let test = 0; test < 2; test += 1) {
      const use = async () => void seen.push(jar.get('journey'));
      await documents({ playwright, varianceRecorder: recorder, varianceEvents: {} }, use, { ...testInfo });
      seen.push(jar.get('journey'));
    }
    expect(seen).toEqual(['j1', 'j2', 'j3', 'j4']);
    expect(owners).toEqual(['tests/shop.spec.ts', undefined, 'tests/shop.spec.ts', undefined]);
  });

  const client = { _instrumentation: { addListener: () => {}, removeListener: () => {} }, _allContexts: () => [] };
  it.each<[string, string[], object, string[], object?]>([
    ['which contexts are open, in a run that names heads', ['shop'], { _instrumentation: { addListener: () => {}, removeListener: () => {} } }, ['the worker called']],
    ['which contexts are made, in a run that names heads', ['shop'], { _allContexts: () => [] }, ['the worker called']],
    ['either, in a run that names none', [], {}, []],
    ['which fixture runs, in a run that names heads', ['shop'], client, ['the worker called'], {}],
    ['which fixture runs, in a run that names none', [], client, [], {}],
    ['nothing: it says all of it', ['shop'], client, []],
  ])('believes no spec of a worker whose Playwright cannot say %s', async (_, heads, playwright, expected, runnable: object = { fixture: { title: 'varianceDocuments' } }) => {
    const told: string[] = [];
    const recorder = { ...recorderCarrying(0), heads, doubt: () => void told.push('the worker called') } as unknown as ExecutionRecorder;
    const [documents] = varianceDocumentFixtures.varianceDocuments as unknown as [DocumentsFixture];

    const info = { ...testInfo, _timeoutManager: { _running: { runnable } } };
    await documents({ playwright, varianceRecorder: recorder, varianceEvents: {} }, async () => {}, info);

    expect(told).toEqual(expected);
  });

  it('puts a journey on a context still being opened as the test starts, which only Playwright knows to be open', async () => {
    let answer!: () => void;
    const started = new Promise<void>((resolve) => (answer = resolve));
    const recorder = {
      ...recorderCarrying(0),
      heads: ['shop'],
      doubt: () => {},
      join: async (owner: string | undefined) => {
        await started;
        return { journey: 'j', cookies: [{ name: 'journey', value: owner ?? 'the worker', url: 'http://shop.test' }] };
      },
    } as unknown as ExecutionRecorder;
    const jar = new Map<string, string>();
    const opening = Object.assign(contextOfOneFrame(), {
      addCookies: async (cookies: readonly { name: string; value: string }[]) => cookies.forEach(({ name, value }) => jar.set(name, value)),
      cookies: async () => [...jar].map(([name, value]) => ({ name, value })),
    });
    const listeners: { runAfterCreateBrowserContext: (context: BrowserContext) => Promise<void> }[] = [];
    const playwright = {
      _instrumentation: { addListener: (listener: (typeof listeners)[number]) => listeners.push(listener), removeListener: () => {} },
      _allContexts: () => [opening],
    };
    startWorker(recorder, playwright, 'http://shop.test');
    const [documents] = varianceDocumentFixtures.varianceDocuments as unknown as [DocumentsFixture];
    const seen: unknown[] = [];

    // A hook that did not wait for its `newContext`.
    const opened = listeners[0]!.runAfterCreateBrowserContext(opening);
    const ran = documents({ playwright, varianceRecorder: recorder, varianceEvents: {} }, async () => void seen.push(jar.get('journey')), { ...testInfo });
    answer();
    await Promise.all([opened, ran]);

    expect(seen).toEqual(['the worker']);
  });

  it('leaves no context without a journey as the test ends: one opened meanwhile, or one beside a context it could not tape', async () => {
    const recorder = {
      ...recorderCarrying(0),
      join: async (owner: string | undefined) => ({ journey: 'j', cookies: [{ name: 'journey', value: owner ?? 'the worker', url: 'http://shop.test' }] }),
    } as unknown as ExecutionRecorder;
    const opened = () => {
      const jar = new Map<string, string>();
      const context = Object.assign(contextOfOneFrame(), {
        addCookies: async (cookies: readonly { name: string; value: string }[]) => cookies.forEach(({ name, value }) => jar.set(name, value)),
        cookies: async () => [...jar].map(([name, value]) => ({ name, value })),
      });
      return { context, holds: () => jar.get('journey') };
    };
    type Told = { runAfterCreateBrowserContext: (context: BrowserContext) => Promise<void> };
    const listeners = new Set<Told>();
    const first = opened();
    const playwright = {
      _instrumentation: { addListener: (it: Told) => listeners.add(it), removeListener: (it: Told) => listeners.delete(it) },
      _allContexts: () => [first.context],
    };
    const tell = (context: BrowserContext) => Promise.all([...listeners].map((it) => it.runAfterCreateBrowserContext(context)));
    const [documents] = varianceDocumentFixtures.varianceDocuments as unknown as [DocumentsFixture];
    const run = (use: () => Promise<void>) => documents({ playwright, varianceRecorder: recorder, varianceEvents: {} }, use, { ...testInfo });

    const late = opened();
    let creating: Promise<unknown> | undefined;
    recorder.note = async () => {
      creating ??= tell(late.context);
      return 0;
    };
    await run(async () => void (await tell(opened().context)));
    await creating;
    expect([first.holds(), late.holds()]).toEqual(['the worker', 'the worker']);

    const refuses = Object.assign(opened().context, { addInitScript: () => Promise.reject(new Error('closed')) });
    await expect(run(async () => void (await tell(refuses).catch(() => {})))).rejects.toThrow('closed');
    expect(first.holds()).toBe('the worker');
  });

  it.each([
    ['http://shop.test/api/price', [false]],
    ['http://cdn.test/logo.png', []],
  ])('does not believe a case whole whose page asked the service while its cookies were read: %s', async (url, marked) => {
    const recorder = {
      ...recorderCarrying(0),
      join: async () => ({ journey: 'j1', cookies: [{ name: 'journey', value: 'j1', url: 'http://shop.test' }] }),
    } as unknown as ExecutionRecorder & { readonly marked: boolean[] };
    let client!: { onApiCallBegin(call: object, channel: { method: string }): void };
    const shared = Object.assign(contextOfOneFrame(), {
      addCookies: async () => {},
      cookies: async () => [{ name: 'journey', value: 'j1' }],
      serviceWorkers: () => [],
      _instrumentation: { addListener: (listener: typeof client) => void (client = listener), removeListener: () => {} },
    });
    const playwright = { _instrumentation: { addListener: () => {}, removeListener: () => {} }, _allContexts: () => [shared] };
    const [documents] = varianceDocumentFixtures.varianceDocuments as unknown as [DocumentsFixture];
    const request = { isNavigationRequest: () => false, method: () => 'GET', url: () => url, allHeaders: async () => ({}), resourceType: () => 'fetch' };

    await documents(
      { playwright, varianceRecorder: recorder, varianceEvents: {} },
      async () => {
        client.onApiCallBegin({}, { method: 'storageState' });
        for (const listener of hearing) listener(request);
      },
      { ...testInfo },
    );

    expect(recorder.marked).toEqual(marked);
  });

  it.each([
    ['held its cookies', [{ name: 'journey', value: 'j1' }], []],
    ['dropped its cookies', [], [false]],
  ])('believes a case by what a context it closed carried: one that %s', async (_, jar, marked) => {
    const recorder = {
      ...recorderCarrying(0),
      join: async () => ({ journey: 'j1', cookies: [{ name: 'journey', value: 'j1', url: 'http://shop.test' }] }),
    } as unknown as ExecutionRecorder & { readonly marked: boolean[] };
    let closing: ((context: BrowserContext) => void) | undefined;
    const opened = contextOfOneFrame();
    const hear = opened.on.bind(opened) as (event: string, listener: NonNullable<typeof closing>) => BrowserContext;
    Object.assign(opened, {
      addCookies: async () => {},
      cookies: async () => jar,
      on: (event: string, listener: NonNullable<typeof closing>) => {
        if (event === 'close') closing = listener;
        return hear(event, listener);
      },
    });
    type Told = Record<'runAfterCreateBrowserContext' | 'runBeforeCloseBrowserContext', (context: BrowserContext) => Promise<void>>;
    let client!: Told;
    const playwright = { _instrumentation: { addListener: (listener: Told) => void (client = listener), removeListener: () => {} } };
    const [documents] = varianceDocumentFixtures.varianceDocuments as unknown as [DocumentsFixture];

    await documents(
      { playwright, varianceRecorder: recorder, varianceEvents: {} },
      async () => {
        await client.runAfterCreateBrowserContext(opened);
        await client.runBeforeCloseBrowserContext(opened);
        closing!(opened);
      },
      { ...testInfo },
    );

    expect(recorder.marked).toEqual(marked);
  });

  it('ends a teardown whose statement drain the page holds, and marks the case incomplete', async () => {
    vi.useFakeTimers();
    const recorder = recorderHeld();
    const torn = contextFixture(recorder, async () => {
      const realm = globalThis as { __VA__?: { c?: (line: number, file: string) => unknown } };
      void realm.__VA__?.c?.(3, SPEC);
    });
    let done = false;
    void torn.then(() => {
      done = true;
    });

    await vi.advanceTimersByTimeAsync(2000);

    expect(done).toBe(true);
    expect(recorder.marked).toEqual([false]);
  });

  it('waits once for a drain the page holds, and lets every later statement through at once', async () => {
    vi.useFakeTimers();
    const recorder = recorderHeld();
    const realm = globalThis as { __VA__?: { c?: (line: number, file: string) => unknown } };
    let release = (): void => {};
    const torn = contextFixture(recorder, () => new Promise<void>((resolve) => (release = resolve)));
    await vi.advanceTimersByTimeAsync(0);
    const settled: number[] = [];
    const statement = (line: number): void => {
      void Promise.resolve(realm.__VA__?.c?.(line, SPEC)).then(() => settled.push(line));
    };

    statement(3);
    await vi.advanceTimersByTimeAsync(1000);
    statement(4);
    statement(5);
    await vi.advanceTimersByTimeAsync(0);

    expect(settled).toEqual([3, 4, 5]);
    release();
    await vi.advanceTimersByTimeAsync(2000);
    await torn;
  });

  it('believes a case whole whose replaced document the next one carried, and not one whose document was lost', async () => {
    const carried = recorderCarrying(1);
    const lost = recorderCarrying(0);
    // The page the test opened, and the one a navigation replaced it with.
    await contextFixture(carried, async () => {}, 2);
    await contextFixture(lost, async () => {}, 2);

    expect({ carried: carried.marked, lost: lost.marked }).toEqual({ carried: [], lost: [false] });
    // The case's story is told the same, so a reader knows what it is missing.
    expect({ carried: carried.lost, lost: lost.lost }).toEqual({ carried: [], lost: ['t1'] });
  });

  it('lets the test go on when a window asks for its document, and does not believe it whole where no window was reported', async () => {
    const recorder = recorderCarrying(0);
    const request = {
      isNavigationRequest: () => true,
      redirectedFrom: () => null,
      frame: () => {
        throw new Error('Frame for this navigation request is not available');
      },
    };

    await contextFixture(recorder, async () => {
      for (const listener of hearing) listener(request);
    });

    expect({ marked: recorder.marked, lost: recorder.lost }).toEqual({ marked: [false], lost: ['t1'] });
  });

  it('says on a line what it sent and what was still out at its end, and on the last what the test ended with out', async () => {
    const said: string[] = [];
    const recorder = {
      ...recorderCarrying(1),
      cut: (_owner: string, _subject: unknown, line: number) => said.push(`line ${line}`),
      say: (_owner: string, _subject: unknown, note: string) => said.push(note),
    } as unknown as ExecutionRecorder;
    const price = { isNavigationRequest: () => false, method: () => 'GET', url: () => 'http://shop.test/api/price', resourceType: () => 'fetch' };
    const realm = globalThis as { __VA__?: { c?: (line: number, file: string) => unknown } };

    await contextFixture(recorder, async () => {
      await realm.__VA__?.c?.(10, SPEC);
      for (const listener of hearing) listener(price);
      await realm.__VA__?.c?.(11, SPEC);
    });

    expect(said).toEqual(['line 10', 'sent GET /api/price', 'still out GET /api/price', 'line 11', 'still out GET /api/price']);
  });

  it('warns of a client without context instrumentation on the console, not as a line the first test printed', async () => {
    // A fresh module: the warning is printed once per process, to whichever test sets up first.
    vi.resetModules();
    const { varianceDocumentFixtures: fresh } = await import('./documents.js');
    const [documents] = fresh.varianceDocuments as unknown as [DocumentsFixture];
    const said: string[] = [];
    const recorder = { ...recorderCarrying(1), say: (_owner: string, _subject: unknown, note: string) => said.push(note) } as unknown as ExecutionRecorder;
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    let warned: number;
    try {
      await documents({ playwright: {}, varianceRecorder: recorder, varianceEvents: {} }, async () => {}, testInfo);
      warned = warn.mock.calls.length;
    } finally {
      warn.mockRestore();
    }

    expect({ said, warned }).toEqual({ said: [], warned: 1 });
  });
});
