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
 * Everything a page agent asks of the framework that rendered its subject.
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
  if (rest.length === 0) return first;
  const adapters = [first, ...rest];

  return {
    mounted: async (root, request) => {
      const arrivals = await Promise.all(adapters.map((adapter) => adapter.mounted(root, request)));
      const present = arrivals.filter((arrival) => arrival.present);
      // No framework here: one of them says so, rather than each in turn.
      if (present.length === 0) return arrivals[0]!;
      const refusal = present.find((arrival) => arrival.refusal !== undefined)?.refusal;
      return {
        present: true,
        ...(refusal === undefined ? {} : { refusal }),
        diagnostics: present.flatMap((arrival) => arrival.diagnostics),
      };
    },

    settled: async (root, request) => {
      const arrivals = await Promise.all(adapters.map((adapter) => adapter.settled(root, request)));
      const present = arrivals.filter((arrival) => arrival.present);
      // No framework here: one of them says so, rather than each in turn.
      if (present.length === 0) return arrivals[0]!;
      // A declared loading state holds when any framework is still loading.
      const refused = present.filter((arrival) => arrival.refusal !== undefined);
      const stands = request.loading === true ? refused.length === present.length : refused.length > 0;
      return {
        present: true,
        ...(stands ? { refusal: refused[0]!.refusal! } : {}),
      };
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

function firstOf<T>(reads: readonly ((element: Element) => T | undefined)[]): (element: Element) => T | undefined {
  return (element) => {
    for (const read of reads) {
      const answer = read(element);
      if (answer !== undefined) return answer;
    }
    return undefined;
  };
}
