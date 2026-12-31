import type { Diagnostic, Holding, Provenance, Wiring } from '@variance-authority/core/format';
import { awaitSuspense, suspenseRefusal } from './arrival.js';
import type { CommitTap } from './commits.js';
import type { DeclarationSink } from './declared.js';
import { holdingOf } from './holding.js';
import { awaitHydration } from './hydration.js';
import type { AwaitedArrival, HydrationSettlement } from './hydration.js';
import { portalContentOf } from './portal.js';
import { digestPass } from './props.js';
import { provenanceOf } from './resolve.js';
import { wiringOf } from './wiring.js';

/** What the page agent holds that React is read with. */
export interface ReactAdapterOptions {
  /** React's commit stream, tapped before the page's scripts ran. See `HydrationWaitOptions.tap`. */
  readonly tap?: CommitTap;
  /** Where the components met while reading are registered. */
  readonly declared?: DeclarationSink;
}

/** `Mounting` in `@variance-authority/dom`. */
export interface ReactMounting {
  readonly present: boolean;
  readonly refusal?: string;
  readonly diagnostics: readonly Diagnostic[];
}

/** `Settling` in `@variance-authority/dom`. */
export interface ReactSettling {
  readonly present: boolean;
  readonly pending: boolean;
  readonly refusal: string;
}

/** `FrameworkReaders` in `@variance-authority/dom`. */
export interface ReactReaders {
  readonly portalsOf: (root: Element) => readonly Element[];
  readonly provenanceOf: (element: Element) => Provenance | undefined;
  readonly wiringOf?: (element: Element) => Wiring | undefined;
  readonly holdingOf?: (element: Element) => Holding | undefined;
}

/**
 * React as the `FrameworkAdapter` a page agent takes from `@variance-authority/dom`.
 *
 * The shape is declared here rather than imported, so that reading React does
 * not pull extraction in. The agent that joins the two is where they are checked
 * against each other.
 */
export function reactAdapter({ tap, declared }: ReactAdapterOptions = {}) {
  return {
    mounted: async (
      root: Element,
      request: {
        readonly subjectId: string;
        readonly outstanding?: (of: AwaitedArrival) => Promise<boolean>;
      },
    ): Promise<ReactMounting> => {
      const settlement = await awaitHydration(root, {
        ...(tap === undefined ? {} : { tap }),
        ...(request.outstanding === undefined ? {} : { outstanding: request.outstanding }),
      });
      const refusal = hydrationRefusal(settlement, request.subjectId);
      return {
        present: settlement.state !== 'unrooted',
        ...(refusal === undefined ? {} : { refusal }),
        diagnostics: hydrationNotes(settlement, request.subjectId),
      };
    },

    settled: async (
      root: Element,
      request: { readonly subjectId: string; readonly timeoutMs?: number },
    ): Promise<ReactSettling> => {
      const settlement = await awaitSuspense(
        root,
        request.timeoutMs === undefined ? {} : { timeoutMs: request.timeoutMs },
      );
      const pending = settlement.outcome === 'pending';
      return {
        present: settlement.outcome !== 'unobserved',
        pending,
        // Worded against the opposite declaration, which is always refused.
        refusal: suspenseRefusal(settlement, { subjectId: request.subjectId, declaredLoading: !pending })!,
      };
    },

    readers: (request: { readonly wiring?: boolean; readonly holdings?: boolean }): ReactReaders => {
      // One memo for one collection: `provenanceOf` walks the owner chain of
      // every node, so without it each boundary's props are digested once per
      // descendant. See `DigestPass`.
      const pass = digestPass();
      return {
        portalsOf: portalContentOf,
        provenanceOf: (element) => provenanceOf(element, declared, pass),
        ...(request.wiring === false ? {} : { wiringOf }),
        ...(request.holdings === true ? { holdingOf } : {}),
      };
    },
  };
}

/**
 * Why a route React had not finished hydrating must not be recorded, or
 * `undefined` when it had.
 *
 * Refused, not collected, for the reason ADR-0037 refuses a Suspense fallback.
 * The server's markup is not the page a visitor ends on: an effect that runs
 * after hydration — a mounted flag, a theme read from storage, a layout
 * measured on the client — paints a different image, and a baseline taken
 * before it flips with the speed of the machine. The components are missing
 * too, since nothing is read off a render React has not committed.
 */
function hydrationRefusal(settlement: HydrationSettlement, subjectId: string): string | undefined {
  if (settlement.state !== 'hydrating') return undefined;
  return (
    `\`${subjectId}\` stopped hydrating with ${settlement.pending} of ${settlement.roots} React ` +
    'root(s) uncommitted: React had no work it could do, and nothing the page requested was ' +
    'still arriving to give it some. A root holds like that on a promise the wire does not ' +
    'settle — one settled by a timer, one whose request failed, one never settled — read ' +
    'outside any <Suspense>. An effect that runs after hydration can paint a different image, ' +
    'so the server\'s markup is not recorded in its place. Find the promise the first ' +
    'render holds on.'
  );
}

/**
 * What hydration says about a route that was read: why it names no component,
 * and whether React changed the markup after the hydration commit.
 *
 * Collected rather than refused: no React is a page this run can compare, and
 * a static page or a client that never started is a page somebody may mean to
 * test. What must not happen is the absence passing unsaid, because without
 * this line a route with no React reads the same as a node no component wrote.
 *
 * A change is a warning for the same reason. The reading is of the page the
 * visitor ends on, so the image is right; the route still shows the visitor
 * the server's page first and then another one, which no image of either says.
 */
function hydrationNotes(settlement: HydrationSettlement, subjectId: string): Diagnostic[] {
  const notes: Diagnostic[] = [];
  if (settlement.state === 'unrooted') {
    notes.push({
      severity: 'warn',
      code: 'react-root-absent',
      message:
        settlement.loaded === false
          ? `React had not loaded on ${subjectId} once nothing the page requested was still ` +
            'arriving, so its components were not read. Set `wiring: false` when React does not ' +
            'render these routes.'
          : `No React root was found on, above or under ${subjectId}, and nothing the page ` +
            'requested was still arriving, so its components were not read. Either React does ' +
            'not render this route, or its client creates a root on something other than a ' +
            'response: a timer, an effect, an interaction. Set `wiring: false` when React does not render ' +
            'these routes.',
    });
  }
  const changed = settlement.changed;
  if (changed !== undefined) {
    const by = changed.components === undefined ? '' : ` ${changed.components.join(', ')} committed after hydrating.`;
    notes.push({
      severity: 'warn',
      code: 'hydration-changed-markup',
      message:
        `Hydration changed the markup of ${subjectId}: the hydration commit left \`${changed.before}\` and the ` +
        `client then left \`${changed.after}\`.${by} The reading is of the page after hydration; a ` +
        'visitor sees the server\'s page first. Render the same markup on the server, or move ' +
        'the difference into a client-only component.',
    });
  }
  return notes;
}
