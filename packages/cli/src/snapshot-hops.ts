// compass: variance-authority.reach
import type { Relations } from '@variance-authority/core/relate';
import { distanceToSource, type SourcePoint } from '@variance-authority/sense/test-selection';

/** Test-file hops in the selected snapshot, absent when it has no instrumented row for the point. */
export async function snapshotHops(
  snapshot: string,
  point: SourcePoint,
  relations: Relations,
): Promise<ReadonlyMap<string, number | undefined> | undefined> {
  const { audience, distances } = await distanceToSource(snapshot, point, { relations });
  if (!audience.recorded) return undefined;
  const hops = new Map<string, number | undefined>();
  for (const { test, hops: distance } of distances) hops.set(test, distance);
  return hops;
}
