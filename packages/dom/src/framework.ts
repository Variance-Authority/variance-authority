import { arrivalRefusal, awaitArrival, type ArrivalReading, type Diagnostic } from '@variance-authority/core/format';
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
  /**
   * Whether anything of a kind the page requested is still arriving, after
   * waiting for some of it. A framework not on the page yet asks for `script`,
   * which alone could bring it.
   */
  readonly outstanding?: (of: 'any' | 'script') => Promise<boolean>;
}

/** What a framework finds in one look at the content it loads. */
export interface Settling extends ArrivalReading {
  readonly present: boolean;
  /**
   * Why the subject must not be recorded as the other of the two: finished when
   * it is pending, loading when it is not. Told how long the page was waited for.
   */
  readonly refusal: (waitedMs: number) => string;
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
  /** Look once at the content it is loading. It never waits: `frameworks` does, for the whole page. */
  readonly settled: (root: Element, request: { readonly subjectId: string }) => Settling;
  /** The readers of one collection. Asked for once each, so an adapter may keep a memo in them. */
  readonly readers: (request: ReaderRequest) => FrameworkReaders;
}

/** The frameworks a page agent carries, read as one. */
export interface Frameworks extends Omit<FrameworkAdapter, 'settled'> {
  /** Wait until the content has arrived, and refuse a subject found in the other state than its declaration says. */
  readonly settled: (
    root: Element,
    /** `loading` declares that the subject is its loading state. */
    request: { readonly subjectId: string; readonly timeoutMs?: number; readonly loading?: boolean },
  ) => Promise<Arrival>;
}

/**
 * Several frameworks as one.
 *
 * A node is named by the first adapter that answers for it, and portals are
 * joined. Every framework is waited for, since one page can hold several; only
 * those found on it are heard, or the first when none is. The page is loading
 * while any of them is, and each look at it asks them all, so no answer is older
 * than another. An adapter must therefore answer that it is not present once
 * nothing the page requested is still arriving, and one that is not on the page
 * is told so as soon as another has mounted the subject.
 */
export function frameworks(first: FrameworkAdapter, ...rest: readonly FrameworkAdapter[]): Frameworks {
  const adapters = [first, ...rest];

  return {
    mounted: async (root, request) => {
      const heard = onPage(await mountedTogether(adapters, root, request));
      const refused = heard.find(({ refusal }) => refusal !== undefined);
      return { ...(refused ?? heard[0]), diagnostics: heard.flatMap(({ diagnostics }) => diagnostics) };
    },

    settled: async (root, { subjectId, timeoutMs, loading = false }) => {
      const { heard, waitedMs } = await awaitArrival(
        () => {
          const heard = onPage(adapters.map((adapter) => adapter.settled(root, { subjectId })));
          return {
            heard,
            pending: heard.some(({ pending }) => pending),
            final: heard.every(({ final }) => final),
          };
        },
        {
          ...(timeoutMs === undefined ? {} : { timeoutMs }),
          now: () => performance.now(),
          // No framework announces that its content has arrived, so the page is read again after a frame.
          sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
        },
      );
      const { present, pending, refusal: reason } = heard.find((settling) => settling.pending) ?? heard[0];
      const refusal = arrivalRefusal(pending, loading, reason(waitedMs));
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
 * What each framework found of its mount.
 *
 * A framework that is not on the page asks whether a script is arriving that
 * could bring it. Once another has mounted the subject the answer is no: a
 * script that never comes would otherwise hold a page that is ready. One that is
 * on the page asks the same of its own route, and is always answered. Which of
 * the two it is, only the framework says, and it can change while the script arrives.
 */
async function mountedTogether(
  adapters: readonly FrameworkAdapter[],
  root: Element,
  { outstanding, ...request }: MountRequest,
): Promise<readonly Mounting[]> {
  let found!: () => void;
  const mounted = new Promise<false>((resolve) => (found = () => resolve(false)));
  const told = (adapter: FrameworkAdapter): MountRequest => {
    if (outstanding === undefined) return request;
    return {
      ...request,
      outstanding: async (of) => {
        const arriving = outstanding(of);
        if (of === 'any') return arriving;
        const first = await Promise.race([mounted, arriving]);
        return adapter.settled(root, request).present ? arriving : first;
      },
    };
  };
  return Promise.all(
    adapters.map(async (adapter) => {
      const mounting = await adapter.mounted(root, told(adapter));
      if (mounting.present) found();
      return mounting;
    }),
  );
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
