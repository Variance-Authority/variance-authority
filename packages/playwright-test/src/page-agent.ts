import { acquireDocument, collect, frameworks, stabilizeAsRequested, viewportOf } from '@variance-authority/dom';
import type { Arrival } from '@variance-authority/dom';
import { createDeclarationRegistry, reactAdapter } from '@variance-authority/react';
import type { DeclaredComponents } from '@variance-authority/react';
import { takeWatch } from './watch.js';
import type {
  Digest,
  PageRegion,
  RawCapture,
  RenderDocument,
  SubjectRef,
  Tier,
  Viewport,
} from '@variance-authority/core/format';

/**
 * The page half, bundled as an IIFE and installed on `window`.
 *
 * Same obligation as `packages/storybook-collector/src/page-agent.ts` — acquire a
 * document, collect a capture, from one mount — with one difference that is most
 * of why this surface is cheaper than a collector: **the root arrives as an
 * element, not as a selector.** Playwright resolves a locator and hands the node
 * into `evaluate`, so nothing here searches for the subject, and the `rootOf`
 * fallback chain the Storybook collector needs does not exist.
 *
 * `acquire` returns a JSON **string**. Playwright would structured-clone the
 * object happily, and that would hide the property the transport story rests on:
 * a capture that picked up a `Map`, a DOM handle or a cycle has to fail at this
 * boundary rather than three hops later.
 */

/**
 * Deliberately not a `window.__va`-style short name. The agent shares a global
 * namespace with whatever application the page already loaded, and a collision
 * would be discovered as a confusing capture rather than as an error.
 */
export const AGENT = '__variance_authority_playwright_test__';
export const ACCESSIBILITY_ROOT_ATTRIBUTE = 'data-variance-authority-accessibility-root';
let accessibilitySequence = 0;

/** What a reading asks of the agent. Its region is the one the page runs in, for the environment key. */
export interface AcquireRequest extends PageRegion {
  readonly subject: SubjectRef;

  /** Engine identity for the environment key, e.g. `chromium@131.0.6778.33`. */
  readonly engine: string;

  /**
   * Fonts this machine is asserted to have, as `family/weight/style/hash`.
   *
   * Passed through rather than sniffed in-page: a document can see that `Inter`
   * is in use and not which Inter, and a substitution moves every rect without
   * moving a line of code.
   */
  readonly fonts?: readonly string[];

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
   * `no-hover` before each reading, and `reduced-motion` and `freeze-clock`
   * when the `variance` fixture set them before the test's page loaded. A trick
   * nobody drove is left out of the recorded recipe. Absent is none.
   */
  readonly driven?: readonly string[];

  /**
   * `'raster'` when this reading is followed by a screenshot of the same live
   * document, so the recipe's raster-tier holds are worth installing.
   *
   * A collection is charged for the rung it stands on, and `tierOfProfile` caps
   * that at `layout` because pixels are not what a reading produces. In-place
   * capture is the exception: the screenshot is taken off this very document,
   * moments after this call, and the caret it would photograph is held by this
   * call's sheet or by nothing at all.
   */
  readonly tier?: Tier;

  /**
   * How long to wait for the subject's Suspense boundaries, in milliseconds.
   *
   * A test body that has awaited its own assertions has waited for what it knows
   * to look for, and a boundary is what it does not: `expect(locator).toBeVisible()`
   * passes against a skeleton. `0` waits for nothing, which is what a
   * deliberately-captured loading state sends.
   */
  readonly suspense?: { readonly timeoutMs?: number };

  /** The subject is its loading state: what is pending is read, and a subject that finished is refused. */
  readonly loading?: boolean;

  /**
   * Read the framework wiring band. Absent means *on*.
   *
   * Absent-means-on rather than a plain boolean because a suite reaches this
   * through `variance(locator)` with no options at all, and a band every run
   * wants should not be missing from the shortest call anyone writes.
   */
  readonly wiring?: boolean;

  /**
   * Read held state as evidence. Absent means *off*, and that asymmetry is the
   * point rather than an oversight.
   *
   * A node carrying a holding suppresses the inert-wrapper collapse, so the same
   * subtree read with holdings and without hashes to two different structures.
   * That is a decision about both sides of a comparison at once, which is why
   * nothing here makes it by default.
   */
  readonly holdings?: boolean;
}

export interface Acquired {
  readonly document: RenderDocument;
  readonly capture: RawCapture;
  readonly stabilization: { readonly ids: readonly string[]; readonly digest?: Digest };

  /**
   * Why the subject must not be recorded, when it was still arriving or when it
   * had finished though it is declared a loading state. The page words it, because only the framework that renders
   * the subject knows what it was waiting for; the driver turns it into a verdict.
   */
  readonly settled: Arrival;
  /** Temporary portal locators used by the Node half, then removed or restored. */
  readonly accessibilityPortals: readonly {
    readonly marker: string;
    readonly previous?: string;
  }[];

  /**
   * What changed in the subject since `watch` was called on it, outside the
   * regions it marks ignored. Absent when nothing was watching.
   */
  readonly mutated?: readonly string[];
}

/**
 * The page's viewport, at the density the test's device declares.
 *
 * Playwright's WebKit multiplies the page's zoom into `devicePixelRatio`, so a
 * phone page with no viewport meta answers 1.19 on a screen it paints at 3;
 * Chromium leaves the zoom out. Both keep a density in 32 bits, so a declared
 * 2.63 is answered as 2.630000114440918, and an identity compares exactly: six
 * digits hold every density a device declares and none of the noise.
 */
function emulatedViewport(document: Document, engine: string): Viewport {
  const viewport = viewportOf(document);
  const zoom = engine.startsWith('webkit@') ? (document.defaultView?.visualViewport?.scale ?? 1) : 1;
  return { ...viewport, deviceScaleFactor: Number((viewport.deviceScaleFactor / zoom).toPrecision(6)) };
}

export async function acquire(root: Element, request: AcquireRequest): Promise<string> {
  // Before anything here awaits or writes: the settle steps below edit the
  // subject themselves, and a watch still running would record them.
  const mutated = takeWatch();

  // First of everything, because it decides what the rest of it is looking at.
  // Ahead of stabilization deliberately — content that arrives late brings its
  // own images and fonts, and a `waitForImages` that ran before them waited for
  // the fallback's.
  const settled = await framework.settled(root, {
    subjectId: request.subject.id,
    ...request.suspense,
    ...(request.loading === true ? { loading: true } : {}),
  });

  // Before anything is read, and by default. An animation in flight moves
  // `transform` and `opacity`, both of which the semantic representation
  // carries — so an unstabilized collection reports a fade as a regression with
  // a component and a file attached. See `docs/stabilization.md`.
  const held = await stabilizeAsRequested(root.ownerDocument, request);
  unfocused.push(held.refocus);

  const shared = {
    subject: request.subject,
    viewport: emulatedViewport(root.ownerDocument, request.engine),
    ...(request.fonts !== undefined ? { fonts: request.fonts } : {}),
    // The preference the driver emulated, declared, so `@media` reads it as
    // the browser answers it rather than as unknown.
    ...(held.features !== undefined ? { features: held.features } : {}),
  };

  // FIXME: remounts are not read here, and `remountedSince` is why. It needs a
  // mark taken *before* whatever the reader wants counted; `acquire` is a single
  // call with no before, so a mark taken in this function reports nothing and a
  // reading against the mount reports every fiber on the page. The interval
  // belongs to the test body, which means the missing surface is a mark a spec
  // takes before its own action — not another field on this request.

  // One mount, two products, deliberately. Two mounts would be two renders, and
  // any disagreement between the image and the names attached to it would be a
  // story about which of them was looking at what.
  const readers = framework.readers(request);
  const portals = readers.portalsOf?.(root) ?? [];
  const document = { ...acquireDocument(root, shared), baseUrl: root.ownerDocument.baseURI };
  const capture = collect(root, {
    ...shared,
    engine: request.engine,
    ...(request.timezoneId === undefined ? {} : { timezoneId: request.timezoneId }),
    ...(request.locale === undefined ? {} : { locale: request.locale }),
    ...readers,
    ...(readers.portalsOf === undefined ? {} : { portalsOf: () => portals }),
    ...(held.digest !== undefined ? { stabilization: held.digest } : {}),
  });

  // Mark only after both semantic products exist. The Node half needs locators
  // for portalled accessibility roots, while neither the document nor capture
  // may contain the transport marker. Existing values are restored in `finally`.
  const sequence = ++accessibilitySequence;
  const accessibilityPortals = portals.map((portal, index) => {
    const previous = portal.getAttribute(ACCESSIBILITY_ROOT_ATTRIBUTE);
    const marker = `${sequence}-${index}`;
    portal.setAttribute(ACCESSIBILITY_ROOT_ATTRIBUTE, marker);
    return { marker, ...(previous === null ? {} : { previous }) };
  });

  return JSON.stringify({
    document,
    capture,
    settled,
    stabilization: {
      ids: held.ids,
      ...(held.digest === undefined ? {} : { digest: held.digest }),
    },
    accessibilityPortals,
    ...(mutated === undefined ? {} : { mutated }),
  });
}

/** What each acquisition since the last {@link refocus} took focus from. */
const unfocused: (() => void)[] = [];

/**
 * Give focus back to the element the acquisitions since the last call took it
 * from.
 *
 * Not part of `acquire`, because the in-place path photographs the live
 * document after it, and a focus ring given back before the photograph is in
 * it. The Node half calls this once the observation is done.
 */
export function refocus(): void {
  for (const restore of unfocused.splice(0)) restore();
}

export interface InstalledAgent {
  readonly acquire: (root: Element, request: AcquireRequest) => Promise<string>;
  /** {@link refocus}. */
  readonly refocus: () => void;
  /** Record changes to the subject until the next `acquire` or `unwatch`. */
  readonly watch: (root: Element) => void;
  readonly unwatch: () => void;
  readonly version: string;
  /** What `createDeclarationReader` reads, keyed on `AGENT` rather than `AGENT_GLOBAL`. */
  readonly declared: DeclaredComponents;
}

/**
 * Installing is a separate module (`page-agent-entry.ts`), not a side effect
 * here. This file is imported by the Node half for its types, and a module that
 * writes to `globalThis` on import would do it in a process that has no page.
 */
/**
 * The components this bundle has met, kept for the engine to be asked where
 * each is declared (`createDeclarationReader` on the Node side). One per
 * bundle installation: the reader keys its progress on `id`, and a page that
 * installs the bundle again is a page whose functions are new objects.
 */
export const declared = createDeclarationRegistry();

/** The frameworks this agent reads. Another one is another argument. */
const framework = frameworks(reactAdapter({ declared }));

export const AGENT_VERSION = 'playwright-test@0';
