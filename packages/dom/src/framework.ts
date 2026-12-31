import { arrivalRefusal, DEFAULT_ARRIVAL_TIMEOUT_MS, type Diagnostic } from '@variance-authority/core/format';
import type { CollectOptions } from './collect.js';

/** What a framework says about its nodes, in the shape `collect` takes. */
export type FrameworkReaders = Pick<CollectOptions, 'portalsOf' | 'provenanceOf' | 'wiringOf' | 'holdingOf'>;

/** Which optional bands one collection reads. */
export interface ReaderRequest {
  /** Absent means on. */
  readonly wiring?: boolean;
  /** Absent means off, because a holding moves `structureHash`. */
  readonly holdings?: boolean;
}

/** Whether the subject may be recorded, once its framework was waited for. */
export interface Arrival {
  /** Whether the framework renders the subject at all. */
  readonly present: boolean;
  /** Why the subject must not be recorded, in the framework's own terms. */
  readonly refusal?: string;
}

/** What a framework found when its mount was waited for. */
export interface Mounting extends Arrival {
  /** What the reading is recorded with, such as why no component is named. */
  readonly diagnostics: readonly Diagnostic[];
}

/** What a framework is told when its mount is waited for. */
export interface MountRequest {
  readonly subjectId: string;
  /** Whether anything of a kind the page requested is still arriving, after waiting for some of it. */
  readonly outstanding?: (of: 'any' | 'script') => Promise<boolean>;
}

/** What a framework is told when its content is waited for. */
export interface SettleRequest {
  readonly subjectId: string;
  readonly timeoutMs?: number;
}

/** What a framework found when its content was waited for. */
export interface Settling {
  readonly present: boolean;
  /** Whether content is still arriving. */
  readonly pending: boolean;
  /** Why the subject must not be recorded as the other of the two: finished when it is pending, loading when it is not. */
  readonly refusal: string;
}

/**
 * The waits, refusals and readers a page agent takes from the framework that
 * rendered its subject.
 *
 * An adapter only names the cause. The document, its styles and its pixels are
 * read whether or not one recognises the page.
 */
export interface FrameworkAdapter {
  /** Wait until the framework has committed the subject. */
  readonly mounted: (root: Element, request: MountRequest) => Promise<Mounting>;
  /** Wait until the content it is loading has arrived. */
  readonly settled: (root: Element, request: SettleRequest) => Promise<Settling>;
  /** The readers of one collection. Asked for once each, so an adapter may keep a memo in them. */
  readonly readers: (request: ReaderRequest) => FrameworkReaders;
}

/** The frameworks a page agent carries, read as one. */
export interface Frameworks extends Omit<FrameworkAdapter, 'settled'> {
  /** Wait until the content has arrived, and refuse a subject found in the other state than its declaration says. */
  readonly settled: (
    root: Element,
    /** `loading` declares that the subject is its loading state. */
    request: SettleRequest & { readonly loading?: boolean },
  ) => Promise<Arrival>;
}

/**
 * Several frameworks as one.
 *
 * A node is named by the first adapter that answers for it, and portals are
 * joined. Every framework is waited for, since one page can hold several; only
 * those found on it are heard, or the first when none is. The page is loading
 * while any of them is. An adapter must therefore answer that it is not
 * present once nothing the page requested is still arriving.
 */
export function frameworks(first: FrameworkAdapter, ...rest: readonly FrameworkAdapter[]): Frameworks {
  const adapters = [first, ...rest];

  return {
    mounted: async (root, request) => {
      const heard = onPage(await Promise.all(adapters.map((adapter) => adapter.mounted(root, request))));
      const refused = heard.find(({ refusal }) => refusal !== undefined);
      return { ...(refused ?? heard[0]), diagnostics: heard.flatMap(({ diagnostics }) => diagnostics) };
    },

    settled: async (root, { loading = false, ...request }) => {
      const heard = await settledTogether(adapters, root, request);
      const { present, pending, refusal: reason } = heard.find((settling) => settling.pending) ?? heard[0];
      const refusal = arrivalRefusal(pending, loading, reason);
      return { present, ...(refusal === undefined ? {} : { refusal }) };
    },

    readers: (request) => {
      const readers = adapters.map((adapter) => adapter.readers(request));
      const portals = readers.flatMap(({ portalsOf }) => portalsOf ?? []);
      const provenance = readers.flatMap(({ provenanceOf }) => provenanceOf ?? []);
      const wiring = readers.flatMap(({ wiringOf }) => wiringOf ?? []);
      const holding = readers.flatMap(({ holdingOf }) => holdingOf ?? []);
      return {
        // Left out when no adapter reads portals, which `collect` reports.
        ...(portals.length > 0
          ? { portalsOf: (root: Element) => [...new Set(portals.flatMap((read) => [...read(root)]))] }
          : {}),
        ...(provenance.length > 0 ? { provenanceOf: firstOf(provenance) } : {}),
        ...(wiring.length > 0 ? { wiringOf: firstOf(wiring) } : {}),
        ...(holding.length > 0 ? { holdingOf: firstOf(holding) } : {}),
      };
    },
  };
}

/**
 * What each framework on the page found, all of it read at one moment.
 *
 * Each is waited for by itself, so one that finished early can be loading again
 * by the time the last one finishes. All of them are therefore asked once more
 * without a wait, and waited for again while the limit allows. A page with one
 * framework is asked once.
 */
async function settledTogether(
  adapters: readonly FrameworkAdapter[],
  root: Element,
  request: SettleRequest,
): Promise<readonly [Settling, ...Settling[]]> {
  const ends = performance.now() + (request.timeoutMs ?? DEFAULT_ARRIVAL_TIMEOUT_MS);
  const ask = async (timed: SettleRequest) =>
    onPage(await Promise.all(adapters.map((adapter) => adapter.settled(root, timed))));

  let heard = await ask(request);
  while (heard.length > 1 && !heard.some(({ pending }) => pending)) {
    heard = await ask({ ...request, timeoutMs: 0 });
    const left = ends - performance.now();
    if (left <= 0 || !heard.some(({ pending }) => pending)) break;
    heard = await ask({ ...request, timeoutMs: left });
  }
  return heard;
}

/** Those whose framework is on the page, or the first when none is, so that an unrecognised page is reported once. */
function onPage<T extends { readonly present: boolean }>(found: readonly T[]): readonly [T, ...T[]] {
  const [first = found[0]!, ...others] = found.filter(({ present }) => present);
  return [first, ...others];
}

function firstOf<T>(reads: readonly ((element: Element) => T | undefined)[]): (element: Element) => T | undefined {
  return (element) => {
    for (const read of reads) {
      const answer = read(element);
      if (answer !== undefined) return answer;
    }
    return undefined;
  };
}
