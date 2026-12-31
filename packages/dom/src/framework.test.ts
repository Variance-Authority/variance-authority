// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import type { Provenance } from '@variance-authority/core/format';
import { collect } from './collect.js';
import { frameworks, type Arrival, type FrameworkAdapter, type Mounting } from './framework.js';

const request = { subjectId: 'route:home' };

/** A framework that recognises the elements carrying its name, and says what it is told to when waited for. */
function framework(name: string, arrival: Arrival): FrameworkAdapter {
  return {
    mounted: async () => ({ ...arrival, diagnostics: [{ code: `${name}-mounted`, severity: 'warn', message: name }] }),
    settled: async () => arrival,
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

  it('is mounted without a word from a framework that is not on the page', async () => {
    const read = frameworks(framework('a', { present: false, refusal: 'no a here' }), framework('b', { present: true }));
    const mounting = await read.mounted(document.body, request);

    expect(mounting.refusal).toBeUndefined();
    expect(mounting.diagnostics.map(({ code }) => code)).toEqual(['b-mounted']);
  });

  it('refuses while any framework on the page is still loading', async () => {
    const read = frameworks(framework('a', { present: true }), framework('b', { present: true, refusal: 'b loads' }));

    expect(await read.settled(document.body, request)).toEqual({ present: true, refusal: 'b loads' });
  });

  it('does not hear a refusal from a framework that is not on the page', async () => {
    const read = frameworks(framework('a', { present: false, refusal: 'no a here' }), framework('b', { present: true }));

    expect(await read.settled(document.body, request)).toEqual({ present: true });
  });

  it('accepts a declared loading state when one framework is loading and another is done', async () => {
    const done = framework('a', { present: true, refusal: 'a finished' });
    const loading = framework('b', { present: true });

    expect(await frameworks(done, loading).settled(document.body, { ...request, loading: true })).toEqual({
      present: true,
    });
    expect(await frameworks(done, done).settled(document.body, { ...request, loading: true })).toEqual({
      present: true,
      refusal: 'a finished',
    });
  });
});

describe('a page read with one framework', () => {
  it.each<Arrival>([
    { present: true },
    { present: true, refusal: 'a loads' },
    { present: false },
    { present: false, refusal: 'no a here' },
  ])('hears exactly what the framework said: %o', async (arrival) => {
    const only = framework('a', arrival);

    for (const loading of [false, true]) {
      const asked = { ...request, loading };
      expect(await frameworks(only).mounted(document.body, asked)).toEqual(await only.mounted(document.body, asked));
      expect(await frameworks(only).settled(document.body, asked)).toEqual(arrival);
    }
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
