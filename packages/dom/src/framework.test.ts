// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import type { Provenance } from '@variance-authority/core/format';
import { collect } from './collect.js';
import { frameworks, type FrameworkAdapter, type Mounting } from './framework.js';

const request = { subjectId: 'route:home' };

/** A framework that recognises the elements carrying its name, and says what it is told to when waited for. */
function framework(
  name: string,
  { present, refusal, pending = false }: { present: boolean; refusal?: string; pending?: boolean },
): FrameworkAdapter {
  return {
    mounted: async () => ({
      present,
      ...(refusal === undefined ? {} : { refusal }),
      diagnostics: [{ code: `${name}-mounted`, severity: 'warn', message: name }],
    }),
    settled: () => ({
      present,
      pending,
      final: !pending,
      refusal: (waitedMs) => (pending ? `${name} loads after ${Math.round(waitedMs)}ms` : `${name} finished`),
    }),
    readers: () => ({
      portalsOf: () => [...document.querySelectorAll(`[data-portal~="${name}"]`)],
      provenanceOf: (element) =>
        element.matches(`[data-by~="${name}"]`) ? ({ ownerChain: [name] } as unknown as Provenance) : undefined,
    }),
  };
}

beforeEach(() => {
  document.body.innerHTML = '';
});

/** Lets every promise already resolved be heard. The reading announces no such moment, so one task passes. */
const everyAnswerGiven = () => new Promise((resolve) => setTimeout(resolve));

describe('a page read with several frameworks', () => {
  it('names a node by the first framework that answers for it', () => {
    document.body.innerHTML = '<i data-by="b"></i><i data-by="a b"></i><i></i>';
    const { provenanceOf } = frameworks(framework('a', { present: true }), framework('b', { present: true })).readers({});

    expect([...document.querySelectorAll('i')].map((node) => provenanceOf?.(node)?.ownerChain)).toEqual([
      ['b'],
      ['a'],
      undefined,
    ]);
  });

  it('joins the portals of all of them, each once', () => {
    document.body.innerHTML = '<i data-portal="a"></i><i data-portal="a b"></i><i data-portal="b"></i>';
    const { portalsOf } = frameworks(framework('a', { present: true }), framework('b', { present: true })).readers({});

    expect(portalsOf?.(document.body)).toEqual([...document.querySelectorAll('i')]);
  });

  it('leaves out a reader none of them has', () => {
    const readers = frameworks(framework('a', { present: true }), framework('b', { present: true })).readers({});

    expect(Object.keys(readers).sort()).toEqual(['portalsOf', 'provenanceOf']);
  });

  it('is mounted when every framework on the page is, and keeps what each of them said', async () => {
    let commit!: (mounting: Mounting) => void;
    const late: FrameworkAdapter = {
      ...framework('b', { present: true }),
      mounted: () => new Promise((resolve) => (commit = resolve)),
    };
    const waiting = frameworks(framework('a', { present: true }), late).mounted(document.body, request);
    commit({ present: true, refusal: 'b mounts', diagnostics: [{ code: 'b-mounted', severity: 'warn', message: 'b' }] });
    const mounting = await waiting;

    expect(mounting.refusal).toBe('b mounts');
    expect(mounting.diagnostics.map(({ code }) => code)).toEqual(['a-mounted', 'b-mounted']);
  });

  it('stops waiting for a script that could bring one framework once another has mounted the page', async () => {
    const asked: string[] = [];
    const absentUntilNothingArrives: FrameworkAdapter = {
      ...framework('b', { present: false }),
      mounted: async (_root, { outstanding }) => {
        while ((await outstanding?.('script')) === true) continue;
        return { present: false, diagnostics: [] };
      },
    };
    const never = (of: string) => new Promise<boolean>(() => asked.push(of));
    const mounting = await frameworks(framework('a', { present: true }), absentUntilNothingArrives)
      .mounted(document.body, { ...request, outstanding: never });

    expect(asked).toEqual(['script']);
    expect(mounting.diagnostics.map(({ code }) => code)).toEqual(['a-mounted']);
  });

  it('waits for a framework that is on the page and still mounting, though another has mounted', async () => {
    let arrive!: (more: boolean) => void;
    const mountingStill: FrameworkAdapter = {
      ...framework('b', { present: true }),
      mounted: async (_root, { outstanding }) => {
        const more = await outstanding?.('any');
        return { present: true, ...(more === true ? {} : { refusal: 'b never mounted' }), diagnostics: [] };
      },
    };
    const waiting = frameworks(framework('a', { present: true }), mountingStill)
      .mounted(document.body, { ...request, outstanding: () => new Promise((resolve) => (arrive = resolve)) });
    await everyAnswerGiven();
    arrive(true);

    expect((await waiting).refusal).toBeUndefined();
  });

  it.each([
    { when: 'from the start', renders: 0 },
    { when: 'while it was waited for', renders: 1 },
  ])('waits for the script a framework on the page still loads, when it rendered $when', async ({ renders }) => {
    const heard = { asked: 0, arrived: false };
    let arrive!: () => void;
    let commit!: () => void;
    const loadingRoute: FrameworkAdapter = {
      ...framework('b', { present: true }),
      settled: () => ({ present: heard.asked >= renders, pending: false, final: true, refusal: () => '' }),
      mounted: async (_root, { outstanding }) => {
        while ((await outstanding?.('script')) === true) continue;
        return { present: true, ...(heard.arrived ? {} : { refusal: 'b is without its route' }), diagnostics: [] };
      },
    };
    const mountedLater: FrameworkAdapter = {
      ...framework('a', { present: true }),
      mounted: () => new Promise((resolve) => (commit = () => resolve({ present: true, diagnostics: [] }))),
    };
    const outstanding = async () => {
      heard.asked += 1;
      if (heard.arrived) return false;
      await new Promise<void>((resolve) => (arrive = resolve));
      return (heard.arrived = true);
    };
    const waiting = frameworks(mountedLater, loadingRoute).mounted(document.body, { ...request, outstanding });
    commit();
    await everyAnswerGiven();
    arrive();

    expect((await waiting).refusal).toBeUndefined();
  });

  it('is mounted without a word from a framework that is not on the page', async () => {
    const read = frameworks(framework('a', { present: false, refusal: 'no a here' }), framework('b', { present: true }));
    const mounting = await read.mounted(document.body, request);

    expect(mounting.refusal).toBeUndefined();
    expect(mounting.diagnostics.map(({ code }) => code)).toEqual(['b-mounted']);
  });

  it.each([
    { a: { present: true }, b: { present: true, pending: true }, content: 'b loads after 0ms', loading: undefined },
    { a: { present: true }, b: { present: true }, content: undefined, loading: 'a finished' },
    { a: { present: false, pending: true }, b: { present: true }, content: undefined, loading: 'b finished' },
  ])('is loading while any framework on it is, and refused when that is not what was asked for: %o', async (page) => {
    const read = frameworks(framework('a', page.a), framework('b', page.b));

    const now = { ...request, timeoutMs: 0 };

    expect((await read.settled(document.body, now)).refusal).toBe(page.content);
    expect((await read.settled(document.body, { ...now, loading: true })).refusal).toBe(page.loading);
  });
});

/** A framework that is loading over the given stretches, in milliseconds from now, and counts how often it is read. */
function loadingOver(name: string, ...stretches: readonly (readonly [from: number, to: number])[]) {
  const started = performance.now();
  const read = { times: 0 };
  const adapter: FrameworkAdapter = {
    ...framework(name, { present: true }),
    settled: () => {
      read.times += 1;
      const at = performance.now() - started;
      const pending = stretches.some(([from, to]) => at >= from && at < to);
      return {
        present: true,
        pending,
        final: stretches.length === 0,
        refusal: (waitedMs) => (pending ? `${name} loads after ${waitedMs >= 200 ? 'the limit' : waitedMs}` : `${name} finished`),
      };
    },
  };
  return { adapter, read };
}

describe('a page whose frameworks load in turn', () => {
  it('is refused when one starts to load again while the other is waited for, and says how long the page was waited for', async () => {
    const read = frameworks(loadingOver('a', [40, Infinity]).adapter, loadingOver('b', [0, 80]).adapter);

    expect(await read.settled(document.body, { ...request, timeoutMs: 200 })).toEqual({
      present: true,
      refusal: 'a loads after the limit',
    });
  });

  it('is recorded when that content arrives within the same limit', async () => {
    const started = performance.now();
    const read = frameworks(loadingOver('a', [40, 160]).adapter, loadingOver('b', [0, 80]).adapter);

    expect(await read.settled(document.body, { ...request, timeoutMs: 2000 })).toEqual({ present: true });
    expect(performance.now() - started).toBeGreaterThanOrEqual(160);
  });

  it('is recorded as its loading state when that was declared', async () => {
    const read = frameworks(loadingOver('a').adapter, loadingOver('b', [0, Infinity]).adapter);

    expect(await read.settled(document.body, { ...request, timeoutMs: 0, loading: true })).toEqual({ present: true });
  });

  it('is read once when nothing on it can load, whatever a framework that is not on it says', async () => {
    const { adapter, read } = loadingOver('a');
    await frameworks(adapter, framework('b', { present: false, pending: true })).settled(document.body, request);

    expect(read.times).toBe(1);
  });
});

describe('a page read with one framework', () => {
  it.each([
    { present: true },
    { present: true, refusal: 'a mounts' },
    { present: false },
    { present: false, refusal: 'no a here' },
  ])('hears exactly what the framework said of its mount: %o', async (arrival) => {
    const only = framework('a', arrival);

    expect(await frameworks(only).mounted(document.body, request)).toEqual(await only.mounted(document.body, request));
  });
});

describe('a page no framework recognises', () => {
  const read = frameworks(framework('a', { present: false }), framework('b', { present: false }));

  it('is reported once', async () => {
    expect((await read.mounted(document.body, request)).diagnostics.map(({ code }) => code)).toEqual(['a-mounted']);
    expect(await read.settled(document.body, request)).toEqual({ present: false });
  });

  it('is read in full, with no component named', () => {
    document.body.innerHTML = '<main><h1>Prices</h1><p>From 5</p></main>';
    const options = {
      subject: { id: 'route:home', kind: 'route' as const },
      viewport: { width: 1024, height: 768, deviceScaleFactor: 1, colorScheme: 'light' as const },
      engine: 'jsdom@test',
      fonts: [],
    };
    const { provenanceOf: _, ...unowned } = read.readers({});

    const capture = collect(document.body, { ...options, ...read.readers({}) });
    expect(JSON.stringify(capture.root)).toContain('Prices');
    expect(JSON.stringify(capture.root)).toContain('From 5');
    expect(capture).toEqual(
      collect(document.body, { ...options, ...unowned }),
    );
  });
});
