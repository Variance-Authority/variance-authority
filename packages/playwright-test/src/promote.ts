/**
 * Promoting a baseline, the acceptance path's last step.
 *
 * Here because the fixture module is about wiring a runner's fixtures together,
 * and this does not know a runner exists.
 */

import { hashComponents } from '@variance-authority/core/attribute';
import { documentDigest } from '@variance-authority/core/format';
import type { AccessibilitySnapshot, SemanticSnapshot } from '@variance-authority/core/format';
import { packSnapshot } from '@variance-authority/observe';
import type { BaselineKey, RasterStore, Renderer } from '@variance-authority/raster';
import { keptRaster } from '@variance-authority/store/keep';

/**
 * Promote the candidate this run already painted.
 *
 * The image is taken from the render cache rather than rendered again, which is
 * not only a saving: re-rendering here would produce a *second* image and store
 * that one, so the bytes a reviewer approved and the bytes that became the
 * baseline would be two different renders that nobody compared. A cache miss is
 * therefore refused rather than papered over — the cache never throws and is
 * allowed to be cold, and "cold" is exactly the case where there is no candidate
 * to promote.
 */
export async function promote(
  store: RasterStore,
  renderer: Renderer,
  document: Parameters<typeof documentDigest>[0],
  key: BaselineKey,
  /** This run's snapshot of the same render. See below. */
  snapshot: SemanticSnapshot,
  accessibility: AccessibilitySnapshot,
): Promise<void> {
  const identity = renderer.identityFor(document);
  const candidate = await store.renderCache.get(documentDigest(document), identity);

  if (candidate === null) {
    throw new Error(
      `cannot accept \`${key.subject}\`: this run produced no candidate for it. ` +
        'Acceptance promotes an image the run already painted and never paints one',
    );
  }

  // The image comes from the cache and the hashes do not. A render cache is keyed
  // by document digest and holds images; component hashes describe a snapshot,
  // which carries provenance a document does not (ADR-0027). Promoting the cached
  // raster as-is would record a baseline with no hashes at all, so every later run
  // against it would rank regions by area — the ordering journal 0013 measured as
  // backwards — on the one surface where both documents were in hand.
  await store.put(
    key,
    await keptRaster({
      ...candidate,
      components: hashComponents(snapshot),
      snapshot: packSnapshot(snapshot),
      accessibility,
    }),
  );
}
