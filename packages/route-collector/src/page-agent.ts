import {
  acquireDocument,
  assetsFor,
  collect,
  stabilizeAsRequested,
  viewportOf,
} from '@variance-authority/dom';
import {
  awaitHydration,
  awaitSuspense,
  createDeclarationRegistry,
  holdingOf,
  portalContentOf,
  provenanceOf,
  digestPass,
  wiringOf,
} from '@variance-authority/react';
import type { AwaitedArrival, CommitTap, HydrationSettlement, SuspenseSettlement } from '@variance-authority/react';
import { stepClock } from '@variance-authority/core/format';
import type { PageRegion, RawCapture, RenderDocument, Step, Viewport } from '@variance-authority/core/format';

/**
 * The browser half for a route, which is the cheapest mount there is.
 *
 * The design's position was that mounting is the adopter's, because a project's
 * components need its bundle, its providers and its own idea of settled. A route
 * is the case where all three are already true before anything here runs: the
 * application served it, so it mounted itself. What is left is reading a subtree
 * that is on screen — and nothing here knows what a `Button` is.
 *
 * `acquire` returns both products of **one** read. Two would be two renders, and
 * any disagreement between the image and the names attached to it would be a
 * story about which of them was looking at what.
 */

/** What a reading asks of the agent. Its region is the one the driver opened the page in, for the environment key. */
export interface AcquireRequest extends PageRegion {
  readonly subjectId: string;
  readonly viewport: Viewport;
  readonly engine: string;
  readonly fonts?: readonly string[];

  /**
   * Content hashes for what the page was served, keyed by request URL.
   *
   * Observed by the driver and sent *in*, because only the driver saw the bytes
   * and only the page assembles the environment key. A URL is not an identity:
   * the same `url(...)` resolves to different bytes the day somebody re-exports
   * a logo, and without this the run compares the two as `unchanged`.
   */
  readonly assets?: Readonly<Record<string, string>>;

  /**
   * Subtrees this run excludes, as `(rule id, selector)` pairs (spec 0024).
   *
   * Carried into the page because a selector needs a document, and the document
   * is here. What comes back is a *mark* on the capture, never a deletion — the
   * counts downstream must be able to say that a difference was absorbed rather
   * than that it never happened.
   */
  readonly ignore?: readonly { readonly id: string; readonly select: string }[];
  /**
   * Stabilization tricks to hold the page still with, by id.
   *
   * Absent means `COLLECT_RECIPE` — the default is *on*, because a suite that
   * has to ask for determinism is a suite that discovers it needed it from a
   * red build. Ids rather than interventions because this value crosses a
   * `page.evaluate`, and a trick with a `settle` step is a closure that does
   * not survive the trip; the page holds the same registry and resolves them.
   */
  readonly stabilize?: readonly string[];

  /**
   * The driver tricks the driver applied to this page, by id.
   *
   * The page cannot emulate a media feature, fix its own clock or move the
   * pointer, so a trick that needs one of those holds only when the driver says
   * it did it. The rest are left out of the recorded recipe. Absent is none.
   */
  readonly driven?: readonly string[];

  /**
   * How long to wait for the subject's Suspense boundaries, in milliseconds.
   *
   * The wire is settled by the driver before this runs, which is a different
   * question: a request that has completed is not a component that has rendered,
   * and between the two sit a promise, a retry and a commit. `0` waits for
   * nothing and is what a subject deliberately captured mid-arrival sends.
   */
  readonly suspense?: { readonly timeoutMs?: number };

  /**
   * Read the framework wiring band. Absent means *on*.
   *
   * Absent-means-on rather than a plain boolean because the bundle's `capture`
   * entry builds its request from a `CaptureRequest`, which has no such field: a
   * band every run wants would otherwise go missing on the one surface that
   * cannot ask for it.
   */
  readonly wiring?: boolean;

  /**
   * The global a driver installed to say whether anything the page requested is
   * still arriving, and to wait for it when something is. Absent when the
   * driver watches nothing, and then a subject React cannot finish on its own
   * is read as it stands.
   *
   * Asked by the hydration wait, which precedes `suspense`: a boundary is
   * React's record of work in flight, and a document with no fiber in it yet
   * has no record of anything.
   */
  readonly arrival?: string;

  /**
   * Read held state as evidence. Absent means *off*, and that asymmetry is the
   * point rather than an oversight.
   *
   * A node carrying a holding suppresses the inert-wrapper collapse, so the same
   * page read with holdings and without hashes to two different structures. That
   * is a decision about both sides of a comparison at once, which is why nothing
   * here makes it by default.
   */
  readonly holdings?: boolean;

  /** Subject roots, tightest first. */
  readonly roots: readonly string[];
}

export interface Acquired {
  readonly document: RenderDocument;
  readonly capture: RawCapture;

  /**
   * Tricks actually applied before the subject was read, by id.
   *
   * Sent back rather than assumed, because what the driver asked for and what
   * the page could do are different lists: the recipe is filtered by the tier
   * the host can observe. A run that printed its *request* would be declaring
   * something that may not have happened, which is the failure contract 2 exists
   * to prevent — and this is the one alteration the tool makes to somebody
   * else's page.
   */
  readonly stabilization: readonly string[];

  /**
   * Whether the subject had finished arriving, and what was still waiting.
   *
   * Reported rather than acted on here, for the reason every other judgement
   * leaves this file: the page can see the boundary and only the run knows
   * whether this subject is one somebody declared a loading capture. What comes
   * back is the reading; `suspenseRefusal` on the driver turns it into a verdict.
   */
  readonly suspense: SuspenseSettlement;

  /**
   * Whether React had committed into the document by the time it was read.
   *
   * Absent when the run turned `wiring` off, which is the run saying it never
   * expected a fiber. Reported rather than acted on here, like `suspense`: the
   * driver refuses a page still `hydrating`, and turns `unrooted` — a page no
   * React root was found on — into a diagnostic, so the reader of a report with
   * no `file:line` on it can tell why instead of inferring a production build.
   */
  readonly hydration?: HydrationSettlement;

  /**
   * How long each step in the page took, in the order they ran: the hydration
   * and Suspense waits, each stabilization wait by id, `frames`, and `read`.
   * Absent from an agent older than this field.
   */
  readonly steps?: readonly Step[];
}

/**
 * The answer for a page that holds none of the request's roots.
 *
 * Returned and not thrown: it is a fact about the page, and a thrown error
 * reaches the driver as text it cannot tell from a fault in this bundle.
 */
export interface Rootless {
  readonly rootless: true;
}

/**
 * The subject's root, never the whole page.
 *
 * A route's document holds a header, a nav and a footer that are not the subject,
 * and comparing all of it means every page moves when the nav does. Bounding the
 * subtree is also what makes pruning affordable — 1010 rules parsed, 1 reached
 * the normalizer, and that ratio is a property of a *bounded* subject. `body` is
 * accepted and is the caller saying the page is the subject.
 */
function rootOf(selectors: readonly string[]): Element | undefined {
  for (const selector of selectors) {
    const found = window.document.querySelector(selector);
    if (found !== null) return found;
  }
  return undefined;
}

/**
 * The hydration wait's question to the driver: is anything still arriving.
 *
 * An arrival is not yet a page that has run what arrived: the response is in,
 * and the promise it settles, the ping and the render it schedules are tasks
 * still queued. So the answer is given once the page has gone idle, and the
 * question is asked once it has, so that a request a task was about to send
 * has been sent.
 */
function outstandingFor(arrival: string | undefined): { outstanding?: (of: AwaitedArrival) => Promise<boolean> } {
  const ask = arrival === undefined ? undefined : (globalThis as unknown as Record<string, unknown>)[arrival];
  if (typeof ask !== 'function') return {};
  return {
    outstanding: async (of) => {
      await idle();
      if (!(await (ask as (of: AwaitedArrival) => Promise<boolean>)(of))) return false;
      await idle();
      return true;
    },
  };
}

/**
 * Resolve when the page has no task left to run. WebKit has no idle callback,
 * and there it is the next task instead: everything queued before it has run,
 * which is the part of idle the wait needs.
 *
 * Chromium on Linux can leave a loaded page without an idle period for good.
 * `timeout` does not end the wait: it puts the question to a background task,
 * which runs once no other task is queued, and so not while the page is at work.
 */
function idle(): Promise<void> {
  return new Promise((resolve) => {
    const { requestIdleCallback, scheduler } = globalThis as typeof globalThis & {
      scheduler?: { postTask?(task: () => void, options: { priority: 'background' }): Promise<void> };
    };
    if (typeof requestIdleCallback !== 'function') setTimeout(resolve, 0);
    else if (typeof scheduler?.postTask !== 'function') requestIdleCallback(() => resolve());
    else {
      requestIdleCallback(
        ({ didTimeout }) => (didTimeout ? void scheduler.postTask?.(resolve, { priority: 'background' }) : resolve()),
        { timeout: 500 },
      );
    }
  });
}

/** One reading of the subject, as the JSON of an {@link Acquired} or a {@link Rootless}. */
export async function acquire(tap: CommitTap, request: AcquireRequest): Promise<string> {
  const root = rootOf(request.roots);
  if (root === undefined) return JSON.stringify({ rootless: true } satisfies Rootless);
  const steps = stepClock(() => performance.now());

  // Before the Suspense read, because a document React has not committed into
  // holds no boundary to read: `awaitSuspense` would answer `unobserved` — the
  // word it reserves for a page with no React in it — and the capture would go
  // on to attribute nothing, silently and correctly-looking. See
  // `awaitHydration` for why a settled wire is not a hydration barrier, and for
  // why the subject this lands on is the second one rather than the first.
  //
  // Run only when `wiring` is on, which is this run saying it expects a React
  // tree to read. A route table holding a page the adapter cannot read declares
  // that by turning wiring off, and pays nothing here.
  const hydration =
    request.wiring === false
      ? undefined
      : await steps.time('hydration', async () => awaitHydration(root, { tap, ...outstandingFor(request.arrival) }));

  // First of everything else, because it decides what the rest of it is looking at.
  // The driver has already settled the wire, which is a different fact: a
  // response that arrived is not a component that rendered, and between them sit
  // a promise, a retry and a commit. Ahead of stabilization deliberately —
  // content that arrives late brings its own images and fonts, and a
  // `waitForImages` that ran before them waited for the skeleton's.
  const suspense = await steps.time('suspense', async () => awaitSuspense(root, request.suspense ?? {}));

  // Before anything is read, and by default. An animation in flight moves
  // `transform` and `opacity`, both of which the semantic representation
  // carries — so an unstabilized collection reports a fade as a regression with
  // a component and a file attached. See `docs/stabilization.md`.
  const held = await stabilizeAsRequested(root.ownerDocument, request, steps);

  // Narrowed to this route's own subtree, and handed to **both** keys. The
  // document's key is the one `settle` reads: a document that omitted the assets
  // would produce the digest the baseline was painted from even after a logo's
  // bytes moved, and the run would skip the render and report `unchanged` — the
  // exact false verdict hashing the bytes was added to close.
  const sent = request.assets;
  const assets = sent === undefined ? {} : await steps.time('assets', () => assetsFor(root, sent));

  // The size is the page's: a phone lays a page without a viewport meta tag out
  // wider than its screen, and the image is painted at the size recorded here.
  const { width, height } = viewportOf(root.ownerDocument);

  const shared = {
    subject: { id: request.subjectId, kind: 'route' as const },
    viewport: { ...request.viewport, width, height },
    ...(request.fonts !== undefined ? { fonts: request.fonts } : {}),
    // The preference the driver emulated, declared, so `@media` reads it as
    // the browser answers it rather than as unknown.
    ...(held.features !== undefined ? { features: held.features } : {}),
    ...(Object.keys(assets).length > 0 ? { assets } : {}),
  };

  const pass = digestPass();

  // The style index is built once and handed to both, which is not only a
  // saving: two indexes built either side of a lazily-inserted `<style>` would
  // describe two different documents, and the run would compare an image of one
  // against the names of the other.
  const document = await steps.time('document', () => ({ ...acquireDocument(root, shared), baseUrl: root.ownerDocument.baseURI }));
  const capture = await steps.time('capture', () => collect(root, {
    ...shared,
    engine: request.engine,
    ...(request.timezoneId !== undefined ? { timezoneId: request.timezoneId } : {}),
    ...(request.locale !== undefined ? { locale: request.locale } : {}),
    portalsOf: portalContentOf,
    // One memo for this collection: `provenanceOf` walks the owner chain of
    // every node, so without it each boundary's props are digested once per
    // descendant. See `DigestPass`.
    provenanceOf: (node: Node) => provenanceOf(node, declared, pass),
    ...(request.wiring === false ? {} : { wiringOf }),
    // FIXME: reading holdings changes `structureHash` — a node carrying one
    // survives the inert-wrapper collapse — and nothing in what comes back says
    // which way this run read. Two runs that disagree therefore compare as a
    // difference in the page. The same hole exists in the other two page agents,
    // and closing it means the reading carrying its own mode, not a note here.
    ...(request.holdings === true ? { holdingOf } : {}),
    ...(held.digest !== undefined ? { stabilization: held.digest } : {}),
    ...(request.ignore !== undefined ? { ignore: request.ignore } : {}),
  }));

  return JSON.stringify({
    document,
    capture,
    stabilization: held.ids,
    suspense,
    ...(hydration !== undefined ? { hydration } : {}),
    steps: steps.taken,
  });
}

/**
 * The components this bundle has met, kept for the engine to be asked where
 * each is declared (`createDeclarationReader` on the Node side). One per
 * bundle installation: the reader keys its progress on `id`, and a page that
 * installs the bundle again is a page whose functions are new objects.
 */
export const declared = createDeclarationRegistry();

export const AGENT_VERSION = 'route-collector@0';
