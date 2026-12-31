import type { Diagnostic } from '@variance-authority/core/format';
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

/** What a framework found when it was waited for. */
export interface Arrival {
  /** Whether this framework renders the subject at all. */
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
  /** The subject is its loading state: pending content is read, and finished content is refused. */
  readonly loading?: boolean;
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
  readonly settled: (root: Element, request: SettleRequest) => Promise<Arrival>;
  /** The readers of one collection. Asked for once each, so an adapter may keep a memo in them. */
  readonly readers: (request: ReaderRequest) => FrameworkReaders;
}

/**
 * Several frameworks as one.
 *
 * A node is named by the first adapter that answers for it, and portals are
 * joined. Every framework is waited for, since one page can hold several; only
 * those found on it are heard. An adapter must therefore answer that it is not
 * present once nothing the page requested is still arriving.
 */
export function frameworks(first: FrameworkAdapter, ...rest: readonly FrameworkAdapter[]): FrameworkAdapter {
  const adapters = [first, ...rest];

  return {
    mounted: async (root, request) => {
      const { heard, said } = join(await Promise.all(adapters.map((adapter) => adapter.mounted(root, request))));
      return { ...said, diagnostics: heard.flatMap((mounting) => mounting.diagnostics) };
    },

    settled: async (root, request) =>
      join(await Promise.all(adapters.map((adapter) => adapter.settled(root, request))), request.loading).said,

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
 * Which frameworks are heard, and what they say together.
 *
 * On a page that holds none of them the first one speaks, rather than each in
 * turn. A declared loading state holds while any framework is still loading,
 * so there a refusal stands only when all of them refuse.
 */
function join<T extends Arrival>(arrivals: readonly T[], loading = false): { heard: readonly T[]; said: Arrival } {
  const present = arrivals.filter((arrival) => arrival.present);
  const heard = present.length > 0 ? present : arrivals.slice(0, 1);
  const refusals = heard.flatMap(({ refusal }) => refusal ?? []);
  const stands = refusals.length >= (loading ? heard.length : 1);
  return { heard, said: { present: present.length > 0, ...(stands ? { refusal: refusals[0]! } : {}) } };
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
