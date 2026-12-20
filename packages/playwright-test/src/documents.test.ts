import type { BrowserContext, Frame, Page, TestInfo } from '@playwright/test';
import { claimPageSource } from '@variance-authority/sense/journal';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ExecutionRecorder } from './execution-recorder.js';
import { varianceDocumentFixtures } from './documents.js';

type ContextFixture = (
  args: { readonly context: BrowserContext; readonly varianceDocuments: void },
  use: (context: BrowserContext) => Promise<void>,
  testInfo: TestInfo,
) => Promise<void>;
type DocumentsFixture = (
  args: { readonly playwright: object; readonly varianceRecorder: ExecutionRecorder | undefined },
  use: () => Promise<void>,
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
    owner: () => 'tests/shop.spec.ts',
    follow: () => () => {},
    note: () => new Promise<number>(() => {}),
    mark: (_owner: string, complete: boolean) => marked.push(complete),
  } as unknown as ExecutionRecorder & { readonly marked: boolean[] };
}

/** A recorder whose drains each say they carried `carried` replaced documents, telling stories. */
function recorderCarrying(carried: number): ExecutionRecorder & { readonly marked: boolean[]; readonly lost: string[] } {
  const marked: boolean[] = [];
  const lost: string[] = [];
  return {
    marked,
    lost,
    owner: () => 'tests/shop.spec.ts',
    follow: () => () => {},
    note: async () => carried,
    mark: (_owner: string, complete: boolean) => marked.push(complete),
    lose: (_owner: string, subject: { id: string }) => lost.push(subject.id),
  } as unknown as ExecutionRecorder & { readonly marked: boolean[]; readonly lost: string[] };
}

const testInfo = { file: SPEC, titlePath: ['shop.spec.ts', 'buys'], project: { name: '' }, testId: 't1' } as unknown as TestInfo;

/**
 * The `context` fixture with `use`, inside the automatic `varianceDocuments` it
 * asks for, over a client that tells nothing of the contexts it makes.
 */
function contextFixture(recorder: ExecutionRecorder, use: (context: BrowserContext) => Promise<void>, navigations = 0): Promise<void> {
  const [documents] = varianceDocumentFixtures.varianceDocuments as unknown as [DocumentsFixture];
  const context = varianceDocumentFixtures.context as unknown as ContextFixture;
  return documents(
    { playwright: {}, varianceRecorder: recorder },
    () => context({ context: contextOfOneFrame(navigations), varianceDocuments: undefined }, use, testInfo),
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
      await documents({ playwright: {}, varianceRecorder: recorder }, async () => {}, testInfo);
      warned = warn.mock.calls.length;
    } finally {
      warn.mockRestore();
    }

    expect({ said, warned }).toEqual({ said: [], warned: 1 });
  });
});
